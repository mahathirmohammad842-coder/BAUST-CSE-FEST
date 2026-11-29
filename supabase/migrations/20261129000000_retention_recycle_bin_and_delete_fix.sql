-- Enterprise Recycle Bin Retention Policy, Notification Center Archive/Trash,
-- and Critical Permanent User Delete Fix (activity_logs.user_id null constraint + atomic rollback)

-- ============================================================================
-- 1. ACTIVITY LOGS NULL-USER GUARD & DELETE INTEGRITY HARDENING
-- ============================================================================

-- Ensure metadata column exists on activity_logs for tracking deleted target IDs safely
alter table public.activity_logs
  add column if not exists metadata jsonb not null default '{}'::jsonb;

-- Defensive BEFORE INSERT trigger: guarantee activity_logs.user_id is NEVER null
create or replace function public.guard_activity_logs_user_id()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  resolved_uid uuid;
begin
  resolved_uid := coalesce(new.user_id, new.actor_id, (select auth.uid()));
  if resolved_uid is null then
    raise exception 'Cannot record activity log without a valid user_id or actor_id';
  end if;
  new.user_id := resolved_uid;
  new.actor_id := coalesce(new.actor_id, resolved_uid);
  return new;
end;
$$;

drop trigger if exists trg_guard_activity_logs_user_id on public.activity_logs;
create trigger trg_guard_activity_logs_user_id
  before insert on public.activity_logs
  for each row
  execute function public.guard_activity_logs_user_id();

-- Ensure user_deletion_audit_logs never has a cascading FK to auth.users
do $$
declare
  fk_record record;
begin
  for fk_record in
    select conname
    from pg_constraint
    where conrelid = 'public.user_deletion_audit_logs'::regclass
      and contype = 'f'
      and conname like '%target_user_id%'
  loop
    execute format('alter table public.user_deletion_audit_logs drop constraint if exists %I', fk_record.conname);
  end loop;
end $$;

-- ============================================================================
-- 2. EXPAND PUBLIC.NOTIFICATIONS FOR ENTERPRISE NOTIFICATION CENTER
-- ============================================================================

alter table public.notifications
  add column if not exists category text not null default 'Announcement',
  add column if not exists sender_name text not null default 'System',
  add column if not exists is_archived boolean not null default false,
  add column if not exists archived_at timestamptz,
  add column if not exists is_deleted boolean not null default false,
  add column if not exists deleted_at timestamptz;

create index if not exists idx_notifications_user_lifecycle
  on public.notifications (user_id, is_deleted, is_archived, created_at desc);

create index if not exists idx_notifications_deleted_at
  on public.notifications (is_deleted, deleted_at)
  where is_deleted = true;

-- Super Admin can view all notifications across the platform; users manage their own
drop policy if exists "Users read own notifications" on public.notifications;
drop policy if exists "Users update own notifications" on public.notifications;
drop policy if exists "Super admin read all notifications or users read own" on public.notifications;

create policy "Super admin read all notifications or users read own"
  on public.notifications for select to authenticated
  using (
    (select public.is_active_super_admin())
    or user_id = (select auth.uid())
  );

create policy "Users update own notifications"
  on public.notifications for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "Users delete own notifications"
  on public.notifications for delete to authenticated
  using (
    user_id = (select auth.uid())
    or (select public.is_active_super_admin())
  );

grant delete on public.notifications to authenticated;

