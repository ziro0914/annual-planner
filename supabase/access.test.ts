// 실제 Postgres 엔진에서 접근 규칙을 확인한다. Supabase의 역할과 auth.uid()만 흉내 낸다.
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
import { beforeAll, expect, it } from 'vitest'

const A = '00000000-0000-0000-0000-00000000000a'
const B = '00000000-0000-0000-0000-00000000000b'
const db = new PGlite()
const as = async (role: string, uid: string | null, sql: string) => {
  await db.exec(`reset role; select set_config('test.uid', '${uid ?? ''}', false); set role ${role};`)
  try { return (await db.query<Record<string, unknown>>(sql)).rows } finally { await db.exec('reset role') }
}
const put = (id: string, name: string) =>
  `insert into public.items (kind, id, body) values ('goal', '${id}', '{"name":"${name}"}')
   on conflict (user_id, kind, id) do update set body = excluded.body returning rev`

beforeAll(async () => {
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth; create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    grant usage on schema auth, public to anon, authenticated, service_role;
    insert into auth.users values ('${A}'), ('${B}');
    alter default privileges in schema public grant all on tables to anon, authenticated;`)
  const sql = readFileSync(new URL('./migrations/0001_items.sql', import.meta.url), 'utf8')
  await db.exec(sql)
  await db.exec(sql) // 두 번 실행해도 괜찮다
})

it('본인 항목을 저장하고 고치면 순번이 커진다', async () => {
  const [one] = await as('authenticated', A, put('g1', '하나'))
  const [two] = await as('authenticated', A, put('g1', '둘'))
  expect(Number(two.rev)).toBeGreaterThan(Number(one.rev))
  expect(await as('authenticated', A, 'select id from public.items')).toHaveLength(1)
})
it('다른 계정은 읽지도 고치지도 못한다', async () => {
  expect(await as('authenticated', B, 'select * from public.items')).toHaveLength(0)
  expect(await as('authenticated', B, `update public.items set deleted = true returning id`)).toHaveLength(0)
  await expect(as('authenticated', B, `insert into public.items (user_id, kind, id, body) values ('${A}', 'goal', 'x', '{}')`)).rejects.toThrow(/row-level security/)
  await expect(as('authenticated', A, `update public.items set user_id = '${B}'`)).rejects.toThrow(/row-level security/)
})
it('로그인하지 않으면 아무것도 못 한다', async () => {
  await expect(as('anon', null, 'select * from public.items')).rejects.toThrow(/permission denied/)
  await expect(as('anon', null, put('g2', '침입'))).rejects.toThrow(/permission denied/)
})
it('앱에서는 기록을 완전히 지울 수 없다 (지움 표시만)', async () => {
  await expect(as('authenticated', A, 'delete from public.items')).rejects.toThrow(/permission denied/)
})

const quote = (v: unknown) => `'${JSON.stringify(v).replaceAll("'", "''")}'`
const push = (code: string, events: object[], goals = '{g1}') =>
  `select public.device_push('${code}', '${goals}', '2027-01-01', '2027-04-01', ${quote(events)}::jsonb) as r`
const dinner = { goalId: 'g1', ident: 'E1', start: '2027-01-08T10:00:00Z', date: '2027-01-08', endsAt: '2027-01-08T13:00:00Z', title: '팀 회식' }
const cal = async () => (await db.query<{ id: string; body: { excluded: boolean; note: string }; deleted: boolean; rev: number }>(
  `select id, body, deleted, rev from public.items where user_id = '${A}' and kind = 'entry' and body ->> 'source' = 'calendar' order by id`)).rows
let code = ''

it('연결 코드는 원문이 저장되지 않고, 본인 기기만 보인다', async () => {
  await db.exec(readFileSync(new URL('./migrations/0002_devices.sql', import.meta.url), 'utf8').repeat(2))
  code = (await as('authenticated', A, `select public.device_create('아이폰') as c`))[0].c as string
  expect(code).toMatch(/^ap_[0-9a-f]{64}$/)
  expect(await as('authenticated', A, 'select id, name from public.devices')).toHaveLength(1)
  expect(await as('authenticated', B, 'select id, name from public.devices')).toHaveLength(0)
  await expect(as('authenticated', A, 'select token_hash from public.devices')).rejects.toThrow(/permission denied/)
  await expect(as('anon', null, `select public.device_create('x')`)).rejects.toThrow(/permission denied/)
  await expect(as('anon', null, `select public.device_owner('x')`)).rejects.toThrow(/permission denied/)
})
it('틀린 코드로는 아무것도 못 한다', async () => {
  await expect(as('anon', null, `select public.device_pull('ap_x')`)).rejects.toThrow(/device_unknown/)
  await expect(as('anon', null, push('ap_x', [dinner]))).rejects.toThrow(/device_unknown/)
})
it('두 번 동기화해도 횟수가 늘지 않고, 불필요하게 다시 쓰지 않는다', async () => {
  await as('anon', null, push(code, [dinner]))
  const [first] = await cal()
  await as('anon', null, push(code, [dinner, dinner]))
  const list = await cal()
  expect(list).toHaveLength(1)
  expect(list[0].rev).toBe(first.rev)
  expect(list[0].body.note).toBe('팀 회식')
})
it('반복 일정은 시작 시각으로 구분하고, 제외 선택은 유지된다', async () => {
  await db.exec(`update public.items set body = body || '{"excluded":true}' where body ->> 'source' = 'calendar'`)
  await as('anon', null, push(code, [{ ...dinner, title: '회식 변경' }, { ...dinner, start: '2027-01-15T10:00:00Z', date: '2027-01-15' }]))
  const list = await cal()
  expect(list).toHaveLength(2)
  expect(list.map((x) => x.body.excluded).sort()).toEqual([false, true])
})
it('캘린더에서 지우면 빠지고, 직접 쓴 기록과 범위 밖 기록은 남는다', async () => {
  await db.exec(`insert into public.items (user_id, kind, id, body) values
    ('${A}', 'entry', 'manual', '{"goalId":"g1","date":"2027-01-09","source":"manual"}'),
    ('${A}', 'entry', 'cal:old', '{"goalId":"g1","date":"2026-12-01","source":"calendar"}')`)
  await as('anon', null, push(code, []))
  const live = (await db.query<{ id: string }>(`select id from public.items where user_id = '${A}' and kind = 'entry' and not deleted order by id`)).rows
  expect(live.map((x) => x.id)).toEqual(['cal:old', 'manual'])
})
it('없는 목표의 일정은 만들지 않는다', async () => {
  await as('anon', null, push(code, [{ ...dinner, goalId: 'nope' }], '{nope}'))
  expect((await cal()).filter((x) => !x.deleted)).toHaveLength(1)
})
it('위젯에는 일정 제목이 가지 않고, 연결을 끊으면 바로 막힌다', async () => {
  const [{ r }] = await as('anon', null, push(code, [dinner]))
  expect(JSON.stringify(r)).not.toContain('회식')
  await as('authenticated', B, 'delete from public.devices')
  await as('anon', null, `select public.device_pull('${code}')`)
  await as('authenticated', A, 'delete from public.devices')
  await expect(as('anon', null, `select public.device_pull('${code}')`)).rejects.toThrow(/device_unknown/)
})
