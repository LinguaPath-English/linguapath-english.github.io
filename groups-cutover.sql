-- Run after groups.sql and review the counts before inviting additional teachers.
-- Set adopt_assignments to true only if the existing assignments belong to this class.
begin;
-- Use the same confirmed owner Auth user ID as groups.sql.
set local app.linguapath_owner_id = 'REPLACE_WITH_OWNER_UUID';
do $$
declare
  owner_id uuid;
  first_group uuid;
  group_name constant text := 'Original class';
  adopt_assignments constant boolean := false;
begin
  select user_id into owner_id from public.site_admins
    where user_id = current_setting('app.linguapath_owner_id')::uuid;
  if owner_id is null then raise exception 'Owner account not found'; end if;
  if exists(select 1 from public.study_groups) then raise exception 'Initial migration requires an empty group list'; end if;
  insert into public.study_groups(name, teacher_id) values(group_name, owner_id) returning id into first_group;
  insert into public.group_students(student_id, group_id)
    select u.id, first_group from auth.users u
    where u.email is not null
      and not exists(select 1 from public.teacher_admins t where t.user_id = u.id)
      and not exists(select 1 from public.group_teachers t where t.user_id = u.id)
      and not exists(select 1 from public.site_admins a where a.user_id = u.id);
  if adopt_assignments then
    update public.class_assignments set group_id = first_group where group_id is null;
  end if;
end $$;
commit;

select g.name, (select count(*) from public.group_students s where s.group_id = g.id) as students,
  (select count(*) from public.group_students s join public.student_progress p on p.user_id = s.student_id
    where s.group_id = g.id) as students_with_progress,
  (select count(*) from public.class_assignments a where a.group_id = g.id) as assignments
from public.study_groups g;
select id, title, due_at, archived from public.class_assignments where group_id is null;
