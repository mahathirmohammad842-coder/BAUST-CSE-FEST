-- Authoritative Global Notification & Announcement Deletion + Super Admin Hierarchy
-- Ensures:
-- 1. Super Admin delete (soft or permanent) removes notifications/announcements for ALL users immediately.
-- 2. Organizers cannot override, edit, restore, or permanently delete items authored or trashed by Super Admin.
-- 3. Orphaned notifications / delivery logs / personal actions are purged atomically on permanent delete.

-- ============================================================================
-- 1. HARDEN PUBLIC.NOTIFICATIONS SCHEMA, BACKFILL & RLS
-- ============================================================================

alter table public.notifications
  add column if not exists deleted_by_super_admin boolean not null default false,
  add column if not exists deleted_by uuid references auth.users (id) on delete set null,
  add column if not exists deleted_by_name text not null default '';

create index if not exists idx_notifications_announcement_id
  on public.notifications (announcement_id)
  where announcement_id <> '';

-- Clean up any existing orphaned notifications whose announcement was already permanently deleted
delete from public.notifications n
where nullif(btrim(coalesce(n.announcement_id, '')), '') is not null
  and not exists (
    select 1 from public.announcements a where a.id = n.announcement_id
  );

delete from public.personal_notification_actions pna
where pna.notification_id like 'ann-%'
  and not exists (
    select 1 from public.announcements a where a.id = pna.notification_id
  );

-- Synchronize any already-trashed announcements with their recipient public.notifications rows
update public.notifications n
set is_deleted = true,
    deleted_at = coalesce(
      n.deleted_at,
      nullif(a.payload->>'trashedAt', '')::timestamptz,
      now()
    ),
    is_archived = false,
    archived_at = null,
    deleted_by_super_admin = (
      coalesce(a.payload->>'trashedByRole', '') = 'Super Admin'
      or exists (
        select 1 from public.user_profiles p
        where p.id::text = coalesce(a.payload->>'trashedById', '')
          and p.role = 'Super Admin'
      )
    ),
    deleted_by_name = coalesce(nullif(a.payload->>'trashedBy', ''), 'Staff')
from public.announcements a
where n.announcement_id = a.id
  and nullif(btrim(coalesce(a.payload->>'trashedAt', '')), '') is not null;

-- Drop legacy overly-permissive policy ("Users manage own notifications" FOR ALL) & replace cleanly
drop policy if exists "Users manage own notifications" on public.notifications;
drop policy if exists "Users read own notifications" on public.notifications;
drop policy if exists "Users update own notifications" on public.notifications;
drop policy if exists "Users delete own notifications" on public.notifications;
drop policy if exists "Super admin read all notifications or users read own" on public.notifications;
drop policy if exists "Staff or self insert notifications" on public.notifications;
drop policy if exists "Users update own non-superseded notifications" on public.notifications;
drop policy if exists "Super admin or users delete own notifications" on public.notifications;

create policy "Super admin read all notifications or users read own"
  on public.notifications for select to authenticated
  using (
    (select public.is_active_super_admin())
    or (
      user_id = (select auth.uid())
      and not coalesce(deleted_by_super_admin, false)
      and (
        nullif(btrim(coalesce(announcement_id, '')), '') is null
        or exists (
          select 1 from public.announcements a
          where a.id = notifications.announcement_id
            and nullif(btrim(coalesce(a.payload->>'trashedAt', '')), '') is null
        )
      )
    )
  );

create policy "Staff or self insert notifications"
  on public.notifications for insert to authenticated
  with check (
    (select public.is_active_staff())
    or user_id = (select auth.uid())
  );

create policy "Users update own non-superseded notifications"
  on public.notifications for update to authenticated
  using (
    (select public.is_active_super_admin())
    or (
      user_id = (select auth.uid())
      and not coalesce(deleted_by_super_admin, false)
      and (
        nullif(btrim(coalesce(announcement_id, '')), '') is null
        or exists (
          select 1 from public.announcements a
          where a.id = notifications.announcement_id
            and nullif(btrim(coalesce(a.payload->>'trashedAt', '')), '') is null
        )
      )
    )
  )
  with check (
    (select public.is_active_super_admin())
    or (
      user_id = (select auth.uid())
      and not coalesce(deleted_by_super_admin, false)
    )
  );

