begin;

alter table public.study_groups add column join_code uuid unique;

-- Close shared links when a group is archived or reassigned.
create function public.clear_group_join_code()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if new.archived_at is not null or new.teacher_id is distinct from old.teacher_id then
    new.join_code := null;
  end if;
  return new;
end $$;

create trigger clear_group_join_code
before update of archived_at, teacher_id on public.study_groups
for each row execute function public.clear_group_join_code();

create function public.teacher_create_group(group_name text)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare teacher uuid := auth.uid(); result uuid;
begin
  perform 1 from public.group_teachers where user_id = teacher and active for update;
  if not found then raise exception 'Teacher access required' using errcode = '42501'; end if;
  if exists(select 1 from public.study_groups where teacher_id = teacher and archived_at is null) then
    raise exception 'You already have an active group.';
  end if;
  if coalesce(char_length(btrim(group_name)), 0) not between 1 and 80 then
    raise exception 'Enter a group name between 1 and 80 characters.';
  end if;

  insert into public.study_groups(name, teacher_id) values (btrim(group_name), teacher) returning id into result;
  insert into public.group_activity(actor_id, action, details) values (teacher, 'Group created',
    jsonb_build_object('group', btrim(group_name), 'group_id', result));
  return result;
end $$;

create function public.teacher_group_join_link(target_group uuid, link_action text)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare result uuid;
begin
  if link_action is null or link_action not in ('get', 'disable') then
    raise exception 'Choose a link action.';
  end if;
  update public.study_groups g
    set join_code = case link_action
      when 'disable' then null
      else coalesce(g.join_code, gen_random_uuid())
    end
    where g.id = target_group and g.archived_at is null and g.teacher_id = auth.uid()
      and exists (select 1 from public.group_teachers t where t.user_id = g.teacher_id and t.active)
    returning join_code into result;
  if not found then raise exception 'Only the assigned teacher can manage this link.' using errcode = '42501'; end if;
  return result;
end $$;

create function public.teacher_close_group(target_group uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare teacher uuid := auth.uid(); closed_name text;
begin
  perform 1 from public.group_teachers where user_id = teacher and active for update;
  if not found then raise exception 'Teacher access required' using errcode = '42501'; end if;

  update public.study_groups set archived_at = now()
    where id = target_group and teacher_id = teacher and archived_at is null
    returning name into closed_name;
  if not found then raise exception 'Only the assigned teacher can delete this active group.' using errcode = '42501'; end if;
  delete from public.group_students where group_id = target_group;

  insert into public.group_activity(actor_id, action, details) values (teacher, 'Group deleted',
    jsonb_build_object('group', closed_name, 'group_id', target_group));
end $$;

create function public.student_join_group(invite_code uuid, join_group boolean)
returns text language plpgsql security definer set search_path = ''
as $$
declare student uuid := auth.uid(); target public.study_groups; current_group uuid;
begin
  -- Serialize with admin transfers, account deletion, and teacher promotion.
  perform 1 from auth.users where id = student and email_confirmed_at is not null for update;
  if not found then raise exception 'Confirm your email and sign in to join.' using errcode = '42501'; end if;
  if exists(select 1 from public.group_teachers where user_id = student) or public.site_is_admin() then
    raise exception 'Sign in with a student account to join.';
  end if;

  select g.* into target from public.study_groups g
    join public.group_teachers t on t.user_id = g.teacher_id and t.active
    where g.join_code = invite_code and g.archived_at is null
    for share of g;
  if not found then raise exception 'This join link is no longer valid. Ask your teacher for a new one.'; end if;

  select group_id into current_group from public.group_students where student_id = student;
  if current_group is not null and current_group <> target.id then
    raise exception 'You already belong to another group. Ask your teacher to arrange a transfer.';
  end if;

  if join_group and current_group is null then
    insert into public.group_students(student_id, group_id) values (student, target.id);
    insert into public.group_activity(actor_id, action, details) values (student, 'Student joined by link',
      jsonb_build_object('student_id', student, 'group', target.name, 'group_id', target.id));
  end if;
  return target.name;
end $$;

create function public.teacher_group_controls()
returns jsonb language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'enabled', exists(select 1 from public.group_teachers where user_id = auth.uid() and active),
    'groups', coalesce((select jsonb_object_agg(g.id, g.join_code is not null)
      from public.study_groups g join public.group_teachers t on t.user_id = g.teacher_id
      where t.user_id = auth.uid() and t.active and g.archived_at is null), '{}'::jsonb)
  );
$$;

revoke execute on function public.clear_group_join_code() from public, anon, authenticated;
revoke execute on function public.teacher_create_group(text), public.teacher_group_join_link(uuid,text),
  public.teacher_close_group(uuid), public.student_join_group(uuid,boolean), public.teacher_group_controls() from public, anon;
grant execute on function public.teacher_create_group(text), public.teacher_group_join_link(uuid,text),
  public.teacher_close_group(uuid), public.student_join_group(uuid,boolean), public.teacher_group_controls() to authenticated;

commit;
