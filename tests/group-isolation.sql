-- Execute only in a disposable database. Uses the existing owner identity.
begin;
insert into auth.users(id,email,email_confirmed_at) values
 ('10000000-0000-0000-0000-000000000001','teacher-a@example.test',now()),
 ('10000000-0000-0000-0000-000000000002','teacher-b@example.test',now()),
 ('20000000-0000-0000-0000-000000000001','student-a@example.test',now()),
 ('20000000-0000-0000-0000-000000000002','student-b@example.test',now());
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
select public.admin_enable_teacher('teacher-a@example.test');
select public.admin_enable_teacher('teacher-b@example.test');
select set_config('test.group_a',public.admin_save_group(null,'Group A','10000000-0000-0000-0000-000000000001',false)::text,true);
select set_config('test.group_b',public.admin_save_group(null,'Group B','10000000-0000-0000-0000-000000000002',false)::text,true);
select public.admin_move_student('20000000-0000-0000-0000-000000000001',current_setting('test.group_a')::uuid);
select public.admin_move_student('20000000-0000-0000-0000-000000000002',current_setting('test.group_b')::uuid);
select set_config('test.assignment_b',public.teacher_group_create_assignment(current_setting('test.group_b')::uuid,'B practice','Writing',10,now()+interval '1 day')::text,true);

select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',true);
select public.teacher_group_create_assignment(current_setting('test.group_a')::uuid,'A practice','Reading',10,now()+interval '1 day');
do $$ begin
  assert (select count(*) from public.teacher_groups()) = 1;
  assert (select count(*) from public.teacher_group_roster(current_setting('test.group_a')::uuid)) = 1;
  assert (select array_agg(title) from public.class_assignments) = array['A practice'];
  assert not public.teacher_group_archive_assignment(current_setting('test.assignment_b')::uuid);
  begin
    perform public.teacher_group_roster(current_setting('test.group_b')::uuid);
    raise exception 'Teacher A could read group B';
  exception when insufficient_privilege then null; end;
  begin
    perform public.teacher_group_create_assignment(current_setting('test.group_b')::uuid,'Wrong group','Any',1,now()+interval '1 day');
    raise exception 'Teacher A assigned work to group B';
  exception when insufficient_privilege then null; end;
  begin
    perform public.teacher_progress();
    raise exception 'Legacy roster access is still allowed';
  exception when insufficient_privilege then null; end;
  begin
    perform public.admin_enable_teacher('student-a@example.test');
    raise exception 'Teacher could grant teacher access';
  exception when insufficient_privilege then null; end;
  begin
    perform public.admin_delete_student('20000000-0000-0000-0000-000000000001');
    raise exception 'Teacher could delete student';
  exception when insufficient_privilege then null; end;
end $$;

select set_config('request.jwt.claim.sub','20000000-0000-0000-0000-000000000001',true);
insert into public.student_progress(user_id,state) values ('20000000-0000-0000-0000-000000000001','{"exercisesCompleted":7}');
do $$ begin
  assert (select array_agg(title) from public.class_assignments) = array['A practice'];
  begin
    perform public.admin_group_overview();
    raise exception 'Student could access admin overview';
  exception when insufficient_privilege then null; end;
end $$;

select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
select public.admin_move_student('20000000-0000-0000-0000-000000000001',current_setting('test.group_b')::uuid);
do $$ begin
  assert (select count(*) from public.teacher_group_roster(current_setting('test.group_a')::uuid)) = 0;
  assert (select state->>'exercisesCompleted' from public.teacher_group_roster(current_setting('test.group_b')::uuid)
    where user_id = '20000000-0000-0000-0000-000000000001') = '7';
end $$;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',true);
do $$ begin
  assert (select count(*) from public.teacher_group_roster(current_setting('test.group_b')::uuid)) = 2;
  assert (select array_agg(title) from public.class_assignments) = array['B practice'];
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
reset role;
insert into public.class_assignments(title,skill,target,due_at)
values ('Legacy exercise','Any',5,now()+interval '1 day');
set local role authenticated;
do $$ declare
  legacy_id uuid;
  group_a uuid := current_setting('test.group_a')::uuid;
  group_b uuid := current_setting('test.group_b')::uuid;
begin
  select id into legacy_id from public.admin_assignment_overview() where group_id is null;
  assert public.admin_assign_existing_assignment(legacy_id, group_a);
  assert not public.admin_assign_existing_assignment(legacy_id, group_b);
  assert public.admin_bulk_enroll(group_a, jsonb_build_array(jsonb_build_object(
    'student_id','20000000-0000-0000-0000-000000000001','expected_group',group_b))) = 1;
  begin
    perform public.admin_bulk_enroll(group_b, jsonb_build_array(jsonb_build_object(
      'student_id','20000000-0000-0000-0000-000000000001','expected_group',null)));
    raise exception 'A stale enrollment preview was accepted';
  exception when raise_exception then
    if sqlerrm <> 'Group membership changed. Refresh and preview again.' then raise; end if;
  end;
  assert (select state->>'exercisesCompleted' from public.teacher_group_roster(group_a)
    where user_id = '20000000-0000-0000-0000-000000000001') = '7';
end $$;
select public.admin_set_teacher_access('10000000-0000-0000-0000-000000000002',false);
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',true);
do $$ begin
  assert (select count(*) from public.class_assignments) = 0;
  begin
    perform public.teacher_groups();
    raise exception 'Disabled teacher still has access';
  exception when insufficient_privilege then null; end;
end $$;
rollback;