create policy "Super admin or users delete own notifications"
  on public.notifications for delete to authenticated
  using (
    (select public.is_active_super_admin())
    or (
      user_id = (select auth.uid())
      and not coalesce(deleted_by_super_admin, false)
    )
  );

-- Update personal notification state RPC so users cannot override Super Admin global deletion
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
  is_super boolean := (select public.is_active_super_admin());
  notif_row public.notifications%rowtype;
  now_ts timestamptz := now();
begin
  if caller_uid is null then
    raise exception 'Authentication required';
  end if;

  select * into notif_row
  from public.notifications
  where id = target_notification_id;

  if not found then
    return;
  end if;

  if not is_super and notif_row.user_id <> caller_uid then
    raise exception 'Access denied';
  end if;

  if not is_super and coalesce(notif_row.deleted_by_super_admin, false) then
    raise exception 'This notification was deleted by a Super Admin and cannot be restored';
  end if;

  if not is_super
     and nullif(btrim(coalesce(notif_row.announcement_id, '')), '') is not null
     and exists (
       select 1 from public.announcements a
       where a.id = notif_row.announcement_id
         and nullif(btrim(coalesce(a.payload->>'trashedAt', '')), '') is not null
     ) then
    raise exception 'This announcement has been deleted and cannot be restored by recipients';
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
    end,
    deleted_by_super_admin = case
      when is_super and p_is_deleted is true then true
      when is_super and p_is_deleted is false then false
      else deleted_by_super_admin
    end,
    deleted_by = case
      when p_is_deleted is true then caller_uid
      when p_is_deleted is false then null
      else deleted_by
    end
  where id = target_notification_id;
end;
$$;

-- ============================================================================
-- 2. ANNOUNCEMENTS RLS: PROTECT SUPER ADMIN DELETIONS & OWNERSHIP HIERARCHY
-- ============================================================================

drop policy if exists "Staff update announcements" on public.announcements;
create policy "Staff update announcements"
  on public.announcements for update to authenticated
  using (
    (select public.is_active_super_admin())
    or (
      (select public.is_active_staff())
      and coalesce(nullif(payload->>'senderId', ''), updated_by::text) = (select auth.uid())::text
      and coalesce(payload->>'trashedByRole', '') <> 'Super Admin'
    )
  )
  with check (
    (select public.is_active_super_admin())
    or (
      (select public.is_active_staff())
      and coalesce(nullif(payload->>'senderId', ''), updated_by::text) = (select auth.uid())::text
      and coalesce(payload->>'trashedByRole', '') <> 'Super Admin'
    )
  );

drop policy if exists "Staff delete announcements" on public.announcements;
create policy "Staff delete announcements"
  on public.announcements for delete to authenticated
  using (
    (select public.is_active_super_admin())
    or (
      (select public.is_active_staff())
      and coalesce(nullif(payload->>'senderId', ''), updated_by::text) = (select auth.uid())::text
      and coalesce(payload->>'trashedByRole', '') <> 'Super Admin'
    )
  );

-- ============================================================================
-- 3. AUTHORITATIVE STAFF SOFT DELETE / RESTORE / PERMANENT DELETE RPCs
-- ============================================================================

