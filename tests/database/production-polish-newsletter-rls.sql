-- Run after migrations 0001-0011 against the disposable local Postgres fixture.
begin;

do $$
declare
  v_role text;
begin
  if not (select relrowsecurity from pg_class where oid = 'public.newsletter_subscribers'::regclass) then
    raise exception 'Newsletter subscriber RLS is not enabled';
  end if;

  foreach v_role in array array['anon', 'authenticated'] loop
    if not has_table_privilege(v_role, 'public.newsletter_subscribers', 'INSERT')
      or has_table_privilege(v_role, 'public.newsletter_subscribers', 'SELECT')
      or has_table_privilege(v_role, 'public.newsletter_subscribers', 'UPDATE')
      or has_table_privilege(v_role, 'public.newsletter_subscribers', 'DELETE') then
      raise exception 'Role % does not have insert-only newsletter table privileges', v_role;
    end if;
  end loop;
end;
$$;

set local role anon;
insert into public.newsletter_subscribers (email, source_path)
values ('anon-rls-fixture@example.invalid', '/newsletter-test');
reset role;

set local role authenticated;
insert into public.newsletter_subscribers (email, source_path)
values ('authenticated-rls-fixture@example.invalid', '/newsletter-test');
reset role;

rollback;

