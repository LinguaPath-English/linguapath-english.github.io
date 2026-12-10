-- Run in a disposable database after teacher-group-links.sql.
begin;
insert into auth.users(id,email,email_confirmed_at) values
 ('10000000-0000-0000-0000-000000000001','teacher-a@example.test',now()),
 ('10000000-0000-0000-0000-000000000002','teacher-b@example.test',now()),
 ('20000000-0000-0000-0000-000000000001','student-a@example.test',now());
insert into public.group_teachers(user_id) values
 ('10000000-0000-0000-0000-000000000001'), ('10000000-0000-0000-0000-000000000002');
insert into public.student_progress(user_id,state)
 values ('20000000-0000-0000-0000-000000000001','{"exercisesCompleted":7}');
set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001', true);
select set_config('test.group_a',public.teacher_create_group('Class A')::text,true);
select set_config('test.old_code',public.teacher_group_join_link(current_setting('test.group_a')::uuid,'get')::text,true);
do $$ begin
  assert public.teacher_group_join_link(current_setting('test.group_a')::uuid,'get') = current_setting('test.old_code')::uuid;
  begin
    perform public.teacher_create_group('Second class');
    raise exception 'Second group was allowed';
  exception when raise_exception then
    if sqlerrm <> 'You already have an active group.' then raise; end if;
  end;
end $$;
select public.teacher_group_join_link(current_setting('test.group_a')::uuid,'disable');
select set_config('test.code',public.teacher_group_join_link(current_setting('test.group_a')::uuid,'get')::text,true);
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002', true);
do $$ begin
  begin
    perform public.teacher_close_group(current_setting('test.group_a')::uuid);
    raise exception 'Teacher B could close group A';
  exception when insufficient_privilege then null; end;
  begin
    perform public.teacher_group_join_link(current_setting('test.group_a')::uuid,'get');
    raise exception 'Teacher B could get group A link';
  exception when insufficient_privilege then null; end;
end $$;
select set_config('test.group_b',public.teacher_create_group('Class B')::text,true);
select set_config('test.code_b',public.teacher_group_join_link(current_setting('test.group_b')::uuid,'get')::text,true);
select set_config('request.jwt.claim.sub','20000000-0000-0000-0000-000000000001', true);
do $$ begin
  begin
    perform public.student_join_group(current_setting('test.old_code')::uuid,true);
    raise exception 'Disabled link was accepted';
  exception when raise_exception then
    if sqlerrm not like 'This join link is no longer valid.%' then raise; end if;
  end;
  assert public.student_join_group(current_setting('test.code')::uuid,false) = 'Class A';
  assert not public.is_group_student(current_setting('test.group_a')::uuid);
  assert public.student_join_group(current_setting('test.code')::uuid,true) = 'Class A';
  assert public.student_join_group(current_setting('test.code')::uuid,true) = 'Class A';
  begin
    perform public.student_join_group(current_setting('test.code_b')::uuid,true);
    raise exception 'Join link moved a student from another group';
  exception when raise_exception then
    if sqlerrm not like 'You already belong to another group.%' then raise; end if;
  end;
end $$;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001', true);
do $$ begin
  assert (select count(*) from public.teacher_group_roster(current_setting('test.group_a')::uuid)) = 1;
  perform public.teacher_close_group(current_setting('test.group_a')::uuid);
  assert public.teacher_create_group('Replacement') is not null;
end $$;
select set_config('request.jwt.claim.sub','20000000-0000-0000-0000-000000000001', true);
do $$ begin
  assert (select state->>'exercisesCompleted' from public.student_progress where user_id=auth.uid()) = '7';
  assert public.student_join_group(current_setting('test.code_b')::uuid,true) = 'Class B';
  begin
    perform public.student_join_group(current_setting('test.code')::uuid,true);
    raise exception 'Deleted group still accepts joins';
  exception when raise_exception then
    if sqlerrm not like 'This join link is no longer valid.%' then raise; end if;
  end;
end $$;
rollback;
