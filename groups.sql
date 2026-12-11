-- Apply after classroom.sql. Run the cutover only after testing the new UI.
begin;
-- On a fresh install, replace REPLACE_WITH_OWNER_UUID with the confirmed owner's Auth user ID.
set local app.linguapath_owner_id = 'REPLACE_WITH_OWNER_UUID';

create table public.site_admins (
  user_id uuid primary key references auth.users(id) on delete cascade
);
create table public.group_teachers (
  user_id uuid primary key references auth.users(id) on delete cascade,
  active boolean not null default true
);
create table public.study_groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 80),
  teacher_id uuid references public.group_teachers(user_id) on delete set null,
  archived_at timestamptz
);
create index study_groups_teacher on public.study_groups(teacher_id);
create table public.group_students (
  student_id uuid primary key references auth.users(id) on delete cascade,
  group_id uuid not null references public.study_groups(id)
);
create index group_students_group on public.group_students(group_id);
create table public.group_activity (
  id bigint generated always as identity primary key,
  actor_id uuid,
  action text not null,
  details jsonb not null,
  occurred_at timestamptz not null default now()
);

alter table public.site_admins enable row level security;
alter table public.group_teachers enable row level security;
alter table public.study_groups enable row level security;
alter table public.group_students enable row level security;
alter table public.group_activity enable row level security;
revoke all on public.site_admins, public.group_teachers, public.study_groups,
  public.group_students, public.group_activity from public, anon, authenticated;

-- Bootstrap the existing owner's account only.
insert into public.site_admins
select id from auth.users
where id = current_setting('app.linguapath_owner_id')::uuid and email_confirmed_at is not null;
do $$ begin
  if not exists (select 1 from public.site_admins) then
    raise exception 'Provide the Auth user ID of an existing confirmed owner account';
  end if;
end $$;
insert into public.group_teachers select user_id, true from public.site_admins;

alter table public.class_assignments add column group_id uuid references public.study_groups(id);
create index class_assignments_group on public.class_assignments(group_id);

create function public.site_is_admin()
returns boolean language sql stable security definer set search_path = ''
as $$ select exists(select 1 from public.site_admins where user_id = auth.uid()); $$;

create function public.can_manage_group(target_group uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.study_groups g
    left join public.group_teachers t on t.user_id = g.teacher_id
    where g.id = target_group and (
      public.site_is_admin() or
      (g.archived_at is null and t.active and t.user_id = auth.uid())
    )
  );
$$;

create function public.is_group_student(target_group uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.group_students s join public.study_groups g on g.id = s.group_id
    where s.student_id = auth.uid() and s.group_id = target_group and g.archived_at is null
  );
$$;

drop policy "Class members read active assignments" on public.class_assignments;
create policy "Group members read assignments" on public.class_assignments for select to authenticated
using (public.can_manage_group(group_id) or (not archived and public.is_group_student(group_id)));

-- Cached teacher pages and calls to the former dashboard must not bypass group scope.
revoke execute on function public.teacher_roster(), public.teacher_progress(),
  public.teacher_create_assignment(text,text,integer,timestamptz),
  public.teacher_archive_assignment(uuid), public.teacher_delete_student(uuid)
  from public, anon, authenticated;

create function public.teacher_groups()
returns table(id uuid, name text, archived_at timestamptz)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.site_is_admin() and not exists (
    select 1 from public.group_teachers t where t.user_id = auth.uid() and t.active
  ) then raise exception 'Teacher access required' using errcode = '42501'; end if;
  return query select g.id, g.name, g.archived_at from public.study_groups g
    where public.can_manage_group(g.id) order by g.archived_at nulls first, g.name;
end $$;

create function public.teacher_group_roster(target_group uuid)
returns table(user_id uuid, email text, state jsonb, updated_at timestamptz,
              created_at timestamptz, email_confirmed_at timestamptz)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.can_manage_group(target_group) then
    raise exception 'Group access required' using errcode = '42501';
  end if;
  return query select u.id, u.email::text, coalesce(p.state, '{}'::jsonb),
    p.updated_at, u.created_at, u.email_confirmed_at
  from public.group_students s join auth.users u on u.id = s.student_id
  left join public.student_progress p on p.user_id = u.id
  where s.group_id = target_group order by u.created_at desc;
