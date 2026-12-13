-- Run in a disposable database after the groups and staff progress reset migrations.
begin;
insert into auth.users(id,email,email_confirmed_at) values
 ('10000000-0000-0000-0000-000000000001','teacher-a@example.test',now()),
 ('10000000-0000-0000-0000-000000000002','teacher-b@example.test',now()),
 ('20000000-0000-0000-0000-000000000001','student-a@example.test',now()),
 ('20000000-0000-0000-0000-000000000002','student-b@example.test',now());
insert into public.student_progress(user_id,state) values
 ('20000000-0000-0000-0000-000000000001',
 '{"exercisesCompleted":5,"streak":2,"profile":{"name":"Student A"},"writingPortfolio":{"entry":{}}}');
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
select public.admin_enable_teacher('teacher-a@example.test');
select public.admin_enable_teacher('teacher-b@example.test');
select set_config('test.group',public.admin_save_group(null,'Group A','10000000-0000-0000-0000-000000000001',false)::text,true);
select public.admin_move_student('20000000-0000-0000-0000-000000000001',current_setting('test.group')::uuid);

select set_config('request.jwt.claim.sub','20000000-0000-0000-0000-000000000001',true);
do $$ begin
  begin
    perform public.reset_student_progress(auth.uid());
    raise exception 'Student reset was allowed';
  exception when insufficient_privilege then null; end;
  begin
    update public.student_progress set state = '{}'::jsonb;
    raise exception 'Student could replace progress with an empty record';
  exception when insufficient_privilege then null; end;
  begin
    update public.student_progress set state = state || '{"_resetId":"manual"}';
    raise exception 'Student could change the reset marker';
  exception when insufficient_privilege then null; end;
  update public.student_progress set state = state || '{"exercisesCompleted":6}';
  assert found;
end $$;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',true);
do $$ begin
  begin
    perform public.reset_student_progress('20000000-0000-0000-0000-000000000001');
    raise exception 'Teacher could reset another group';
  exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',true);
select public.reset_student_progress('20000000-0000-0000-0000-000000000001');
select set_config('request.jwt.claim.sub','20000000-0000-0000-0000-000000000001',true);
do $$
declare result jsonb;
begin
  select state into result from public.student_progress where user_id=auth.uid();
  assert (result->>'_resetId')::uuid is not null;
  assert result->'profile'->>'name' = 'Student A';
  assert not (result ?| array['exercisesCompleted','streak','writingPortfolio']);
  assert public.is_group_student(current_setting('test.group')::uuid);
  update public.student_progress set state = state || '{"exercisesCompleted":1}';
  assert found;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
select public.admin_set_teacher_access('10000000-0000-0000-0000-000000000001',false);
select public.reset_student_progress('20000000-0000-0000-0000-000000000002');
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',true);
do $$ begin
  begin
    perform public.reset_student_progress('20000000-0000-0000-0000-000000000001');
    raise exception 'Disabled teacher could reset a student';
  exception when insufficient_privilege then null; end;
end $$;
rollback;