-- RPC to update a personal notification's read / archive / trash state cleanly
create or replace function public.update_my_notification_state(
  target_notification_id uuid,
  p_is_read boolean default null,
  p_is_archived boolean default null,
  p_is_deleted boolean default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_uid uuid := (select auth.uid());
  now_ts timestamptz := now();
begin
  if caller_uid is null then
    raise exception 'Authentication required';
  end if;

  update public.notifications
  set
    is_read = coalesce(p_is_read, is_read),
    read_at = case
      when p_is_read is true then coalesce(read_at, now_ts)
      when p_is_read is false then null
      else read_at
    end,
    is_archived = coalesce(p_is_archived, is_archived),
    archived_at = case
      when p_is_archived is true then coalesce(archived_at, now_ts)
      when p_is_archived is false then null
      else archived_at
    end,
    is_deleted = coalesce(p_is_deleted, is_deleted),
    deleted_at = case
      when p_is_deleted is true then coalesce(deleted_at, now_ts)
      when p_is_deleted is false then null
      else deleted_at
    end
  where id = target_notification_id
    and (user_id = caller_uid or (select public.is_active_super_admin()));
end;
$$;

revoke all on function public.update_my_notification_state(uuid, boolean, boolean, boolean) from public;
grant execute on function public.update_my_notification_state(uuid, boolean, boolean, boolean) to authenticated;

create or replace function public.mark_all_my_notifications_read()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_uid uuid := (select auth.uid());
  updated_count integer := 0;
begin
  if caller_uid is null then
    raise exception 'Authentication required';
  end if;

  update public.notifications
  set is_read = true,
      read_at = coalesce(read_at, now())
  where user_id = caller_uid
    and is_read = false
    and not coalesce(is_deleted, false);

  get diagnostics updated_count = row_count;
  return updated_count;
end;
$$;

revoke all on function public.mark_all_my_notifications_read() from public;
grant execute on function public.mark_all_my_notifications_read() to authenticated;

-- ============================================================================
-- 3. RECYCLE BIN RETENTION POLICIES & AUDIT LOGS
-- ============================================================================

create table if not exists public.recycle_bin_retention_policies (
  scope text primary key
    check (scope in ('notifications', 'announcements', 'users', 'requests')),
  retention_days integer
    check (retention_days is null or retention_days in (7, 15, 30, 60, 90)),
  updated_by uuid references auth.users (id) on delete set null,
  updated_by_name text not null default 'System Default',
  updated_at timestamptz not null default now()
);

insert into public.recycle_bin_retention_policies (scope, retention_days, updated_by_name)
values
  ('notifications', 30, 'System Default'),
  ('announcements', 30, 'System Default'),
  ('users', 30, 'System Default'),
  ('requests', 30, 'System Default')
on conflict (scope) do nothing;

alter table public.recycle_bin_retention_policies enable row level security;
revoke all on public.recycle_bin_retention_policies from public, anon, authenticated;
grant select on public.recycle_bin_retention_policies to authenticated;

drop policy if exists "Staff read retention policies" on public.recycle_bin_retention_policies;
create policy "Staff read retention policies"
  on public.recycle_bin_retention_policies for select to authenticated
  using ((select public.is_active_staff()));

create table if not exists public.recycle_bin_retention_logs (
  id uuid primary key default gen_random_uuid(),
  log_type text not null check (log_type in ('cleanup', 'restore', 'policy_updated')),
  scope text not null check (scope in ('notifications', 'announcements', 'users', 'requests', 'all')),
  target_id text not null default '',
  target_label text not null default '',
  items_purged integer not null default 0,
  retention_days integer,
  actor_id uuid references auth.users (id) on delete set null,
  actor_name text not null default 'Automated Retention Scheduler',
  details text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists idx_retention_logs_created
  on public.recycle_bin_retention_logs (created_at desc);

alter table public.recycle_bin_retention_logs enable row level security;
revoke all on public.recycle_bin_retention_logs from public, anon, authenticated;
grant select on public.recycle_bin_retention_logs to authenticated;

drop policy if exists "Super admin read retention logs" on public.recycle_bin_retention_logs;
create policy "Super admin read retention logs"
  on public.recycle_bin_retention_logs for select to authenticated
  using ((select public.is_active_super_admin()));

-- Super Admin RPC: Update Retention Policy
create or replace function public.super_admin_update_retention_policy(
  p_scope text,
  p_retention_days integer default null
)
returns public.recycle_bin_retention_policies
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_profile public.user_profiles%rowtype;
  updated_row public.recycle_bin_retention_policies%rowtype;
  now_ts timestamptz := now();
  label_text text;
begin
  select * into actor_profile
  from public.user_profiles
  where id = (select auth.uid())
    and account_status = 'Active'
    and approval_status = 'Approved'
    and not coalesce(is_deleted, false)
    and not coalesce(is_archived, false)
    and role = 'Super Admin';

  if not found then
    raise exception 'Only an active approved Super Admin can configure retention policies';
  end if;

  if p_scope not in ('notifications', 'announcements', 'users', 'requests') then
    raise exception 'Invalid retention scope: %', p_scope;
  end if;

  if p_retention_days is not null and p_retention_days not in (7, 15, 30, 60, 90) then
    raise exception 'Retention days must be 7, 15, 30, 60, 90, or NULL (Never delete)';
  end if;

  insert into public.recycle_bin_retention_policies (
    scope, retention_days, updated_by, updated_by_name, updated_at
  ) values (
    p_scope, p_retention_days, actor_profile.id, actor_profile.full_name, now_ts
  )
  on conflict (scope) do update
  set retention_days = excluded.retention_days,
      updated_by = excluded.updated_by,
      updated_by_name = excluded.updated_by_name,
      updated_at = excluded.updated_at
  returning * into updated_row;

  label_text := case
    when p_retention_days is null then 'Never delete'
    else p_retention_days::text || ' days'
  end;

  insert into public.recycle_bin_retention_logs (
    log_type, scope, target_id, target_label, items_purged, retention_days,
    actor_id, actor_name, details, created_at
  ) values (
    'policy_updated',
    p_scope,
    p_scope,
    initcap(p_scope) || ' Retention Policy',
    0,
    p_retention_days,
    actor_profile.id,
    actor_profile.full_name,
    'Updated ' || p_scope || ' Recycle Bin retention to ' || label_text,
    now_ts
  );

  insert into public.activity_logs (
    user_id, user_email, user_name, actor_id, actor_name,
    action, category, details, metadata
  ) values (
    actor_profile.id,
    actor_profile.email,
    actor_profile.full_name,
    actor_profile.id,
    actor_profile.full_name,
    'retention_policy_updated',
    'governance',
    'Set ' || p_scope || ' retention policy to ' || label_text,
    jsonb_build_object('scope', p_scope, 'retention_days', p_retention_days)
  );

  return updated_row;
end;
$$;

revoke all on function public.super_admin_update_retention_policy(text, integer) from public;
grant execute on function public.super_admin_update_retention_policy(text, integer) to authenticated;

-- ============================================================================
-- 4. FIXED ATOMIC PERMANENT DELETE + RESTORE + AUTOMATED CLEANUP RPCs
-- ============================================================================

create or replace function public.super_admin_permanent_delete_user(
  target_user_id uuid,
  delete_notes text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_profile public.user_profiles%rowtype;
  target_profile public.user_profiles%rowtype;
  now_ts timestamptz := now();
  clean_notes text := left(btrim(coalesce(delete_notes, '')), 500);
begin
  select * into actor_profile
  from public.user_profiles
  where id = (select auth.uid())
    and account_status = 'Active'
    and approval_status = 'Approved'
    and not coalesce(is_deleted, false)
    and not coalesce(is_archived, false)
    and role = 'Super Admin';

  if not found then
    raise exception 'Only an active approved Super Admin can permanently delete user accounts';
  end if;

  if target_user_id is null then
    raise exception 'A valid target user ID is required';
  end if;

  if target_user_id = actor_profile.id then
    raise exception 'Self deletion is strictly prohibited';
  end if;

  select * into target_profile
  from public.user_profiles
  where id = target_user_id;

  if not found then
    raise exception 'The target account was not found';
  end if;

  if target_profile.role = 'Super Admin' then
    raise exception 'Active Super Admin accounts cannot be permanently deleted';
  end if;

  -- Record immutable deletion audit log before purging target user
  insert into public.user_deletion_audit_logs (
    target_user_id, target_user_email, target_user_name, target_user_role,
    action, actor_id, actor_name, notes, deleted_at, permanently_deleted_at
  ) values (
    target_profile.id,
    target_profile.email,
    target_profile.full_name,
    target_profile.role,
    'permanently_deleted',
    actor_profile.id,
    actor_profile.full_name,
    coalesce(nullif(clean_notes, ''), 'Permanently deleted from Recycle Bin (account, profile, role assignments, approval history, and authentication record removed)'),
    coalesce(target_profile.deleted_at, target_profile.trashed_at, now_ts),
    now_ts
  );

  -- Record activity log using actor_profile.id (NEVER NULL) so audit trail persists after target auth deletion
  insert into public.activity_logs (
    user_id, user_email, user_name, actor_id, actor_name,
    action, category, details, metadata
  ) values (
    actor_profile.id,
    target_profile.email,
    target_profile.full_name,
    actor_profile.id,
    actor_profile.full_name,
    'user_permanently_deleted',
    'governance',
    'Permanently deleted user ' || target_profile.full_name || ' (' || target_profile.email || ')',
    jsonb_build_object(
      'target_user_id', target_profile.id,
      'target_user_email', target_profile.email,
      'target_user_role', target_profile.role,
      'notes', clean_notes
    )
  );

  -- Clean up all dependent user tables cleanly inside this single transaction
  delete from public.user_notification_preferences where user_id = target_user_id;
  delete from public.role_change_logs where user_id = target_user_id;
  delete from public.approval_logs where user_id = target_user_id;
  delete from public.verification_logs where user_id = target_user_id;
  delete from public.personal_notification_actions where user_id = target_user_id;
  delete from public.notifications where user_id = target_user_id;
  delete from public.organizer_message_replies where author_id = target_user_id;
  delete from public.organizer_messages where sender_id = target_user_id;
  delete from public.incident_reports where reporter_id = target_user_id;
  delete from public.event_info_requests where requester_id = target_user_id;
  delete from public.notification_delivery_logs where recipient_id = target_user_id;
  delete from public.active_user_sessions where user_id = target_user_id;
  delete from public.activity_logs where user_id = target_user_id;
  delete from public.user_profiles where id = target_user_id;

  -- Remove authentication record
  delete from auth.users where id = target_user_id;

  return jsonb_build_object(
    'deletedUserId', target_user_id,
    'permanentlyDeletedAt', now_ts
  );
end;
$$;

revoke all on function public.super_admin_permanent_delete_user(uuid, text) from public;
grant execute on function public.super_admin_permanent_delete_user(uuid, text) to authenticated;

-- Upgrade super_admin_restore_user so it also records into recycle_bin_retention_logs
create or replace function public.super_admin_restore_user(
  target_user_id uuid,
  restore_notes text default ''
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_profile public.user_profiles%rowtype;
  target_profile public.user_profiles%rowtype;
  now_ts timestamptz := now();
  was_deleted boolean;
  was_archived boolean;
  next_status text;
begin
  select * into actor_profile
  from public.user_profiles
  where id = (select auth.uid())
    and account_status = 'Active'
    and approval_status = 'Approved'
    and not coalesce(is_deleted, false)
    and not coalesce(is_archived, false)
    and role = 'Super Admin';

  if not found then
    raise exception 'Only an active approved Super Admin can restore deleted or archived users';
  end if;

  if target_user_id = actor_profile.id then
    raise exception 'Invalid restore target';
  end if;

  select * into target_profile
  from public.user_profiles
  where id = target_user_id;

  if not found then
    raise exception 'Target user profile was not found';
  end if;

  was_deleted := coalesce(target_profile.is_deleted, false) or target_profile.account_status = 'Deleted';
  was_archived := coalesce(target_profile.is_archived, false) or target_profile.account_status = 'Archived';

  if not was_deleted and not was_archived then
    raise exception 'User is neither deleted nor archived';
  end if;

  next_status := case
    when target_profile.approval_status = 'Rejected' then 'Rejected'
    else 'Active'
  end;

  perform set_config('app.bypass_profile_guard', 'true', true);

  update public.user_profiles
  set is_deleted = false,
      deleted_at = null,
      deleted_by = null,
      deleted_by_name = '',
      is_archived = false,
      archived_at = null,
      archived_by = null,
      archived_by_name = '',
      restored_at = now_ts,
      restored_by = actor_profile.id,
      restored_by_name = actor_profile.full_name,
      account_status = next_status,
      updated_at = now_ts
  where id = target_user_id;

  insert into public.user_deletion_audit_logs (
    target_user_id, target_user_email, target_user_name, target_user_role,
    action, actor_id, actor_name, notes,
    deleted_at, restored_at, restored_by, restored_by_name
  ) values (
    target_profile.id,
    target_profile.email,
    target_profile.full_name,
    target_profile.role,
    case when was_deleted then 'restored' else 'unarchived' end,
    actor_profile.id,
    actor_profile.full_name,
    coalesce(nullif(btrim(coalesce(restore_notes, '')), ''), 'Account restored by Super Admin'),
    target_profile.deleted_at,
    now_ts,
    actor_profile.id,
    actor_profile.full_name
  );

  insert into public.recycle_bin_retention_logs (
    log_type, scope, target_id, target_label, items_purged,
    actor_id, actor_name, details, created_at
  ) values (
    'restore',
    'users',
    target_profile.id::text,
    target_profile.full_name || ' (' || target_profile.email || ')',
    0,
    actor_profile.id,
    actor_profile.full_name,
    coalesce(nullif(btrim(coalesce(restore_notes, '')), ''), 'Restored user account from Recycle Bin'),
    now_ts
  );

  insert into public.activity_logs (
    user_id, user_email, user_name, actor_id, actor_name,
    action, category, details
  ) values (
    target_profile.id,
    target_profile.email,
    target_profile.full_name,
    actor_profile.id,
    actor_profile.full_name,
    case when was_deleted then 'account_restored' else 'account_unarchived' end,
    'governance',
    'Account restored from Recycle Bin by ' || actor_profile.full_name
  );
end;
$$;

-- Upgrade super_admin_restore_rejected_user so it also logs to recycle_bin_retention_logs
create or replace function public.super_admin_restore_rejected_user(target_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_profile public.user_profiles%rowtype;
  target_profile public.user_profiles%rowtype;
  now_ts timestamptz := now();
begin
  select * into actor_profile
  from public.user_profiles
  where id = (select auth.uid())
    and account_status = 'Active'
    and approval_status = 'Approved'
    and not coalesce(is_deleted, false)
    and not coalesce(is_archived, false)
    and role = 'Super Admin';

  if not found then
    raise exception 'Only an active approved Super Admin can restore rejected accounts from Trash';
  end if;

  select * into target_profile
  from public.user_profiles
  where id = target_user_id;

  if not found then
    raise exception 'Target account was not found';
  end if;

  perform set_config('app.bypass_profile_guard', 'true', true);

  update public.user_profiles
  set trashed_at = null,
      restored_at = now_ts,
      restored_by = actor_profile.id,
      restored_by_name = actor_profile.full_name,
      updated_at = now_ts
  where id = target_user_id
    and trashed_at is not null;

  insert into public.recycle_bin_retention_logs (
    log_type, scope, target_id, target_label, items_purged,
    actor_id, actor_name, details, created_at
  ) values (
    'restore',
    'requests',
    target_profile.id::text,
    target_profile.full_name || ' (' || target_profile.email || ')',
    0,
    actor_profile.id,
    actor_profile.full_name,
    'Restored declined registration request from Recycle Bin',
    now_ts
  );
end;
$$;

-- Upgrade staff_restore_announcement so it also records restore in recycle_bin_retention_logs
create or replace function public.staff_restore_announcement(
  target_announcement_id text,
  restore_notes text default ''
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_profile public.user_profiles%rowtype;
  target_row public.announcements%rowtype;
  now_ts timestamptz := now();
  next_payload jsonb;
begin
  select * into actor_profile
  from public.user_profiles
  where id = (select auth.uid())
    and account_status = 'Active'
    and approval_status = 'Approved'
    and not coalesce(is_deleted, false)
    and not coalesce(is_archived, false)
    and role in ('Organizer', 'Super Admin');

  if not found then
    raise exception 'Only an active approved Organizer or Super Admin can restore notices';
  end if;

  select * into target_row
  from public.announcements
  where id = target_announcement_id;

  if not found then
    raise exception 'Announcement not found';
  end if;

  if actor_profile.role <> 'Super Admin'
     and coalesce(nullif(target_row.payload->>'senderId', ''), target_row.updated_by::text) <> actor_profile.id::text then
    raise exception 'Organizers can only restore notices they created';
  end if;

  next_payload := (target_row.payload - 'trashedAt' - 'trashedBy' - 'trashedById') || jsonb_build_object(
    'restoredAt', now_ts,
    'restoredBy', actor_profile.full_name,
    'updatedAt', now_ts
  );

  update public.announcements
  set payload = next_payload,
      updated_by = actor_profile.id,
      updated_at = now_ts
  where id = target_announcement_id;

  insert into public.announcement_audit_logs (
    announcement_id, announcement_title, action, actor_id, actor_name, actor_role, notes
  ) values (
    target_announcement_id,
    coalesce(target_row.payload->>'title', 'Untitled Notice'),
    'restored',
    actor_profile.id,
    actor_profile.full_name,
    actor_profile.role,
    coalesce(nullif(btrim(coalesce(restore_notes, '')), ''), 'Restored from Notification Trash Bin')
  );

  insert into public.recycle_bin_retention_logs (
    log_type, scope, target_id, target_label, items_purged,
    actor_id, actor_name, details, created_at
  ) values (
    'restore',
    'announcements',
    target_announcement_id,
    coalesce(target_row.payload->>'title', target_announcement_id),
    0,
    actor_profile.id,
    actor_profile.full_name,
    coalesce(nullif(btrim(coalesce(restore_notes, '')), ''), 'Restored announcement from Recycle Bin'),
    now_ts
  );
end;
$$;

-- ============================================================================
-- 5. AUTOMATED RECYCLE BIN RETENTION CLEANUP JOB RPC
-- ============================================================================

create or replace function public.run_recycle_bin_retention_cleanup(
  p_trigger_source text default 'manual'
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_uid uuid := (select auth.uid());
  actor_id_val uuid := null;
  actor_name_val text := 'Automated Retention Scheduler';
  now_ts timestamptz := now();
  v_notif_days integer;
  v_ann_days integer;
  v_user_days integer;
  v_req_days integer;
  v_purged_notif integer := 0;
  v_purged_ann integer := 0;
  v_purged_users integer := 0;
  v_purged_requests integer := 0;
  rec_ann record;
  rec_user public.user_profiles%rowtype;
begin
  -- Allow either scheduled system runs (auth.uid() is null) OR authenticated active Super Admin
  if caller_uid is not null then
    select id, full_name into actor_id_val, actor_name_val
    from public.user_profiles
    where id = caller_uid
      and account_status = 'Active'
      and approval_status = 'Approved'
      and not coalesce(is_deleted, false)
      and not coalesce(is_archived, false)
      and role = 'Super Admin';

    if not found then
      raise exception 'Only an active approved Super Admin can run Recycle Bin retention cleanup';
    end if;
  end if;

  select retention_days into v_notif_days from public.recycle_bin_retention_policies where scope = 'notifications';
  select retention_days into v_ann_days from public.recycle_bin_retention_policies where scope = 'announcements';
  select retention_days into v_user_days from public.recycle_bin_retention_policies where scope = 'users';
  select retention_days into v_req_days from public.recycle_bin_retention_policies where scope = 'requests';

  -- 1) Expired Personal Notifications
  if v_notif_days is not null and v_notif_days > 0 then
    delete from public.notifications
    where coalesce(is_deleted, false) = true
      and deleted_at is not null
      and deleted_at <= now_ts - make_interval(days => v_notif_days);
    get diagnostics v_purged_notif = row_count;

    if v_purged_notif > 0 then
      insert into public.recycle_bin_retention_logs (
        log_type, scope, target_id, target_label, items_purged, retention_days,
        actor_id, actor_name, details, created_at
      ) values (
        'cleanup', 'notifications', 'notifications', 'Expired Personal Notifications',
        v_purged_notif, v_notif_days, actor_id_val, actor_name_val,
        'Auto-purged ' || v_purged_notif || ' deleted notification(s) past ' || v_notif_days || '-day retention',
        now_ts
      );
    end if;
  end if;

  -- 2) Expired Announcements
  if v_ann_days is not null and v_ann_days > 0 then
    for rec_ann in
      select id, payload
      from public.announcements
      where coalesce(payload->>'trashedAt', '') <> ''
        and (payload->>'trashedAt')::timestamptz <= now_ts - make_interval(days => v_ann_days)
    loop
      insert into public.announcement_audit_logs (
        announcement_id, announcement_title, action, actor_id, actor_name, actor_role, notes
      ) values (
        rec_ann.id,
        coalesce(rec_ann.payload->>'title', 'Untitled Notice'),
        'permanently_deleted',
        actor_id_val,
        actor_name_val,
        'Super Admin',
        'Auto-purged after ' || v_ann_days || '-day retention policy'
      );

      delete from public.announcements where id = rec_ann.id;
      v_purged_ann := v_purged_ann + 1;
    end loop;

    if v_purged_ann > 0 then
      insert into public.recycle_bin_retention_logs (
        log_type, scope, target_id, target_label, items_purged, retention_days,
        actor_id, actor_name, details, created_at
      ) values (
        'cleanup', 'announcements', 'announcements', 'Expired Announcements',
        v_purged_ann, v_ann_days, actor_id_val, actor_name_val,
        'Auto-purged ' || v_purged_ann || ' trashed announcement(s) past ' || v_ann_days || '-day retention',
        now_ts
      );
    end if;
  end if;

  -- 3) Expired Soft-Deleted Users
  if v_user_days is not null and v_user_days > 0 then
    for rec_user in
      select *
      from public.user_profiles
      where coalesce(is_deleted, false) = true
        and deleted_at is not null
        and deleted_at <= now_ts - make_interval(days => v_user_days)
        and role <> 'Super Admin'
    loop
      insert into public.user_deletion_audit_logs (
        target_user_id, target_user_email, target_user_name, target_user_role,
        action, actor_id, actor_name, notes, deleted_at, permanently_deleted_at
      ) values (
        rec_user.id, rec_user.email, rec_user.full_name, rec_user.role,
        'permanently_deleted', actor_id_val, actor_name_val,
        'Auto-purged after ' || v_user_days || '-day Recycle Bin retention policy',
        rec_user.deleted_at, now_ts
      );

      delete from public.user_notification_preferences where user_id = rec_user.id;
      delete from public.role_change_logs where user_id = rec_user.id;
      delete from public.approval_logs where user_id = rec_user.id;
      delete from public.verification_logs where user_id = rec_user.id;
      delete from public.personal_notification_actions where user_id = rec_user.id;
      delete from public.notifications where user_id = rec_user.id;
      delete from public.organizer_message_replies where author_id = rec_user.id;
      delete from public.organizer_messages where sender_id = rec_user.id;
      delete from public.incident_reports where reporter_id = rec_user.id;
      delete from public.event_info_requests where requester_id = rec_user.id;
      delete from public.notification_delivery_logs where recipient_id = rec_user.id;
      delete from public.active_user_sessions where user_id = rec_user.id;
      delete from public.activity_logs where user_id = rec_user.id;
      delete from public.user_profiles where id = rec_user.id;
      delete from auth.users where id = rec_user.id;

      v_purged_users := v_purged_users + 1;
    end loop;

    if v_purged_users > 0 then
      insert into public.recycle_bin_retention_logs (
        log_type, scope, target_id, target_label, items_purged, retention_days,
        actor_id, actor_name, details, created_at
      ) values (
        'cleanup', 'users', 'users', 'Expired Deleted Users',
        v_purged_users, v_user_days, actor_id_val, actor_name_val,
        'Auto-purged ' || v_purged_users || ' deleted user account(s) past ' || v_user_days || '-day retention',
        now_ts
      );
    end if;
  end if;

  -- 4) Expired Trashed Rejected Requests
  if v_req_days is not null and v_req_days > 0 then
    for rec_user in
      select *
      from public.user_profiles
      where approval_status = 'Rejected'
        and trashed_at is not null
        and trashed_at <= now_ts - make_interval(days => v_req_days)
        and role <> 'Super Admin'
    loop
      insert into public.user_deletion_audit_logs (
        target_user_id, target_user_email, target_user_name, target_user_role,
        action, actor_id, actor_name, notes, deleted_at, permanently_deleted_at
      ) values (
        rec_user.id, rec_user.email, rec_user.full_name, rec_user.role,
        'permanently_deleted', actor_id_val, actor_name_val,
        'Auto-purged declined request after ' || v_req_days || '-day retention policy',
        rec_user.trashed_at, now_ts
      );

      delete from public.user_notification_preferences where user_id = rec_user.id;
      delete from public.role_change_logs where user_id = rec_user.id;
      delete from public.approval_logs where user_id = rec_user.id;
      delete from public.verification_logs where user_id = rec_user.id;
      delete from public.personal_notification_actions where user_id = rec_user.id;
      delete from public.notifications where user_id = rec_user.id;
      delete from public.organizer_message_replies where author_id = rec_user.id;
      delete from public.organizer_messages where sender_id = rec_user.id;
      delete from public.incident_reports where reporter_id = rec_user.id;
      delete from public.event_info_requests where requester_id = rec_user.id;
      delete from public.notification_delivery_logs where recipient_id = rec_user.id;
      delete from public.active_user_sessions where user_id = rec_user.id;
      delete from public.activity_logs where user_id = rec_user.id;
      delete from public.user_profiles where id = rec_user.id;
      delete from auth.users where id = rec_user.id;

      v_purged_requests := v_purged_requests + 1;
    end loop;

    if v_purged_requests > 0 then
      insert into public.recycle_bin_retention_logs (
        log_type, scope, target_id, target_label, items_purged, retention_days,
        actor_id, actor_name, details, created_at
      ) values (
        'cleanup', 'requests', 'requests', 'Expired Declined Requests',
        v_purged_requests, v_req_days, actor_id_val, actor_name_val,
        'Auto-purged ' || v_purged_requests || ' trashed request(s) past ' || v_req_days || '-day retention',
        now_ts
      );
    end if;
  end if;

  -- Record a summary cleanup log if manual trigger ran cleanly with zero expired items
  if p_trigger_source = 'manual'
     and (v_purged_notif + v_purged_ann + v_purged_users + v_purged_requests) = 0 then
    insert into public.recycle_bin_retention_logs (
      log_type, scope, target_id, target_label, items_purged,
      actor_id, actor_name, details, created_at
    ) values (
      'cleanup', 'all', 'all', 'Manual Retention Sweep', 0,
      actor_id_val, actor_name_val,
      'Retention check completed; 0 expired items matched current policies.',
      now_ts
    );
  end if;

  if actor_id_val is not null and (
    p_trigger_source = 'manual'
    or (v_purged_notif + v_purged_ann + v_purged_users + v_purged_requests) > 0
  ) then
    insert into public.activity_logs (
      user_id, user_email, user_name, actor_id, actor_name,
      action, category, details, metadata
    ) values (
      actor_id_val,
      '',
      actor_name_val,
      actor_id_val,
      actor_name_val,
      'retention_cleanup_executed',
      'governance',
      'Recycle Bin retention cleanup purged ' ||
        (v_purged_notif + v_purged_ann + v_purged_users + v_purged_requests)::text || ' expired item(s)',
      jsonb_build_object(
        'notifications', v_purged_notif,
        'announcements', v_purged_ann,
        'users', v_purged_users,
        'requests', v_purged_requests,
        'source', p_trigger_source
      )
    );
  end if;

  return jsonb_build_object(
    'purgedNotifications', v_purged_notif,
    'purgedAnnouncements', v_purged_ann,
    'purgedUsers', v_purged_users,
    'purgedRequests', v_purged_requests,
    'totalPurged', (v_purged_notif + v_purged_ann + v_purged_users + v_purged_requests),
    'executedAt', now_ts
  );
end;
$$;

revoke all on function public.run_recycle_bin_retention_cleanup(text) from public;
grant execute on function public.run_recycle_bin_retention_cleanup(text) to authenticated;

-- Register daily pg_cron cleanup job when pg_cron extension is available
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule('baust-recycle-bin-retention-daily');
  end if;
exception when others then
  null;
end $$;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule(
      'baust-recycle-bin-retention-daily',
      '0 3 * * *',
      $cron$select public.run_recycle_bin_retention_cleanup('scheduled');$cron$
    );
  end if;
exception when others then
  null;
end $$;

-- ============================================================================
-- 6. REALTIME PUBLICATION & SCHEMA CACHE RELOAD
-- ============================================================================

do $$
declare
  tbl text;
  realtime_tables text[] := array[
    'recycle_bin_retention_policies',
    'recycle_bin_retention_logs',
    'notifications'
  ];
begin
  foreach tbl in array realtime_tables loop
    begin
      execute format('alter table public.%I replica identity full', tbl);
    exception when others then
      null;
    end;
    if not exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = tbl
    ) then
      begin
        execute format('alter publication supabase_realtime add table public.%I', tbl);
      exception when others then
        null;
      end;
    end if;
  end loop;
end $$;

notify pgrst, 'reload schema';