end $$;

create function public.teacher_group_create_assignment(target_group uuid, assignment_title text,
  assignment_skill text, assignment_target integer, assignment_due timestamptz)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare result uuid;
begin
  if not public.can_manage_group(target_group) or not exists (
    select 1 from public.study_groups where id = target_group and archived_at is null
  ) then raise exception 'Active group access required' using errcode = '42501'; end if;
  if assignment_due is null or assignment_due <= now() or assignment_due > now() + interval '366 days' then
    raise exception 'Choose a future due date within one year' using errcode = '22023';
  end if;
  insert into public.class_assignments(group_id, title, skill, target, due_at, created_by)
  values (target_group, btrim(assignment_title), assignment_skill, assignment_target, assignment_due, auth.uid())
  returning id into result;
  return result;
end $$;

create function public.teacher_group_archive_assignment(assignment_id uuid)
returns boolean language plpgsql security definer set search_path = ''
as $$
begin
  update public.class_assignments a set archived = true
    where a.id = assignment_id and public.can_manage_group(a.group_id);
  return found;
end $$;

create function public.admin_group_overview()
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.site_is_admin() then raise exception 'Admin access required' using errcode = '42501'; end if;
  return jsonb_build_object(
    'teachers', (select coalesce(jsonb_agg(to_jsonb(t) || jsonb_build_object('email', u.email,
      'confirmed', u.email_confirmed_at is not null, 'invited', u.invited_at is not null) order by u.email), '[]'::jsonb)
      from public.group_teachers t join auth.users u on u.id = t.user_id),
    'groups', (select coalesce(jsonb_agg(to_jsonb(g) order by g.name), '[]'::jsonb) from public.study_groups g),
    'students', (select coalesce(jsonb_agg(jsonb_build_object('id', u.id, 'email', u.email, 'group_id', s.group_id)
      order by u.email), '[]'::jsonb) from auth.users u left join public.group_students s on s.student_id = u.id
      where u.email is not null
        and not exists (select 1 from public.group_teachers t where t.user_id = u.id)
        and not exists (select 1 from public.site_admins a where a.user_id = u.id)),
    'activity', (select coalesce(jsonb_agg(to_jsonb(log) order by log.id desc), '[]'::jsonb)
      from (select * from public.group_activity order by id desc limit 50) log)
  );
end $$;

create function public.admin_save_group(target_group uuid, group_name text, assigned_teacher uuid, archive_group boolean)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare result uuid;
begin
  if not public.site_is_admin() then raise exception 'Admin access required' using errcode = '42501'; end if;
  if not coalesce(archive_group, false) and assigned_teacher is not null and not exists (
    select 1 from public.group_teachers where user_id = assigned_teacher and active
  ) then raise exception 'Choose an active teacher' using errcode = '22023'; end if;
  if target_group is null then
    insert into public.study_groups(name, teacher_id) values (btrim(group_name), assigned_teacher) returning id into result;
  else
    update public.study_groups set name = btrim(group_name), teacher_id = assigned_teacher,
      archived_at = case when archive_group then coalesce(archived_at, now()) end
    where id = target_group returning id into result;
    if result is null then raise exception 'Group not found'; end if;
  end if;
  insert into public.group_activity(actor_id, action, details) values (auth.uid(), 'Group saved',
    jsonb_build_object('group', btrim(group_name), 'group_id', result, 'teacher_id', assigned_teacher, 'archived', archive_group));
  return result;
end $$;

