-- Recovery contacts are private to the server. Never exposed to client roles.
create table if not exists public.player_recovery_emails (
 user_id uuid primary key references auth.users(id) on delete cascade,
 login_email text not null,
 verified_email text,
 verified_at timestamptz,
 pending_email text,
 pending_hash text,
 pending_until timestamptz
);
alter table public.player_recovery_emails enable row level security;
revoke all on public.player_recovery_emails from public, anon, authenticated;
grant select, insert, update, delete on public.player_recovery_emails to service_role;
create unique index if not exists player_recovery_login_idx on public.player_recovery_emails(login_email);
create table if not exists public.player_recovery_limits (
 key_hash text primary key,
 window_start timestamptz not null default now(),
 attempts integer not null check (attempts > 0)
);
alter table public.player_recovery_limits enable row level security;
revoke all on public.player_recovery_limits from public, anon, authenticated;
grant select, insert, update, delete on public.player_recovery_limits to service_role;
create or replace function public.take_player_recovery_limit(p_key text,p_max integer,p_seconds integer)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare n integer;
begin
 insert into public.player_recovery_limits(key_hash,window_start,attempts) values(p_key,now(),1)
 on conflict (key_hash) do update set
 window_start=case when player_recovery_limits.window_start<=now()-make_interval(secs=>p_seconds) then now() else player_recovery_limits.window_start end,
 attempts=case when player_recovery_limits.window_start<=now()-make_interval(secs=>p_seconds) then 1 else player_recovery_limits.attempts+1 end
 where player_recovery_limits.window_start<=now()-make_interval(secs=>p_seconds) or player_recovery_limits.attempts<p_max
 returning attempts into n;
 return n is not null;
end; $$;
revoke all on function public.take_player_recovery_limit(text,integer,integer) from public, anon, authenticated;
grant execute on function public.take_player_recovery_limit(text,integer,integer) to service_role;