create or replace function public.staff_soft_delete_announcement(
  target_announcement_id text,
  delete_notes text default ''
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_profile public.user_profiles%rowtype;
  ann_row public.announcements%rowtype;
  now_ts timestamptz := now();
  owner_id text;
  updated_payload jsonb;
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
    raise exception 'Only active Organizers or Super Admins can delete announcements';
  end if;

  select * into ann_row
  from public.announcements
  where id = target_announcement_id;

  if not found then
    raise exception 'Announcement not found';
  end if;

  owner_id := coalesce(nullif(ann_row.payload->>'senderId', ''), ann_row.updated_by::text);
  if actor_profile.role <> 'Super Admin' and owner_id <> actor_profile.id::text then
    raise exception 'Organizers can only delete announcements they created; Super Admins can delete any announcement';
  end if;

  updated_payload := ann_row.payload || jsonb_build_object(
    'trashedAt', now_ts::text,
    'trashedBy', actor_profile.full_name,
    'trashedById', actor_profile.id::text,
    'trashedByRole', actor_profile.role,
    'updatedAt', now_ts::text
  );

  update public.announcements
  set payload = updated_payload,
      updated_by = actor_profile.id,
      updated_at = now_ts
  where id = target_announcement_id;

  -- Propagate soft deletion across ALL recipient notification rows immediately
  update public.notifications
  set is_deleted = true,
      deleted_at = coalesce(deleted_at, now_ts),
      is_archived = false,
      archived_at = null,
      deleted_by_super_admin = (actor_profile.role = 'Super Admin'),
      deleted_by = actor_profile.id,
      deleted_by_name = actor_profile.full_name
  where announcement_id = target_announcement_id;

  insert into public.announcement_audit_logs (
    announcement_id, announcement_title, action, actor_id, actor_name, actor_role, notes
  ) values (
    ann_row.id,
    coalesce(ann_row.payload->>'title', 'Untitled Notice'),
    'soft_deleted',
    actor_profile.id,
    actor_profile.full_name,
    actor_profile.role,
    coalesce(nullif(btrim(coalesce(delete_notes, '')), ''), 'Moved to Recycle Bin for all users')
  );

  insert into public.activity_logs (
    user_id, user_email, user_name, actor_id, actor_name,
    action, category, details
  ) values (
    actor_profile.id, actor_profile.email, actor_profile.full_name,
    actor_profile.id, actor_profile.full_name,
    'announcement_soft_deleted', 'notifications',
    'Deleted "' || coalesce(ann_row.payload->>'title', ann_row.id) || '" globally for all users'
  );
end;
$$;

revoke all on function public.staff_soft_delete_announcement(text, text) from public;
grant execute on function public.staff_soft_delete_announcement(text, text) to authenticated;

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
  trashed_by_super_admin boolean := false;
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

  trashed_by_super_admin :=
    coalesce(target_row.payload->>'trashedByRole', '') = 'Super Admin'
    or exists (
      select 1
      from public.user_profiles p
      where p.id::text = coalesce(target_row.payload->>'trashedById', '')
        and p.role = 'Super Admin'
    );

  if actor_profile.role <> 'Super Admin' then
    if trashed_by_super_admin then
      raise exception 'Notices deleted by a Super Admin can only be restored by a Super Admin';
    end if;
    if coalesce(nullif(target_row.payload->>'senderId', ''), target_row.updated_by::text) <> actor_profile.id::text then
      raise exception 'Organizers can only restore notices they created';
    end if;
  end if;

  next_payload := (target_row.payload - 'trashedAt' - 'trashedBy' - 'trashedById' - 'trashedByRole') || jsonb_build_object(
    'restoredAt', now_ts::text,
    'restoredBy', actor_profile.full_name,
    'updatedAt', now_ts::text
  );

  update public.announcements
  set payload = next_payload,
      updated_by = actor_profile.id,
      updated_at = now_ts
  where id = target_announcement_id;

  -- Restore recipient notifications cleanly across all recipients
  update public.notifications
  set is_deleted = false,
      deleted_at = null,
      deleted_by_super_admin = false,
      deleted_by = null,
      deleted_by_name = ''
  where announcement_id = target_announcement_id;

  -- Clear personal deleted flag if actor had also soft-deleted personally
  update public.personal_notification_actions
  set state = jsonb_set(
        jsonb_set(coalesce(state, '{}'::jsonb), '{deleted}', 'false'::jsonb),
        '{deletedAt}', 'null'::jsonb
      ),
      updated_at = now_ts
  where notification_id = target_announcement_id
    and user_id = actor_profile.id;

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

revoke all on function public.staff_restore_announcement(text, text) from public;
grant execute on function public.staff_restore_announcement(text, text) to authenticated;

create or replace function public.staff_permanent_delete_announcement(
  target_announcement_id text,
  delete_notes text default ''
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_profile public.user_profiles%rowtype;
  ann_row public.announcements%rowtype;
  owner_id text;
  trashed_by_super_admin boolean := false;
  ann_title text := target_announcement_id;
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
    raise exception 'Only active Organizers or Super Admins can permanently delete announcements';
  end if;

  select * into ann_row
  from public.announcements
  where id = target_announcement_id;

  if found then
    ann_title := coalesce(ann_row.payload->>'title', target_announcement_id);
    owner_id := coalesce(nullif(ann_row.payload->>'senderId', ''), ann_row.updated_by::text);
    trashed_by_super_admin :=
      coalesce(ann_row.payload->>'trashedByRole', '') = 'Super Admin'
      or exists (
        select 1
        from public.user_profiles p
        where p.id::text = coalesce(ann_row.payload->>'trashedById', '')
          and p.role = 'Super Admin'
      );

    if actor_profile.role <> 'Super Admin' then
      if trashed_by_super_admin then
        raise exception 'Notices deleted by a Super Admin can only be permanently purged by a Super Admin';
      end if;
      if owner_id <> actor_profile.id::text then
        raise exception 'Organizers can only permanently delete their own announcements';
      end if;
    end if;
  elsif actor_profile.role <> 'Super Admin' then
    return;
  end if;

  -- Purge all dependent notifications, delivery logs, retry history, and personal action states atomically
  delete from public.notification_retry_history where announcement_id = target_announcement_id;
  delete from public.notification_delivery_logs where announcement_id = target_announcement_id;
  delete from public.notifications where announcement_id = target_announcement_id;
  delete from public.personal_notification_actions where notification_id = target_announcement_id;
  delete from public.announcements where id = target_announcement_id;

  insert into public.announcement_audit_logs (
    announcement_id, announcement_title, action, actor_id, actor_name, actor_role, notes
  ) values (
    target_announcement_id,
    ann_title,
    'permanently_deleted',
    actor_profile.id,
    actor_profile.full_name,
    actor_profile.role,
    coalesce(nullif(btrim(coalesce(delete_notes, '')), ''), 'Permanently purged globally across all users')
  );

  insert into public.activity_logs (
    user_id, user_email, user_name, actor_id, actor_name,
    action, category, details
  ) values (
    actor_profile.id, actor_profile.email, actor_profile.full_name,
    actor_profile.id, actor_profile.full_name,
    'announcement_permanently_deleted', 'notifications',
    'Permanently purged "' || ann_title || '" across all recipients'
  );

  insert into public.recycle_bin_retention_logs (
    log_type, scope, target_id, target_label, items_purged,
    actor_id, actor_name, details, created_at
  ) values (
    'cleanup',
    'announcements',
    target_announcement_id,
    ann_title,
    1,
    actor_profile.id,
    actor_profile.full_name,
    coalesce(nullif(btrim(coalesce(delete_notes, '')), ''), 'Permanently purged announcement and all recipient notifications'),
    now()
  );
end;
$$;

revoke all on function public.staff_permanent_delete_announcement(text, text) from public;
grant execute on function public.staff_permanent_delete_announcement(text, text) to authenticated;

-- Update dispatch_announcement_deliveries to populate category + sender_name and reset delete flags on re-dispatch
create or replace function public.dispatch_announcement_deliveries(
  target_announcement_id text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_profile public.user_profiles%rowtype;
  ann_row public.announcements%rowtype;
  owner_id text;
  now_ts timestamptz := now();
  target_user_ids text[];
  target_roles text[];
  target_depts text[];
  target_rooms text[];
  everyone_flag boolean;
  channels_arr text[];
  ch text;
  rec record;
  notif_title text;
  notif_body text;
  notif_priority text;
  notif_category text;
  notif_sender text;
  pref_enabled boolean;
  log_status text;
  log_provider text;
  log_err_code text;
  log_err_msg text;
  final_payload jsonb;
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
    raise exception 'Only active approved Organizers or Super Admins can dispatch notices';
  end if;

  select * into ann_row
  from public.announcements
  where id = target_announcement_id;

  if not found then
    raise exception 'Announcement not found';
  end if;

  owner_id := coalesce(nullif(ann_row.payload->>'senderId', ''), ann_row.updated_by::text);
  if actor_profile.role <> 'Super Admin' and owner_id <> actor_profile.id::text then
    raise exception 'Organizers can only dispatch deliveries for their own notices';
  end if;

  notif_title := coalesce(nullif(ann_row.payload->>'title', ''), 'BAUST CSE Fest Notice');
  notif_body := coalesce(nullif(ann_row.payload->>'summary', ''), coalesce(ann_row.payload->>'body', ''));
  notif_priority := coalesce(nullif(ann_row.payload->>'priority', ''), 'Normal');
  notif_category := coalesce(nullif(ann_row.payload->>'type', ''), 'Announcement');
  notif_sender := coalesce(nullif(ann_row.payload->>'senderName', ''), actor_profile.full_name);

  everyone_flag := coalesce((ann_row.payload->'targeting'->>'everyoneAttending')::boolean, false);

  select coalesce(array_agg(x), array[]::text[]) into target_user_ids
  from jsonb_array_elements_text(coalesce(ann_row.payload->'targeting'->'targetUserIds', '[]'::jsonb)) x;

  select coalesce(array_agg(x), array[]::text[]) into target_roles
  from jsonb_array_elements_text(coalesce(ann_row.payload->'targeting'->'roles', '[]'::jsonb)) x;

  select coalesce(array_agg(x), array[]::text[]) into target_depts
  from jsonb_array_elements_text(coalesce(ann_row.payload->'targeting'->'departments', '[]'::jsonb)) x;

  select coalesce(array_agg(x), array[]::text[]) into target_rooms
  from jsonb_array_elements_text(coalesce(ann_row.payload->'targeting'->'rooms', '[]'::jsonb)) x;

  select coalesce(array_agg(x), array['In-App']::text[]) into channels_arr
  from jsonb_array_elements_text(coalesce(ann_row.payload->'channels', '["In-App"]'::jsonb)) x;

  if array_length(channels_arr, 1) is null then
    channels_arr := array['In-App'];
  end if;

  for rec in
    select p.*
    from public.user_profiles p
    where p.account_status = 'Active'
      and p.approval_status <> 'Rejected'
      and not coalesce(p.is_deleted, false)
      and not coalesce(p.is_archived, false)
      and (
        (coalesce(array_length(target_user_ids, 1), 0) > 0 and p.id::text = any(target_user_ids))
        or (
          coalesce(array_length(target_user_ids, 1), 0) = 0
          and (
            everyone_flag = true
            or (p.approval_status = 'Pending' and 'Participant' = any(target_roles))
            or (p.approval_status = 'Approved' and p.role = any(target_roles))
          )
          and (
            coalesce(array_length(target_depts, 1), 0) = 0
            or coalesce(p.department, '') = ''
            or p.department = any(target_depts)
          )
        )
      )
  loop
    foreach ch in array channels_arr loop
      if ch not in ('In-App', 'Email', 'SMS', 'Push Notification', 'Web Notification') then
        continue;
      end if;

      pref_enabled := true;
      if ch = 'In-App' then
        pref_enabled := coalesce((rec.notification_preferences->>'inApp')::boolean, true);
      elsif ch = 'Email' then
        pref_enabled := coalesce((rec.notification_preferences->>'email')::boolean, true);
      elsif ch in ('Push Notification', 'Web Notification') then
        pref_enabled := coalesce((rec.notification_preferences->>'push')::boolean, true);
      end if;

      if not pref_enabled then
        log_status := 'Skipped';
        log_provider := 'user-preference';
        log_err_code := 'PREFERENCE_DISABLED';
        log_err_msg := 'Recipient opted out of ' || ch || ' notifications.';
      elsif ch = 'In-App' then
        insert into public.notifications (
          user_id, announcement_id, title, body, channel, priority, category, sender_name
        ) values (
          rec.id, target_announcement_id, notif_title, left(notif_body, 500), 'In-App', notif_priority, notif_category, notif_sender
        )
        on conflict (user_id, announcement_id) do update
        set title = excluded.title,
            body = excluded.body,
            priority = excluded.priority,
            category = excluded.category,
            sender_name = excluded.sender_name,
            is_deleted = false,
            deleted_at = null,
            deleted_by_super_admin = false,
            deleted_by = null,
            deleted_by_name = '';

        log_status := 'Delivered';
        log_provider := 'supabase-realtime-in-app';
        log_err_code := '';
        log_err_msg := '';
      elsif ch = 'Email' and btrim(coalesce(rec.email, '')) = '' then
        log_status := 'Skipped';
        log_provider := 'email-gateway';
        log_err_code := 'MISSING_EMAIL';
        log_err_msg := 'Recipient profile has no email address.';
      elsif ch = 'SMS' and btrim(coalesce(rec.phone, '')) = '' then
        log_status := 'Skipped';
        log_provider := 'sms-gateway';
        log_err_code := 'MISSING_PHONE';
        log_err_msg := 'Recipient profile has no mobile number.';
      else
        log_status := 'Gateway Not Configured';
        log_provider := case ch
          when 'Email' then 'smtp-email-gateway'
          when 'SMS' then 'sms-gateway'
          when 'Push Notification' then 'fcm-push-gateway'
          else 'web-push-gateway'
        end;
        log_err_code := 'GATEWAY_NOT_CONFIGURED';
        log_err_msg := ch || ' delivery gateway credentials are not configured on this Supabase project.';
      end if;

      insert into public.notification_delivery_logs (
        announcement_id, recipient_id, recipient_name, recipient_email, recipient_phone,
        recipient_role, channel, status, gateway_provider, error_code, error_message,
        attempt_count, last_attempt_at, delivered_at
      ) values (
        target_announcement_id,
        rec.id,
        coalesce(nullif(rec.full_name, ''), rec.email),
        coalesce(rec.email, ''),
        coalesce(rec.phone, ''),
        coalesce(rec.role, 'Participant'),
        ch,
        log_status,
        log_provider,
        log_err_code,
        log_err_msg,
        1,
        now_ts,
        case when log_status = 'Delivered' then now_ts else null end
      )
      on conflict (announcement_id, recipient_id, channel) where recipient_id is not null
      do update set
        recipient_name = excluded.recipient_name,
        recipient_email = excluded.recipient_email,
        recipient_phone = excluded.recipient_phone,
        recipient_role = excluded.recipient_role,
        status = excluded.status,
        gateway_provider = excluded.gateway_provider,
        error_code = excluded.error_code,
        error_message = excluded.error_message,
        attempt_count = public.notification_delivery_logs.attempt_count + 1,
        last_attempt_at = now_ts,
        delivered_at = coalesce(excluded.delivered_at, public.notification_delivery_logs.delivered_at);
    end loop;
  end loop;

  final_payload := public.recalculate_announcement_delivery_metrics(target_announcement_id);

  insert into public.activity_logs (
    user_id, user_email, user_name, actor_id, actor_name,
    action, category, details
  ) values (
    actor_profile.id, actor_profile.email, actor_profile.full_name,
    actor_profile.id, actor_profile.full_name,
    'announcement_dispatched', 'notifications',
    'Dispatched "' || notif_title || '" (' ||
      coalesce(final_payload->>'deliveredCount', '0') || '/' ||
      coalesce(final_payload->>'totalRecipients', '0') || ' delivered)'
  );

  return final_payload;
end;
$$;

-- ============================================================================
-- 4. SUPER ADMIN GLOBAL NOTIFICATION DELETE / RESTORE / EMPTY TRASH RPCs
-- ============================================================================

create or replace function public.super_admin_delete_notification(
  target_notification_id uuid,
  p_permanent boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_profile public.user_profiles%rowtype;
  notif_row public.notifications%rowtype;
  ann_id text;
  now_ts timestamptz := now();
  affected_rows integer := 0;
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
    raise exception 'Only an active approved Super Admin can globally delete notifications';
  end if;

  select * into notif_row
  from public.notifications
  where id = target_notification_id;

  if not found then
    return jsonb_build_object('affectedCount', 0, 'permanent', p_permanent);
  end if;

  ann_id := nullif(btrim(coalesce(notif_row.announcement_id, '')), '');

  if p_permanent then
    if ann_id is not null then
      perform public.staff_permanent_delete_announcement(
        ann_id,
        'Permanently purged globally from Enterprise Notification Center'
      );
      delete from public.notifications where id = target_notification_id or announcement_id = ann_id;
      get diagnostics affected_rows = row_count;
    else
      delete from public.personal_notification_actions
      where notification_id = 'cloud-alert:' || target_notification_id::text;

      delete from public.notifications where id = target_notification_id;
      get diagnostics affected_rows = row_count;

      insert into public.recycle_bin_retention_logs (
        log_type, scope, target_id, target_label, items_purged,
        actor_id, actor_name, details, created_at
      ) values (
        'cleanup', 'notifications', target_notification_id::text,
        coalesce(nullif(notif_row.title, ''), 'Notification'),
        greatest(1, affected_rows),
        actor_profile.id, actor_profile.full_name,
        'Super Admin permanently purged notification globally',
        now_ts
      );

      insert into public.activity_logs (
        user_id, user_email, user_name, actor_id, actor_name,
        action, category, details
      ) values (
        actor_profile.id, actor_profile.email, actor_profile.full_name,
        actor_profile.id, actor_profile.full_name,
        'notification_permanently_deleted', 'notifications',
        'Permanently deleted notification "' || coalesce(nullif(notif_row.title, ''), target_notification_id::text) || '"'
      );
    end if;
  else
    if ann_id is not null and exists (select 1 from public.announcements where id = ann_id) then
      perform public.staff_soft_delete_announcement(
        ann_id,
        'Deleted globally from Enterprise Notification Center'
      );
      select count(*) into affected_rows from public.notifications where announcement_id = ann_id;
    else
      update public.notifications
      set is_deleted = true,
          deleted_at = coalesce(deleted_at, now_ts),
          is_archived = false,
          archived_at = null,
          deleted_by_super_admin = true,
          deleted_by = actor_profile.id,
          deleted_by_name = actor_profile.full_name
      where id = target_notification_id
         or (ann_id is not null and announcement_id = ann_id);
      get diagnostics affected_rows = row_count;

      insert into public.activity_logs (
        user_id, user_email, user_name, actor_id, actor_name,
        action, category, details
      ) values (
        actor_profile.id, actor_profile.email, actor_profile.full_name,
        actor_profile.id, actor_profile.full_name,
        'notification_soft_deleted', 'notifications',
        'Moved notification "' || coalesce(nullif(notif_row.title, ''), target_notification_id::text) || '" to Trash globally'
      );
    end if;
  end if;

  return jsonb_build_object(
    'affectedCount', affected_rows,
    'announcementId', ann_id,
    'permanent', p_permanent
  );
end;
$$;

revoke all on function public.super_admin_delete_notification(uuid, boolean) from public;
grant execute on function public.super_admin_delete_notification(uuid, boolean) to authenticated;

create or replace function public.super_admin_restore_notification(
  target_notification_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_profile public.user_profiles%rowtype;
  notif_row public.notifications%rowtype;
  ann_id text;
  now_ts timestamptz := now();
  restored_rows integer := 0;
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
    raise exception 'Only an active approved Super Admin can globally restore notifications';
  end if;

  select * into notif_row
  from public.notifications
  where id = target_notification_id;

  if not found then
    return jsonb_build_object('restoredCount', 0);
  end if;

  ann_id := nullif(btrim(coalesce(notif_row.announcement_id, '')), '');

  if ann_id is not null and exists (
    select 1 from public.announcements where id = ann_id and coalesce(payload->>'trashedAt', '') <> ''
  ) then
    perform public.staff_restore_announcement(
      ann_id,
      'Restored globally from Enterprise Notification Center'
    );
  end if;

  update public.notifications
  set is_deleted = false,
      deleted_at = null,
      is_archived = false,
      archived_at = null,
      deleted_by_super_admin = false,
      deleted_by = null,
      deleted_by_name = ''
  where id = target_notification_id
     or (ann_id is not null and announcement_id = ann_id);
  get diagnostics restored_rows = row_count;

  insert into public.recycle_bin_retention_logs (
    log_type, scope, target_id, target_label, items_purged,
    actor_id, actor_name, details, created_at
  ) values (
    'restore', 'notifications', target_notification_id::text,
    coalesce(nullif(notif_row.title, ''), 'Notification'),
    0,
    actor_profile.id, actor_profile.full_name,
    'Restored notification globally for all recipients',
    now_ts
  );

  return jsonb_build_object('restoredCount', restored_rows, 'announcementId', ann_id);
end;
$$;

revoke all on function public.super_admin_restore_notification(uuid) from public;
grant execute on function public.super_admin_restore_notification(uuid) to authenticated;

create or replace function public.super_admin_empty_notification_trash()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_profile public.user_profiles%rowtype;
  now_ts timestamptz := now();
  rec_ann record;
  purged_ann integer := 0;
  purged_notif integer := 0;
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
    raise exception 'Only an active approved Super Admin can empty notification trash globally';
  end if;

  for rec_ann in
    select id
    from public.announcements
    where nullif(btrim(coalesce(payload->>'trashedAt', '')), '') is not null
  loop
    perform public.staff_permanent_delete_announcement(
      rec_ann.id,
      'Emptied Notification Trash globally'
    );
    purged_ann := purged_ann + 1;
  end loop;

  delete from public.notifications
  where coalesce(is_deleted, false) = true;
  get diagnostics purged_notif = row_count;

  if purged_notif > 0 then
    insert into public.recycle_bin_retention_logs (
      log_type, scope, target_id, target_label, items_purged,
      actor_id, actor_name, details, created_at
    ) values (
      'cleanup', 'notifications', 'notifications', 'Emptied Notification Trash',
      purged_notif, actor_profile.id, actor_profile.full_name,
      'Super Admin emptied ' || purged_notif || ' trashed notification(s) globally',
      now_ts
    );
  end if;

  return jsonb_build_object(
    'purgedAnnouncements', purged_ann,
    'purgedNotifications', purged_notif,
    'totalPurged', purged_ann + purged_notif
  );
end;
$$;

revoke all on function public.super_admin_empty_notification_trash() from public;
grant execute on function public.super_admin_empty_notification_trash() to authenticated;

-- Upgrade retention cleanup RPC so auto-purged announcements also purge recipient notifications & delivery logs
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

  -- 1) Expired Notifications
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
        'cleanup', 'notifications', 'notifications', 'Expired Notifications',
        v_purged_notif, v_notif_days, actor_id_val, actor_name_val,
        'Auto-purged ' || v_purged_notif || ' deleted notification(s) past ' || v_notif_days || '-day retention',
        now_ts
      );
    end if;
  end if;

  -- 2) Expired Announcements + all linked recipient notifications/delivery logs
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

      delete from public.notification_retry_history where announcement_id = rec_ann.id;
      delete from public.notification_delivery_logs where announcement_id = rec_ann.id;
      delete from public.notifications where announcement_id = rec_ann.id;
      delete from public.personal_notification_actions where notification_id = rec_ann.id;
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

notify pgrst, 'reload schema';
