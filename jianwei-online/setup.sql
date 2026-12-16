-- Run as project owner in a dedicated Supabase project. Re-runnable.
create table if not exists public.jw_jobs (
 id uuid primary key, owner_id uuid not null references auth.users(id) on delete cascade,
 title text not null, input jsonb not null, result jsonb, note jsonb,
 status text not null default 'queued' check(status in ('queued','running','failed','done','cancelled')),
 created bigint not null, finished bigint, stage text, step integer, detail text, error text,
 paper_count integer not null, flags integer
);
create unique index if not exists jw_active on public.jw_jobs(owner_id) where status in ('running','queued');
create index if not exists jw_list on public.jw_jobs(owner_id,created desc);
create table if not exists public.jw_daily (
 owner_id uuid references auth.users(id) on delete cascade, day date, used integer not null, primary key(owner_id,day)
);
alter table public.jw_jobs enable row level security;
alter table public.jw_daily enable row level security;
revoke all on public.jw_jobs,public.jw_daily from public,anon,authenticated;
grant select,insert,update,delete on public.jw_jobs,public.jw_daily to service_role;

create or replace function public.jw_create(p_id uuid,p_user uuid,p_data jsonb,p_limit integer)
returns void language plpgsql security invoker set search_path = '' as $$
declare n integer;
begin
 insert into public.jw_daily as d values(p_user,(now() at time zone 'UTC')::date,1)
 on conflict(owner_id,day) do update set used=d.used+1 returning used into n;
 if n > p_limit then raise exception 'quota'; end if;
 insert into public.jw_jobs(id,owner_id,title,input,created,paper_count)
 values(p_id,p_user,p_data->>'title',p_data,(extract(epoch from clock_timestamp())*1000)::bigint,jsonb_array_length(p_data->'papers'));
end $$;
revoke all on function public.jw_create(uuid,uuid,jsonb,integer) from public,anon,authenticated;
grant execute on function public.jw_create(uuid,uuid,jsonb,integer) to service_role;
notify pgrst,'reload schema';