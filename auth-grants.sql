-- Apply on an existing group-enabled project. Existing teachers are preserved.
begin;

create or replace function public.admin_enable_teacher(teacher_email text)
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

commit;
