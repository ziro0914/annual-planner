// 빌드한 스크립트를 가짜 Scriptable 안에서 돌리고, 서버는 실제 SQL 함수로 대신한다.
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
import { build } from 'vite'
import { beforeAll, beforeEach, expect, it, vi } from 'vitest'
import { exampleGoals } from '../sample'

const U = '00000000-0000-0000-0000-00000000000a'
const db = new PGlite()
let script = ''
let token = ''
const goals = exampleGoals('2027-01-01')
const phone = { keychain: new Map<string, string>(), files: new Map<string, string>(), online: true, permission: true, events: [] as object[], alerts: [] as string[], answer: '' }

beforeAll(async () => {
  await db.exec(`create role anon; create role authenticated; create role service_role;
    create schema auth; create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql as $$ select '${U}'::uuid $$; insert into auth.users values ('${U}');`)
  for (const f of ['0001_items', '0002_devices']) await db.exec(readFileSync(`supabase/migrations/${f}.sql`, 'utf8'))
  for (const g of goals) await db.query(`insert into public.items (user_id, kind, id, body) values ('${U}', 'goal', $1, $2)`, [g.id, g])
  token = (await db.query<{ c: string }>(`select public.device_create('아이폰') c`)).rows[0].c
  const out = await build({ configFile: 'vite.widget.config.ts', logLevel: 'silent', build: { write: false } })
  script = ((Array.isArray(out) ? out[0] : out) as { output: { code: string }[] }).output[0].code
}, 60000)
beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-01-07T12:00:00+09:00') }); phone.alerts = [] })

const event = (id: string, title: string, start: string) =>
  ({ identifier: id, title, startDate: new Date(start), endDate: new Date(new Date(start).getTime() + 3 * 3600e3), calendar: { title: '개인' } })

async function run(family?: string) {
  const texts: string[] = []
  const node = (): unknown => new Proxy({}, {
    get: (_t, k) => k === 'addText' ? (s: string) => { texts.push(s); return {} } : k === 'addStack' ? node : () => undefined,
    set: () => true,
  })
  let shown = false
  const env: Record<string, unknown> = {
    config: { runsInWidget: !!family, widgetFamily: family },
    Color: Object.assign(class {}, { dynamic: () => ({}) }), Size: class {},
    Font: { systemFont: () => ({}), boldSystemFont: () => ({}) },
    ListWidget: class { constructor() { return node() as object } },
    Script: { setWidget: () => { shown = true }, complete: () => undefined },
    Keychain: { contains: (k: string) => phone.keychain.has(k), get: (k: string) => phone.keychain.get(k), set: (k: string, v: string) => phone.keychain.set(k, v), remove: (k: string) => phone.keychain.delete(k) },
    FileManager: { local: () => ({ documentsDirectory: () => '/d', joinPath: (a: string, b: string) => `${a}/${b}`, fileExists: (p: string) => phone.files.has(p), readString: (p: string) => phone.files.get(p), writeString: (p: string, s: string) => phone.files.set(p, s), remove: (p: string) => phone.files.delete(p) }) },
    Alert: class { title = ''; message = ''; addTextField() {} addAction() {} addCancelAction() {} textFieldValue() { return phone.answer } async presentAlert() { phone.alerts.push(`${this.title}\n${this.message}`); return 0 } },
    Calendar: { forEvents: async () => (phone.permission ? [{ title: '개인' }] : []) },
    CalendarEvent: { between: async () => (phone.permission ? phone.events : []) },
    Request: class {
      body = ''; response = { statusCode: 200 }
      constructor(private url: string) {}
      async loadJSON() {
        if (!phone.online) throw new Error('offline')
        const b = JSON.parse(this.body)
        try {
          const q = this.url.endsWith('device_pull') ? await db.query<{ r: unknown }>('select public.device_pull($1) r', [b.p_token])
            : await db.query<{ r: unknown }>('select public.device_push($1, $2, $3, $4, $5) r', [b.p_token, b.p_goals, b.p_from, b.p_to, JSON.stringify(b.p_events)])
          return JSON.parse(JSON.stringify(q.rows[0].r))
        } catch (e) { this.response.statusCode = 400; return { message: String(e) } }
      }
    },
  }
  const AsyncFunction = (async () => {}).constructor as new (...a: string[]) => (...a: unknown[]) => Promise<void>
  await new AsyncFunction(...Object.keys(env), script)(...Object.values(env))
  return { all: texts.join(' | '), shown }
}

it('처음 실행하면 코드를 받고 일정을 센다', async () => {
  phone.answer = token
  phone.events = [event('a', '팀 회식', '2027-01-06T19:00:00+09:00'), event('b', '술약속', '2027-01-09T19:00:00+09:00'), event('c', '미술관', '2027-01-05T10:00:00+09:00')]
  const r = await run()
  expect(phone.alerts.join('\n')).toContain('2건을 찾았어요. 그중 앞으로의 일정은 1건')
  expect(r.all).toContain('1+1/1')
  expect(r.all).toContain('이번 주 초과 예상')
})
it('여러 번 갱신해도 횟수가 같고, 크기마다 그려진다', async () => {
  for (const f of ['small', 'medium', 'large']) expect((await run(f)).shown).toBe(true)
  const r = await run('large')
  expect(r.all).toContain('1+1/4')
  expect((await run('small')).all).toContain('0/1')
})
it('캘린더 권한이 사라져도 기존 일정을 지우지 않는다', async () => {
  phone.permission = false
  expect((await run('large')).all).toContain('1+1/4')
  phone.permission = true
})
it('오프라인이면 마지막 내용을 보여준다', async () => {
  phone.online = false
  const r = await run('large')
  expect(r.all).toContain('1+1/4')
  expect(r.all).toContain('오프라인')
  phone.online = true
})
it('캘린더에서 지우면 집계에서 빠진다', async () => {
  phone.events = phone.events.slice(0, 1)
  expect((await run('large')).all).toContain('1/4')
})
it('연결을 끊으면 기기에 남은 내용도 지운다', async () => {
  await db.exec('delete from public.devices')
  expect((await run('medium')).all).toContain('연결이 끊겼어요')
  expect(phone.files.size + phone.keychain.size).toBe(0)
})
