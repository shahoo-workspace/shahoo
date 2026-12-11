-- #14: audit_logs is append-only. The runtime role keeps INSERT/SELECT, but no
-- role (runtime or migrator) can rewrite or erase history through normal DML.
-- A deliberate retention purge must be a reviewed migration that drops this
-- trigger inside the same transaction.
create or replace function shahoo_audit_logs_append_only() returns trigger
language plpgsql as $$
begin
  raise exception 'audit_logs is append-only (% denied)', tg_op
    using errcode = '42501';
end;
$$;

drop trigger if exists audit_logs_append_only on audit_logs;
create trigger audit_logs_append_only
  before update or delete on audit_logs
  for each row execute function shahoo_audit_logs_append_only();

drop trigger if exists audit_logs_no_truncate on audit_logs;
create trigger audit_logs_no_truncate
  before truncate on audit_logs
  for each statement execute function shahoo_audit_logs_append_only();

-- Defence in depth on self-hosted PostgreSQL: strip UPDATE/DELETE/TRUNCATE
-- from every non-owner role that currently has them (the runtime role).
do $$
declare r record;
begin
  for r in
    select distinct grantee from information_schema.role_table_grants
    where table_schema = 'public' and table_name = 'audit_logs'
      and privilege_type in ('UPDATE', 'DELETE', 'TRUNCATE')
      and grantee <> (select tableowner from pg_tables where schemaname = 'public' and tablename = 'audit_logs')
      and grantee <> 'PUBLIC'
  loop
    execute format('revoke update, delete, truncate on table public.audit_logs from %I', r.grantee);
  end loop;
end $$;
