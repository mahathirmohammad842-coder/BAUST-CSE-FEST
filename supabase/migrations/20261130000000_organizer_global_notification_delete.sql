-- Organizer & Super Admin Global Notification Deletion + PostgREST Schema Cache Reload
-- Guarantees:
-- 1. Both Super Admin and approved Organizer can delete notifications/announcements and sync immediately to ALL users.
-- 2. Strict Super Admin > Organizer > User hierarchy: Organizers cannot edit, restore, or purge items authored or deleted by a Super Admin.
-- 3. PostgREST schema cache is reloaded cleanly at the end so all RPCs are immediately callable.

-- ============================================================================
-- 1. HARDEN PUBLIC.NOTIFICATIONS SCHEMA, REALTIME & RLS
-- ============================================================================

alter table public.notifications
  add column if not exists deleted_by_super_admin boolean not null default false,
  add column if not exists deleted_by uuid references auth.users (id) on delete set null,
  add column if not exists deleted_by_name text not null default '',
  add column if not exists deleted_by_role text not null default '';

create index if not exists idx_notifications_announcement_id
  on public.notifications (announcement_id)
  where announcement_id <> '';

create index if not exists idx_notifications_deleted_scope
  on public.notifications (is_deleted, deleted_by_role, deleted_by_super_admin);

-- Ensure full row payloads for Realtime DELETE/UPDATE events across all connected clients
alter table public.notifications replica identity full;
alter table public.announcements replica identity full;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'notifications'
    ) then
      alter publication supabase_realtime add table public.notifications;
    end if;
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'announcements'
    ) then
      alter publication supabase_realtime add table public.announcements;
    end if;
  end if;
end $$;

-- Backfill deleted_by_role on existing trashed notifications
update public.notifications n
set deleted_by_role = case
  when coalesce(n.deleted_by_super_admin, false) then 'Super Admin'
  when exists (
    select 1 from public.announcements a
    where a.id = n.announcement_id
      and coalesce(a.payload->>'trashedByRole', '') = 'Organizer'
  ) then 'Organizer'
  when coalesce(n.deleted_by_role, '') <> '' then n.deleted_by_role
  when n.deleted_by is not null and exists (
    select 1 from public.user_profiles p where p.id = n.deleted_by and p.role = 'Super Admin'
  ) then 'Super Admin'
  when n.deleted_by is not null and n.deleted_by <> n.user_id and exists (
    select 1 from public.user_profiles p where p.id = n.deleted_by and p.role = 'Organizer'
  ) then 'Organizer'
  else 'Self'
end
where coalesce(n.is_deleted, false) = true
  and coalesce(n.deleted_by_role, '') = '';

-- Synchronize any trashed announcements with their recipient notification rows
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
    deleted_by_role = case
      when coalesce(a.payload->>'trashedByRole', '') in ('Super Admin', 'Organizer')
        then a.payload->>'trashedByRole'
      when exists (
        select 1 from public.user_profiles p
        where p.id::text = coalesce(a.payload->>'trashedById', '')
          and p.role = 'Super Admin'
      ) then 'Super Admin'
      else 'Organizer'
    end,
    deleted_by_name = coalesce(nullif(a.payload->>'trashedBy', ''), 'Staff')
from public.announcements a
where n.announcement_id = a.id
  and nullif(btrim(coalesce(a.payload->>'trashedAt', '')), '') is not null;