create function public.admin_move_student(target_student uuid, target_group uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare old_group uuid;
begin
  if not public.site_is_admin() then raise exception 'Admin access required' using errcode = '42501'; end if;
  perform 1 from auth.users where id = target_student and email is not null for update;
  if not found or exists(select 1 from public.group_teachers where user_id = target_student)
    or exists(select 1 from public.site_admins where user_id = target_student) then
    raise exception 'Choose a student account' using errcode = '22023';
  end if;
  select group_id into old_group from public.group_students where student_id = target_student;
  if old_group is not distinct from target_group then return; end if;
  if target_group is null then
    delete from public.group_students where student_id = target_student;
  else
    perform 1 from public.study_groups where id = target_group and archived_at is null for share;
    if not found then raise exception 'Choose an active group'; end if;
    insert into public.group_students(student_id, group_id) values (target_student, target_group)
      on conflict (student_id) do update set group_id = excluded.group_id;
  end if;
  insert into public.group_activity(actor_id, action, details) values (auth.uid(), 'Student moved',
    jsonb_build_object('student_id', target_student, 'from_group', old_group, 'to_group', target_group));
end $$;

create function public.admin_enable_teacher(teacher_email text)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare teacher_id uuid; can_grant boolean;
begin
  if not public.site_is_admin() then raise exception 'Admin access required' using errcode = '42501'; end if;
  select id, email_confirmed_at is not null or (invited_at is not null and coalesce(encrypted_password, '') = '')
    into teacher_id, can_grant
    from auth.users where lower(email) = lower(btrim(teacher_email)) limit 1 for update;
  if teacher_id is null then return null; end if;
  if not can_grant then raise exception 'Ask this account holder to confirm their email before granting teacher access'; end if;
  if exists (select 1 from public.group_students where student_id = teacher_id) then
    raise exception 'Remove this account from its student group before granting teacher access';
  end if;
  insert into public.group_teachers(user_id) values (teacher_id)
    on conflict (user_id) do update set active = true where not group_teachers.active;
  if found then
    insert into public.group_activity(actor_id, action, details) values (auth.uid(), 'Teacher access granted',
      jsonb_build_object('teacher_id', teacher_id, 'email', btrim(teacher_email)));
  end if;
  return teacher_id;
end $$;

create function public.admin_set_teacher_access(target_teacher uuid, enabled boolean)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not public.site_is_admin() then raise exception 'Admin access required' using errcode = '42501'; end if;
  if exists(select 1 from public.site_admins where user_id = target_teacher) then raise exception 'Admin access is managed separately'; end if;
  update public.group_teachers set active = enabled where user_id = target_teacher and active <> enabled;
  if found then insert into public.group_activity(actor_id, action, details)
    values (auth.uid(), case when enabled then 'Teacher enabled' else 'Teacher disabled' end,
      jsonb_build_object('teacher_id', target_teacher)); end if;
end $$;

create function public.admin_delete_student(target_user_id uuid)
returns boolean language plpgsql security definer set search_path = ''
as $$
begin
  if not public.site_is_admin() then raise exception 'Admin access required' using errcode = '42501'; end if;
  perform 1 from auth.users where id = target_user_id for update;
  if not found then return false; end if;
  if exists(select 1 from public.site_admins where user_id = target_user_id)
     or exists(select 1 from public.group_teachers where user_id = target_user_id)
  then raise exception 'Staff accounts cannot be deleted here' using errcode = '42501'; end if;
  delete from auth.users where id = target_user_id;
  insert into public.group_activity(actor_id, action, details)
    values (auth.uid(), 'Student deleted', jsonb_build_object('student_id', target_user_id));
  return true;
end $$;

revoke execute on function public.site_is_admin(), public.can_manage_group(uuid), public.is_group_student(uuid),
  public.teacher_groups(), public.teacher_group_roster(uuid),
  public.teacher_group_create_assignment(uuid,text,text,integer,timestamptz),
  public.teacher_group_archive_assignment(uuid), public.admin_group_overview(),
  public.admin_save_group(uuid,text,uuid,boolean), public.admin_move_student(uuid,uuid),
  public.admin_enable_teacher(text), public.admin_set_teacher_access(uuid,boolean), public.admin_delete_student(uuid)
from public, anon;

grant execute on function public.site_is_admin(), public.can_manage_group(uuid), public.is_group_student(uuid),
  public.teacher_groups(), public.teacher_group_roster(uuid),
  public.teacher_group_create_assignment(uuid,text,text,integer,timestamptz),
  public.teacher_group_archive_assignment(uuid), public.admin_group_overview(),
  public.admin_save_group(uuid,text,uuid,boolean), public.admin_move_student(uuid,uuid),
  public.admin_enable_teacher(text), public.admin_set_teacher_access(uuid,boolean), public.admin_delete_student(uuid)
to authenticated;
-- Apply these functions with the initial groups migration.
create function public.admin_teacher_invite_status(teacher_email text)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.site_is_admin() then raise exception 'Admin access required' using errcode = '42501'; end if;
  return (select jsonb_build_object('invited', u.invited_at is not null,
      'confirmed', u.email_confirmed_at is not null, 'teacher', t.user_id is not null,
      'active', coalesce(t.active, false))
    from auth.users u left join public.group_teachers t on t.user_id = u.id
    where lower(u.email) = lower(btrim(teacher_email)) limit 1);
end $$;

create function public.admin_log_teacher_invite(teacher_email text, resent boolean)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not public.site_is_admin() then raise exception 'Admin access required' using errcode = '42501'; end if;
  insert into public.group_activity(actor_id, action, details)
    values (auth.uid(), case when resent then 'Invitation resent' else 'Teacher invited' end,
      jsonb_build_object('email', lower(btrim(teacher_email))));
end $$;

create function public.admin_bulk_enroll(target_group uuid, memberships jsonb)
returns integer language plpgsql security definer set search_path = ''
as $$
declare item record; previous_group uuid; changed integer := 0;
begin
  if not public.site_is_admin() then raise exception 'Admin access required' using errcode = '42501'; end if;
  if jsonb_typeof(memberships) is distinct from 'array' then raise exception 'Preview students first'; end if;
  if jsonb_array_length(memberships) not between 1 and 200 then raise exception 'Select 1 to 200 students'; end if;

  -- Match the single-student workflow's lock order.
  perform u.id from auth.users u
    join jsonb_to_recordset(memberships) as m(student_id uuid) on m.student_id = u.id
    order by u.id for update of u;
  perform 1 from public.study_groups where id = target_group and archived_at is null for share;
  if not found then raise exception 'Choose an active group'; end if;

  for item in select * from jsonb_to_recordset(memberships)
    as m(student_id uuid, expected_group uuid) order by student_id
  loop
    select group_id into previous_group from public.group_students where student_id = item.student_id;
    if previous_group is distinct from item.expected_group then
      raise exception 'Group membership changed. Refresh and preview again.';
    end if;
    perform public.admin_move_student(item.student_id, target_group);
    if previous_group is distinct from target_group then changed := changed + 1; end if;
  end loop;
  return changed;
end $$;

create function public.admin_assignment_overview()
returns table(id uuid, title text, skill text, target integer, due_at timestamptz, archived boolean, group_id uuid)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.site_is_admin() then raise exception 'Admin access required' using errcode = '42501'; end if;
  return query select a.id,a.title,a.skill,a.target,a.due_at,a.archived,a.group_id
    from public.class_assignments a order by a.archived, a.due_at;
end $$;

create function public.admin_assign_existing_assignment(assignment_id uuid, target_group uuid)
returns boolean language plpgsql security definer set search_path = ''
as $$
declare assignment_title text;
begin
  if not public.site_is_admin() then raise exception 'Admin access required' using errcode = '42501'; end if;
  perform 1 from public.study_groups where id = target_group and archived_at is null for share;
  if not found then raise exception 'Choose an active group'; end if;
  update public.class_assignments a set group_id = target_group
    where a.id = assignment_id and a.group_id is null returning a.title into assignment_title;
  if not found then return false; end if;
  insert into public.group_activity(actor_id, action, details) values (auth.uid(), 'Assignment placed',
    jsonb_build_object('assignment', assignment_title, 'to_group', target_group));
  return true;
end $$;

revoke execute on function public.admin_teacher_invite_status(text), public.admin_log_teacher_invite(text,boolean),
  public.admin_bulk_enroll(uuid,jsonb), public.admin_assignment_overview(),
  public.admin_assign_existing_assignment(uuid,uuid) from public, anon;
grant execute on function public.admin_teacher_invite_status(text), public.admin_log_teacher_invite(text,boolean),
  public.admin_bulk_enroll(uuid,jsonb), public.admin_assignment_overview(),
  public.admin_assign_existing_assignment(uuid,uuid) to authenticated;
commit;
