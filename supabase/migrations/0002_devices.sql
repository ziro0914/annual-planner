-- 아이폰 위젯 연결. 연결 코드를 가진 기기는 아래 두 함수만 쓸 수 있다.
-- 코드 원문은 저장하지 않고 해시만 둔다. 여러 번 실행해도 안전하다.

create table if not exists public.devices (
  id         uuid        primary key default gen_random_uuid(),
  user_id    uuid        not null references auth.users (id) on delete cascade,
  name       text        not null check (char_length(name) between 1 and 40),
  token_hash bytea       not null unique,
  created_at timestamptz not null default now(),
  seen_at    timestamptz
);
create index if not exists devices_user on public.devices (user_id);
alter table public.devices enable row level security;
revoke all on public.devices from public, anon, authenticated;
grant select (id, name, created_at, seen_at), delete on public.devices to authenticated;
drop policy if exists devices_select on public.devices;
drop policy if exists devices_delete on public.devices;
create policy devices_select on public.devices for select to authenticated using ((select auth.uid()) = user_id);
create policy devices_delete on public.devices for delete to authenticated using ((select auth.uid()) = user_id);

-- 연결 코드를 만든다. 원문은 이때 한 번만 돌려준다.
create or replace function public.device_create(p_name text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  code text := 'ap_' || replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  if me is null then raise exception 'login_required'; end if;
  if (select count(*) from public.devices where user_id = me) >= 10 then raise exception 'too_many_devices'; end if;
  insert into public.devices (user_id, name, token_hash) values (me, p_name, sha256(convert_to(code, 'UTF8')));
  return code;
end $$;

create or replace function public.device_owner(p_token text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare owner uuid;
begin
  update public.devices set seen_at = now()
    where token_hash = sha256(convert_to(coalesce(p_token, ''), 'UTF8')) returning user_id into owner;
  if owner is null then raise exception 'device_unknown'; end if;
  return owner;
end $$;

-- 위젯이 계산에 쓸 내용. 메모와 일정 제목은 보내지 않는다.
create or replace function public.device_pull(p_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare owner uuid := public.device_owner(p_token);
begin
  return coalesce((select jsonb_agg(jsonb_build_object('kind', kind, 'body', body - 'note' - 'memo') order by rev)
    from public.items where user_id = owner and not deleted), '[]'::jsonb);
end $$;

-- 캘린더에서 찾은 일정으로 p_from ~ p_to 구간을 맞춘다. 직접 쓴 기록은 건드리지 않는다.
create or replace function public.device_push(p_token text, p_goals text[], p_from date, p_to date, p_events jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  owner uuid := public.device_owner(p_token);
  goals text[];
begin
  if jsonb_typeof(p_events) <> 'array' or jsonb_array_length(p_events) > 1000 or p_to - p_from > 400 then
    raise exception 'bad_request';
  end if;
  select coalesce(array_agg(id), '{}') into goals from public.items
    where user_id = owner and kind = 'goal' and not deleted and id = any (p_goals);

  create temp table if not exists device_found (id text primary key, body jsonb) on commit drop;
  truncate pg_temp.device_found;
  insert into pg_temp.device_found
    select v.id, jsonb_build_object('id', v.id, 'goalId', v.goal, 'date', v.day, 'value', 1, 'note', left(v.title, 100),
      'source', 'calendar', 'endsAt', v.ends, 'excluded', false)
    from (select 'cal:' || (e ->> 'goalId') || ':' || md5((e ->> 'ident') || '|' || (e ->> 'start')) as id,
        e ->> 'goalId' as goal, (e ->> 'date')::date::text as day, coalesce(e ->> 'title', '') as title,
        (e ->> 'endsAt')::timestamptz as ends
      from jsonb_array_elements(p_events) e) v
    where v.goal = any (goals) and v.day::date between p_from and p_to
    on conflict (id) do nothing;

  -- 웹에서 '제외'로 바꾼 선택은 다시 동기화해도 유지한다
  insert into public.items as i (user_id, kind, id, body)
    select owner, 'entry', f.id, f.body from pg_temp.device_found f
    on conflict (user_id, kind, id) do update
      set body = excluded.body || jsonb_build_object('excluded', coalesce(i.body -> 'excluded', 'false'::jsonb)), deleted = false
      where i.deleted or i.body is distinct from excluded.body || jsonb_build_object('excluded', coalesce(i.body -> 'excluded', 'false'::jsonb));

  -- 캘린더에서 사라진 일정은 집계에서도 뺀다
  update public.items i set deleted = true
    where i.user_id = owner and i.kind = 'entry' and not i.deleted
      and i.body ->> 'source' = 'calendar' and i.body ->> 'goalId' = any (goals)
      and i.body ->> 'date' between p_from::text and p_to::text
      and not exists (select 1 from pg_temp.device_found f where f.id = i.id);
  return public.device_pull(p_token);
end $$;

revoke all on function public.device_owner(text) from public, anon, authenticated;
revoke all on function public.device_create(text) from public, anon, authenticated;
revoke all on function public.device_pull(text) from public, anon, authenticated;
revoke all on function public.device_push(text, text[], date, date, jsonb) from public, anon, authenticated;
grant execute on function public.device_create(text) to authenticated;
grant execute on function public.device_pull(text) to anon;
grant execute on function public.device_push(text, text[], date, date, jsonb) to anon;