-- Replace notifications RLS policies so globally deleted notifications (by Super Admin OR Organizer)
-- are hidden from all non-managing recipients immediately.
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
      (select public.is_active_staff())
      and not coalesce(deleted_by_super_admin, false)
      and coalesce(deleted_by_role, '') <> 'Super Admin'
      and (
        user_id = (select auth.uid())
        or deleted_by = (select auth.uid())
        or (
          nullif(btrim(coalesce(announcement_id, '')), '') is not null
          and exists (
            select 1 from public.announcements a
            where a.id = notifications.announcement_id
              and coalesce(nullif(a.payload->>'senderId', ''), a.updated_by::text) = (select auth.uid())::text
          )
        )
      )
    )
    or (
      user_id = (select auth.uid())
      and not coalesce(deleted_by_super_admin, false)
      and coalesce(deleted_by_role, '') not in ('Super Admin', 'Organizer')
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
      (select public.is_active_staff())
      and not coalesce(deleted_by_super_admin, false)
      and coalesce(deleted_by_role, '') <> 'Super Admin'
      and (
        user_id = (select auth.uid())
        or deleted_by = (select auth.uid())
        or (
          nullif(btrim(coalesce(announcement_id, '')), '') is not null
          and exists (
            select 1 from public.announcements a
            where a.id = notifications.announcement_id
              and coalesce(nullif(a.payload->>'senderId', ''), a.updated_by::text) = (select auth.uid())::text
              and coalesce(a.payload->>'trashedByRole', '') <> 'Super Admin'
              and coalesce(a.payload->>'senderRole', '') <> 'Super Admin'
          )
        )
      )
    )
    or (
      user_id = (select auth.uid())
      and not coalesce(deleted_by_super_admin, false)
      and coalesce(deleted_by_role, '') not in ('Super Admin', 'Organizer')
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
      (select public.is_active_staff())
      and not coalesce(deleted_by_super_admin, false)
      and coalesce(deleted_by_role, '') <> 'Super Admin'
    )
    or (
      user_id = (select auth.uid())
      and not coalesce(deleted_by_super_admin, false)
      and coalesce(deleted_by_role, '') not in ('Super Admin', 'Organizer')
    )
  );

create policy "Super admin or users delete own notifications"
  on public.notifications for delete to authenticated
  using (
    (select public.is_active_super_admin())
    or (
      (select public.is_active_staff())
      and not coalesce(deleted_by_super_admin, false)
      and coalesce(deleted_by_role, '') <> 'Super Admin'
      and (
        user_id = (select auth.uid())
        or deleted_by = (select auth.uid())
        or (
          nullif(btrim(coalesce(announcement_id, '')), '') is not null
          and exists (
            select 1 from public.announcements a
            where a.id = notifications.announcement_id
              and coalesce(nullif(a.payload->>'senderId', ''), a.updated_by::text) = (select auth.uid())::text
              and coalesce(a.payload->>'trashedByRole', '') <> 'Super Admin'
              and coalesce(a.payload->>'senderRole', '') <> 'Super Admin'
          )
        )
      )
    )
    or (
      user_id = (select auth.uid())
      and not coalesce(deleted_by_super_admin, false)
      and coalesce(deleted_by_role, '') not in ('Super Admin', 'Organizer')
    )
  );

-- ============================================================================
-- 2. ANNOUNCEMENTS RLS: PROTECT SUPER ADMIN ITEMS & ALLOW ORGANIZER OWNERS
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
      and coalesce(payload->>'senderRole', '') <> 'Super Admin'
    )
  )
  with check (
    (select public.is_active_super_admin())
    or (
      (select public.is_active_staff())
      and coalesce(nullif(payload->>'senderId', ''), updated_by::text) = (select auth.uid())::text
      and coalesce(payload->>'trashedByRole', '') <> 'Super Admin'
      and coalesce(payload->>'senderRole', '') <> 'Super Admin'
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
      and coalesce(payload->>'senderRole', '') <> 'Super Admin'
    )
  );

