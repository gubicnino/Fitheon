-- The keep-awake workflow (.github/workflows/keep-awake.yml) calls this with only the
-- publishable key, so that a free project sees database activity and is not paused.
-- It reads no table: `anon` still has no access to any of them.

create function public.ping() returns timestamptz
  language sql stable security invoker set search_path = ''
  as $$ select pg_catalog.now() $$;

-- New functions are executable by everyone by default; only the workflow's role needs this one.
revoke all on function public.ping() from public, anon, authenticated, service_role;
grant execute on function public.ping() to anon;
