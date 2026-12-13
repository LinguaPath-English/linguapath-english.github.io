-- Apply after groups.sql. This migration grants reset access without resetting any accounts.
begin;

create or replace function public.guard_student_progress_reset()
returns trigger language plpgsql set search_path = ''
as $$
declare old_state jsonb := '{}'::jsonb;
begin
  if tg_op = 'UPDATE' then old_state := old.state; end if;
  if coalesce(new.state->>'_resetId', '') <> coalesce(old_state->>'_resetId', '')
     or coalesce((new.state->>'exercisesCompleted')::numeric, 0)
        < coalesce((old_state->>'exercisesCompleted')::numeric, 0)
  then
    raise exception 'Only staff can reset student progress' using errcode = '42501';
  end if;
  return new;
end $$;

drop trigger if exists guard_student_progress_reset on public.student_progress;
create trigger guard_student_progress_reset before insert or update on public.student_progress
for each row when (current_user in ('authenticated', 'anon'))
execute function public.guard_student_progress_reset();

create or replace function public.reset_student_progress(target_user_id uuid)
returns boolean language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  owner_access boolean := public.site_is_admin();
  student_email text;
begin
  if actor is null or (not owner_access and not exists (
    select 1 from public.group_teachers where user_id = actor and active
  )) then raise exception 'Staff access required' using errcode = '42501'; end if;

  select email into student_email from auth.users where id = target_user_id for update;
  if student_email is null or exists (select 1 from public.site_admins where user_id = target_user_id)
    or exists (select 1 from public.group_teachers where user_id = target_user_id)
  then raise exception 'Choose a student account' using errcode = '42501'; end if;

  if not owner_access then
    perform 1 from public.group_students s
    join public.study_groups g on g.id = s.group_id
    join public.group_teachers t on t.user_id = g.teacher_id
    where s.student_id = target_user_id and t.user_id = actor and t.active and g.archived_at is null
    for share of s, g, t;
    if not found then raise exception 'Student is outside your active group' using errcode = '42501'; end if;
  end if;

  insert into public.student_progress as p (user_id, state, updated_at)
  values (target_user_id, jsonb_build_object('_resetId', gen_random_uuid(),
    'profile', jsonb_build_object('name', split_part(student_email, '@', 1))), clock_timestamp())
  on conflict (user_id) do update
    set state = jsonb_strip_nulls(jsonb_build_object(
        '_resetId', excluded.state->'_resetId',
        'profile', coalesce(p.state->'profile', excluded.state->'profile'),
        'onboardingSeen', p.state->'onboardingSeen',
        'quoteDate', p.state->'quoteDate', 'quoteUsed', p.state->'quoteUsed', 'dailyQuote', p.state->'dailyQuote')),
      updated_at = greatest(excluded.updated_at, p.updated_at + interval '1 millisecond');

  insert into public.group_activity(actor_id, action, details)
  values (actor, 'Student progress reset', jsonb_build_object('student_id', target_user_id));
  return true;
end $$;

revoke all on function public.reset_student_progress(uuid) from public, anon, authenticated;
grant execute on function public.reset_student_progress(uuid) to authenticated;
commit;