-- ============================================================================
-- 3. PERSONAL NOTIFICATION STATE RPC (RESPECT GLOBAL DELETE HIERARCHY)
-- ============================================================================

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

  if not is_super and (
    coalesce(notif_row.deleted_by_super_admin, false)
    or coalesce(notif_row.deleted_by_role, '') = 'Super Admin'
  ) then
    raise exception 'This notification was deleted by a Super Admin and cannot be restored';
  end if;

  if not is_super
     and coalesce(notif_row.deleted_by_role, '') = 'Organizer'
     and notif_row.deleted_by <> caller_uid then
    raise exception 'This notification was globally deleted by an Organizer and cannot be restored by recipients';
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
    deleted_by_role = case
      when is_super and p_is_deleted is true then 'Super Admin'
      when p_is_deleted is true then 'Self'
      when p_is_deleted is false then ''
      else deleted_by_role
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
-- 4. UNIFIED STAFF (SUPER ADMIN + ORGANIZER) GLOBAL ANNOUNCEMENT RPCs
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
  authored_by_super_admin boolean := false;
  trashed_by_super_admin boolean := false;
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
  authored_by_super_admin :=
    coalesce(ann_row.payload->>'senderRole', '') = 'Super Admin'
    or exists (
      select 1 from public.user_profiles p
      where p.id::text = owner_id and p.role = 'Super Admin'
    );
  trashed_by_super_admin :=
    coalesce(ann_row.payload->>'trashedByRole', '') = 'Super Admin'
    or exists (
      select 1 from public.user_profiles p
      where p.id::text = coalesce(ann_row.payload->>'trashedById', '')
        and p.role = 'Super Admin'
    );

  if actor_profile.role <> 'Super Admin' then
    if authored_by_super_admin or trashed_by_super_admin then
      raise exception 'Notices created or deleted by a Super Admin cannot be modified by Organizers';
    end if;
    if owner_id <> actor_profile.id::text then
      raise exception 'Organizers can only delete announcements they created; Super Admins can delete any announcement';
    end if;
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

  -- Propagate deletion immediately across ALL recipients
  update public.notifications
  set is_deleted = true,
      deleted_at = coalesce(deleted_at, now_ts),
      is_archived = false,
      archived_at = null,
      deleted_by_super_admin = (actor_profile.role = 'Super Admin'),
      deleted_by_role = actor_profile.role,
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
  owner_id text;
  authored_by_super_admin boolean := false;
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

  owner_id := coalesce(nullif(target_row.payload->>'senderId', ''), target_row.updated_by::text);
  authored_by_super_admin :=
    coalesce(target_row.payload->>'senderRole', '') = 'Super Admin'
    or exists (
      select 1 from public.user_profiles p
      where p.id::text = owner_id and p.role = 'Super Admin'
    );
  trashed_by_super_admin :=
    coalesce(target_row.payload->>'trashedByRole', '') = 'Super Admin'
    or exists (
      select 1
      from public.user_profiles p
      where p.id::text = coalesce(target_row.payload->>'trashedById', '')
        and p.role = 'Super Admin'
    );

  if actor_profile.role <> 'Super Admin' then
    if trashed_by_super_admin or authored_by_super_admin then
      raise exception 'Notices authored or deleted by a Super Admin can only be restored by a Super Admin';
    end if;
    if owner_id <> actor_profile.id::text then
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

  update public.notifications
  set is_deleted = false,
      deleted_at = null,
      deleted_by_super_admin = false,
      deleted_by_role = '',
      deleted_by = null,
      deleted_by_name = ''
  where announcement_id = target_announcement_id;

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
  authored_by_super_admin boolean := false;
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
    authored_by_super_admin :=
      coalesce(ann_row.payload->>'senderRole', '') = 'Super Admin'
      or exists (
        select 1 from public.user_profiles p
        where p.id::text = owner_id and p.role = 'Super Admin'
      );
    trashed_by_super_admin :=
      coalesce(ann_row.payload->>'trashedByRole', '') = 'Super Admin'
      or exists (
        select 1
        from public.user_profiles p
        where p.id::text = coalesce(ann_row.payload->>'trashedById', '')
          and p.role = 'Super Admin'
      );

    if actor_profile.role <> 'Super Admin' then
      if trashed_by_super_admin or authored_by_super_admin then
        raise exception 'Notices authored or deleted by a Super Admin can only be permanently purged by a Super Admin';
      end if;
      if owner_id <> actor_profile.id::text then
        raise exception 'Organizers can only permanently delete their own announcements';
      end if;
    end if;
  elsif actor_profile.role <> 'Super Admin' then
    return;
  end if;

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

