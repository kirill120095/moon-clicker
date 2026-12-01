create table if not exists public.admin_recovery_requests (
 id uuid primary key default gen_random_uuid(),
 actor_id uuid not null,
 target_id uuid not null,
 login_label text not null,
 token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
 created_at timestamptz not null default now(),
 expires_at timestamptz not null default now()+interval '30 minutes',
 claimed_at timestamptz,
 result text not null default 'issued' check(result in ('issued','revoked','processing','completed','failed'))
);
alter table public.admin_recovery_requests enable row level security;
revoke all on public.admin_recovery_requests from public, anon, authenticated;
grant select,insert,update on public.admin_recovery_requests to service_role;
create index if not exists admin_recovery_actor_idx on public.admin_recovery_requests(actor_id,created_at desc);
create or replace function public.issue_admin_recovery(p_actor uuid,p_login text,p_hash text)
returns uuid language plpgsql security definer set search_path='' as $$
declare target uuid; request uuid;
begin
 if not exists(select 1 from private.game_admins where user_id=p_actor) then raise exception 'not authorized'; end if;
 if p_hash !~ '^[0-9a-f]{64}$' then raise exception 'invalid token'; end if;
 select u.id into target from auth.users u where lower(u.email)=p_login and u.deleted_at is null and (u.banned_until is null or u.banned_until<=now()) and not exists(select 1 from private.game_admins a where a.user_id=u.id) for update;
 if target is null then return null; end if;
 if exists(select 1 from public.admin_recovery_requests where target_id=target and result='processing' and claimed_at>now()-interval '5 minutes') then return null; end if;
 update public.admin_recovery_requests set result='revoked' where target_id=target and result='issued';
 if exists(select 1 from public.admin_recovery_requests where target_id=target and result='processing' and claimed_at>now()-interval '5 minutes') then return null; end if;
 insert into public.admin_recovery_requests(actor_id,target_id,login_label,token_hash) values(p_actor,target,p_login,p_hash) returning id into request;
 return request;
end; $$;
revoke all on function public.issue_admin_recovery(uuid,text,text) from public,anon,authenticated;
grant execute on function public.issue_admin_recovery(uuid,text,text) to service_role;
create or replace function public.claim_admin_recovery(p_hash text)
returns table(request_id uuid,user_id uuid,login_email text) language plpgsql security definer set search_path='' as $$
begin
 return query update public.admin_recovery_requests r set result='processing',claimed_at=now()
 where r.token_hash=p_hash and r.result='issued' and r.expires_at>now()
 and exists(select 1 from auth.users u where u.id=r.target_id and lower(u.email)=r.login_label and u.deleted_at is null and (u.banned_until is null or u.banned_until<=now()))
 and not exists(select 1 from private.game_admins a where a.user_id=r.target_id)
 and exists(select 1 from private.game_admins a where a.user_id=r.actor_id)
 returning r.id,r.target_id,r.login_label;
end; $$;
revoke all on function public.claim_admin_recovery(text) from public,anon,authenticated;
grant execute on function public.claim_admin_recovery(text) to service_role;