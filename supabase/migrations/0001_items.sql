-- 연간 계획표 저장소. 여러 번 실행해도 안전하다.
-- 목표·기록·쉬는 날을 한 테이블에 항목 단위로 저장한다.

create table if not exists public.items (
  user_id    uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  kind       text        not null check (kind in ('goal', 'entry', 'rest')),
  id         text        not null check (char_length(id) between 1 and 120),
  body       jsonb       not null check (octet_length(body::text) < 50000),
  deleted    boolean     not null default false,
  rev        bigint      not null default 0,
  updated_at timestamptz not null default now(),
  primary key (user_id, kind, id)
);
create index if not exists items_user_rev on public.items (user_id, rev);

-- 저장할 때마다 서버가 순번을 매긴다. 기기는 마지막으로 받은 순번 뒤만 가져간다.
create sequence if not exists public.items_rev;
revoke all on sequence public.items_rev from public, anon, authenticated;

create or replace function public.items_touch() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.rev := nextval('public.items_rev');
  new.updated_at := now();
  return new;
end $$;
revoke all on function public.items_touch() from public, anon, authenticated;

drop trigger if exists items_touch on public.items;
create trigger items_touch before insert or update on public.items
  for each row execute function public.items_touch();

-- 로그인한 본인의 항목만 읽고 쓸 수 있다. 로그인하지 않으면 아무것도 못 한다.
alter table public.items enable row level security;
revoke all on public.items from public, anon, authenticated;
grant select, insert, update on public.items to authenticated;
grant select, insert, update, delete on public.items to service_role;

drop policy if exists items_select on public.items;
drop policy if exists items_insert on public.items;
drop policy if exists items_update on public.items;
create policy items_select on public.items for select to authenticated using ((select auth.uid()) = user_id);
create policy items_insert on public.items for insert to authenticated with check ((select auth.uid()) = user_id);
create policy items_update on public.items for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
