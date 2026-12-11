-- Run in a disposable database after groups.sql and auth-grants.sql.
begin;
insert into auth.users (id, email, encrypted_password, email_confirmed_at, invited_at)
values
  ('30000000-0000-0000-0000-000000000001', 'pending@example.test', 'fixture', null, null),
  ('30000000-0000-0000-0000-000000000002', 'invited@example.test', null, null, now()),
  ('30000000-0000-0000-0000-000000000003', 'verified@example.test', 'fixture', now(), null),
  ('30000000-0000-0000-0000-000000000004', 'invite-with-password@example.test', 'fixture', null, now());
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', true);
do $$
declare address text;
begin
  foreach address in array array['pending@example.test', 'invite-with-password@example.test'] loop
    begin
      perform public.admin_enable_teacher(address);
      raise exception 'The grant should have failed';
    exception when raise_exception then
      if sqlerrm <> 'Ask this account holder to confirm their email before granting teacher access' then raise; end if;
    end;
  end loop;
  assert public.admin_enable_teacher('invited@example.test') = '30000000-0000-0000-0000-000000000002'::uuid;
  assert public.admin_enable_teacher('verified@example.test') = '30000000-0000-0000-0000-000000000003'::uuid;
end $$;
rollback;
