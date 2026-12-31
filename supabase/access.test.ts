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