-- ============================================================================
-- 5. GLOBAL NOTIFICATION DELETE / RESTORE / EMPTY TRASH (SUPER ADMIN + ORGANIZER)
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
  is_super boolean := false;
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
    raise exception 'Only an active approved Super Admin or Organizer can globally delete notifications';
  end if;

  is_super := (actor_profile.role = 'Super Admin');

  select * into notif_row
  from public.notifications
  where id = target_notification_id;

  if not found then
    return jsonb_build_object('affectedCount', 0, 'permanent', p_permanent);
  end if;

  if not is_super and (
    coalesce(notif_row.deleted_by_super_admin, false)
    or coalesce(notif_row.deleted_by_role, '') = 'Super Admin'
  ) then
    raise exception 'Notifications deleted by a Super Admin cannot be modified or purged by an Organizer';
  end if;

  if not is_super and coalesce(notif_row.category, '') in ('System', 'Security', 'Approval', 'Role Changes') then
    raise exception 'Organizers cannot globally delete Super Admin governance or security notifications';
  end if;

  ann_id := nullif(btrim(coalesce(notif_row.announcement_id, '')), '');

  if p_permanent then
    if ann_id is not null and exists (select 1 from public.announcements where id = ann_id) then
      perform public.staff_permanent_delete_announcement(
        ann_id,
        'Permanently purged globally from Notification Center / Recycle Bin'
      );
      delete from public.notifications where id = target_notification_id or announcement_id = ann_id;
      get diagnostics affected_rows = row_count;
    else
      delete from public.personal_notification_actions
      where notification_id = 'cloud-alert:' || target_notification_id::text;

      if is_super then
        delete from public.notifications
        where id = target_notification_id
           or (
             nullif(btrim(coalesce(announcement_id, '')), '') is null
             and title = notif_row.title
             and body = notif_row.body
             and coalesce(sender_name, '') = coalesce(notif_row.sender_name, '')
             and date_trunc('minute', created_at) = date_trunc('minute', notif_row.created_at)
           );
      else
        delete from public.notifications
        where (
            id = target_notification_id
            or (
              nullif(btrim(coalesce(announcement_id, '')), '') is null
              and title = notif_row.title
              and body = notif_row.body
              and coalesce(sender_name, '') = coalesce(notif_row.sender_name, '')
              and date_trunc('minute', created_at) = date_trunc('minute', notif_row.created_at)
            )
          )
          and not coalesce(deleted_by_super_admin, false)
          and coalesce(deleted_by_role, '') <> 'Super Admin';
      end if;
      get diagnostics affected_rows = row_count;

      insert into public.recycle_bin_retention_logs (
        log_type, scope, target_id, target_label, items_purged,
        actor_id, actor_name, details, created_at
      ) values (
        'cleanup', 'notifications', target_notification_id::text,
        coalesce(nullif(notif_row.title, ''), 'Notification'),
        greatest(1, affected_rows),
        actor_profile.id, actor_profile.full_name,
        actor_profile.role || ' permanently purged notification globally across recipients',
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
        'Deleted globally for all users'
      );
      select count(*) into affected_rows from public.notifications where announcement_id = ann_id;
    else
      if is_super then
        update public.notifications
        set is_deleted = true,
            deleted_at = coalesce(deleted_at, now_ts),
            is_archived = false,
            archived_at = null,
            deleted_by_super_admin = true,
            deleted_by_role = 'Super Admin',
            deleted_by = actor_profile.id,
            deleted_by_name = actor_profile.full_name
        where id = target_notification_id
           or (ann_id is not null and announcement_id = ann_id)
           or (
             nullif(btrim(coalesce(announcement_id, '')), '') is null
             and title = notif_row.title
             and body = notif_row.body
             and coalesce(sender_name, '') = coalesce(notif_row.sender_name, '')
             and date_trunc('minute', created_at) = date_trunc('minute', notif_row.created_at)
           );
      else
        update public.notifications
        set is_deleted = true,
            deleted_at = coalesce(deleted_at, now_ts),
            is_archived = false,
            archived_at = null,
            deleted_by_super_admin = false,
            deleted_by_role = 'Organizer',
            deleted_by = actor_profile.id,
            deleted_by_name = actor_profile.full_name
        where (
            id = target_notification_id
            or (ann_id is not null and announcement_id = ann_id)
            or (
              nullif(btrim(coalesce(announcement_id, '')), '') is null
              and title = notif_row.title
              and body = notif_row.body
              and coalesce(sender_name, '') = coalesce(notif_row.sender_name, '')
              and date_trunc('minute', created_at) = date_trunc('minute', notif_row.created_at)
            )
          )
          and not coalesce(deleted_by_super_admin, false)
          and coalesce(deleted_by_role, '') <> 'Super Admin';
      end if;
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
  is_super boolean := false;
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
    raise exception 'Only an active approved Super Admin or Organizer can globally restore notifications';
  end if;

  is_super := (actor_profile.role = 'Super Admin');

  select * into notif_row
  from public.notifications
  where id = target_notification_id;

  if not found then
    return jsonb_build_object('restoredCount', 0);
  end if;

  if not is_super and (
    coalesce(notif_row.deleted_by_super_admin, false)
    or coalesce(notif_row.deleted_by_role, '') = 'Super Admin'
  ) then
    raise exception 'Notifications deleted by a Super Admin can only be restored by a Super Admin';
  end if;

  ann_id := nullif(btrim(coalesce(notif_row.announcement_id, '')), '');

  if ann_id is not null and exists (
    select 1 from public.announcements where id = ann_id and coalesce(payload->>'trashedAt', '') <> ''
  ) then
    perform public.staff_restore_announcement(
      ann_id,
      'Restored globally from Trash'
    );
  end if;

  if is_super then
    update public.notifications
    set is_deleted = false,
        deleted_at = null,
        is_archived = false,
        archived_at = null,
        deleted_by_super_admin = false,
        deleted_by_role = '',
        deleted_by = null,
        deleted_by_name = ''
    where id = target_notification_id
       or (ann_id is not null and announcement_id = ann_id)
       or (
         nullif(btrim(coalesce(announcement_id, '')), '') is null
         and title = notif_row.title
         and body = notif_row.body
         and coalesce(sender_name, '') = coalesce(notif_row.sender_name, '')
         and date_trunc('minute', created_at) = date_trunc('minute', notif_row.created_at)
       );
  else
    update public.notifications
    set is_deleted = false,
        deleted_at = null,
        is_archived = false,
        archived_at = null,
        deleted_by_super_admin = false,
        deleted_by_role = '',
        deleted_by = null,
        deleted_by_name = ''
    where (
        id = target_notification_id
        or (ann_id is not null and announcement_id = ann_id)
        or (
          nullif(btrim(coalesce(announcement_id, '')), '') is null
          and title = notif_row.title
          and body = notif_row.body
          and coalesce(sender_name, '') = coalesce(notif_row.sender_name, '')
          and date_trunc('minute', created_at) = date_trunc('minute', notif_row.created_at)
        )
      )
      and not coalesce(deleted_by_super_admin, false)
      and coalesce(deleted_by_role, '') <> 'Super Admin';
  end if;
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
  is_super boolean := false;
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
    raise exception 'Only an active approved Super Admin or Organizer can empty notification trash';
  end if;

  is_super := (actor_profile.role = 'Super Admin');

  for rec_ann in
    select id, payload, updated_by
    from public.announcements
    where nullif(btrim(coalesce(payload->>'trashedAt', '')), '') is not null
  loop
    if is_super or (
      coalesce(rec_ann.payload->>'trashedByRole', '') <> 'Super Admin'
      and coalesce(rec_ann.payload->>'senderRole', '') <> 'Super Admin'
      and coalesce(nullif(rec_ann.payload->>'senderId', ''), rec_ann.updated_by::text) = actor_profile.id::text
    ) then
      perform public.staff_permanent_delete_announcement(
        rec_ann.id,
        'Emptied Notification Trash globally'
      );
      purged_ann := purged_ann + 1;
    end if;
  end loop;

  if is_super then
    delete from public.notifications
    where coalesce(is_deleted, false) = true;
  else
    delete from public.notifications n
    where coalesce(n.is_deleted, false) = true
      and not coalesce(n.deleted_by_super_admin, false)
      and coalesce(n.deleted_by_role, '') <> 'Super Admin'
      and (
        n.deleted_by = actor_profile.id
        or n.user_id = actor_profile.id
        or exists (
          select 1 from public.announcements a
          where a.id = n.announcement_id
            and coalesce(nullif(a.payload->>'senderId', ''), a.updated_by::text) = actor_profile.id::text
        )
      );
  end if;
  get diagnostics purged_notif = row_count;

  if purged_notif > 0 then
    insert into public.recycle_bin_retention_logs (
      log_type, scope, target_id, target_label, items_purged,
      actor_id, actor_name, details, created_at
    ) values (
      'cleanup', 'notifications', 'notifications', 'Emptied Notification Trash',
      purged_notif, actor_profile.id, actor_profile.full_name,
      actor_profile.role || ' emptied ' || purged_notif || ' trashed notification(s) globally',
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

notify pgrst, 'reload schema';
