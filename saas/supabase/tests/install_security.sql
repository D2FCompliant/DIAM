-- Run after applying all migrations to a fresh DIAM database.
-- This check reads only PostgreSQL catalogs, the schema marker and bucket metadata.
begin read only;

do $$
declare
  item record;
  client_role name;
begin
  if not exists (
    select from public.diam_schema_versions
    where id = 'current' and version = '202612140001_normative_rls'
  ) then
    raise exception 'DIAM schema marker is missing or unexpected';
  end if;

  for item in
    select oid, relname, relrowsecurity
    from pg_class
    where relnamespace = 'public'::regnamespace
      and relkind in ('r', 'p') and starts_with(relname, 'diam_')
  loop
    if not item.relrowsecurity then
      raise exception 'RLS is disabled on public.%', item.relname;
    end if;

    foreach client_role in array array['anon', 'authenticated']::name[] loop
      if has_table_privilege(client_role, item.oid, 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER')
        or has_any_column_privilege(client_role, item.oid, 'SELECT, INSERT, UPDATE, REFERENCES') then
        raise exception 'Direct grants for % on public.%', client_role, item.relname;
      end if;
    end loop;

    if not (
      has_table_privilege('service_role', item.oid, 'SELECT')
      and has_table_privilege('service_role', item.oid, 'INSERT')
      and has_table_privilege('service_role', item.oid, 'UPDATE')
    ) then
      raise exception 'Worker access is incomplete on public.%', item.relname;
    end if;
  end loop;

  if (select count(*) from storage.buckets
      where id in ('diam-evidence', 'diam-documents') and public is false) <> 2 then
    raise exception 'The DIAM buckets must both exist and be private';
  end if;
end;
$$;

rollback;
