import { findEvents, syncRange, type FoundEvent } from '../engine/calendar'
import { addDays, dayLabel, periodOf, seoulDate } from '../engine/dates'
import { evaluate, fmt, habitDays, needsAttention, ruleOf, type Ctx, type Result, type Status } from '../engine/evaluate'
import type { Data, Entry, Goal, Rest } from '../engine/types'

const TOKEN = 'annual-planner-code'
type Item = { kind: 'goal'; body: Goal } | { kind: 'entry'; body: Entry } | { kind: 'rest'; body: Rest }
interface Cache { at: number; data: Data }

const fm = FileManager.local()
const cachePath = fm.joinPath(fm.documentsDirectory(), 'annual-planner.json')
function readCache(): Cache | null {
  try { return fm.fileExists(cachePath) ? JSON.parse(fm.readString(cachePath)) : null } catch { return null }
}

class Unknown extends Error {}
async function call(name: string, body: object): Promise<Item[]> {
  const r = new (Request as unknown as new (url: string) => ScriptableRequest)(`${__SUPABASE_URL__}/rest/v1/rpc/${name}`)
  r.method = 'POST'
  r.headers = { 'Content-Type': 'application/json', apikey: __SUPABASE_KEY__ }
  r.body = JSON.stringify(body)
  r.timeoutInterval = 15
  const out = await r.loadJSON()
  if (Array.isArray(out) && r.response.statusCode < 300) return out
  if (String(out?.message).includes('device_unknown')) throw new Unknown('연결이 끊겼어요')
  throw new Error(`서버 오류 ${r.response.statusCode}`)
}
function toData(items: Item[]): Data {
  const d: Data = { version: 1, goals: [], entries: [], rests: [] }
  for (const i of items) {
    if (i.kind === 'goal') d.goals.push(i.body)
    else if (i.kind === 'entry') d.entries.push(i.body)
    else d.rests.push(i.body)
  }
  const age = (g: Goal) => g.id.slice(-8) + g.id
  d.goals.sort((a, b) => (age(a) < age(b) ? -1 : 1))
  return d
}

interface Synced { data: Data; found: FoundEvent[] | null; calendars: string[]; note: string }
async function sync(token: string): Promise<Synced> {
  let data = toData(await call('device_pull', { p_token: token }))
  let found: FoundEvent[] | null = null
  let calendars: string[] = []
  let note = ''
  if (data.goals.some((g) => g.calendar && !g.archived)) {
    try {
      calendars = (await Calendar.forEvents()).map((c) => c.title)
      // 권한이 없으면 빈 목록이 온다. 이때 보내면 기존 일정이 모두 지워지므로 멈춘다
      if (!calendars.length) throw new Error('캘린더를 읽을 권한이 없어요')
      const range = syncRange(Date.now())
      const events = (await CalendarEvent.between(new Date(`${range.from}T00:00:00+09:00`), new Date(`${addDays(range.to, 1)}T00:00:00+09:00`)))
        .map((e) => ({ identifier: e.identifier, title: e.title ?? '', startDate: e.startDate, endDate: e.endDate, calendar: e.calendar.title }))
      const r = findEvents(data.goals, events, calendars, range)
      if (r.goalIds.length) {
        data = toData(await call('device_push', { p_token: token, p_goals: r.goalIds, p_from: range.from, p_to: range.to, p_events: r.found }))
        found = r.found
      } else note = '설정한 이름의 캘린더가 이 기기에 없어요'
    } catch (e) {
      if (e instanceof Unknown) throw e
      note = e instanceof Error ? e.message : String(e)
    }
  }
  fm.writeString(cachePath, JSON.stringify({ at: Date.now(), data } satisfies Cache))
  return { data, found, calendars, note }
}

// ---- 화면 ----
const two = (l: string, d: string) => Color.dynamic(new Color(l), new Color(d))
const BG = two('#ffffff', '#191b1e'), INK = two('#16191d', '#eef0f2'), SUB = two('#5b636d', '#a2a9b1'), SOFT = two('#e3e7ec', '#34393f')
const HUE = [['#257de0', '#338ced'], ['#f47230', '#e76624'], ['#00b894', '#00a888'], ['#f2a600', '#d28e05'], ['#ee7fac', '#e24d8b'], ['#008a17', '#0aac23'], ['#6a4ce2', '#9887ef'], ['#ec4647', '#eb6263']]
const hue = (g: Goal) => { const [l, d] = HUE[(g.color - 1) % 8] ?? HUE[0]; return two(l, d) }
const MARK: Record<Status, string> = { done: '✓', ok: '●', warn: '!', risk: '▲', fail: '✕', none: '–' }
const TONE: Record<Status, Color> = {
  done: two('#087f1a', '#0aac23'), ok: two('#087f1a', '#0aac23'), warn: two('#8f6200', '#fbb315'), risk: two('#b34a14', '#f18a59'), fail: two('#c42b2c', '#f06a6b'), none: SUB,
}
function text(s: ListWidget | WStack, t: string, size: number, color = INK, bold = false) {
  const x = s.addText(t)
  x.font = bold ? Font.boldSystemFont(size) : Font.systemFont(size)
  x.textColor = color
  x.lineLimit = 1
  x.minimumScaleFactor = 0.8
  return x
}
function row(s: ListWidget | WStack) {
  const r = s.addStack()
  r.layoutHorizontally()
  r.centerAlignContent()
  r.spacing = 5
  return r
}
/** 확정은 진한 색, 예정은 옅은 색으로 이어 그린다 */
function bar(s: ListWidget | WStack, width: number, g: Goal, r: Result) {
  const max = Math.max(r.target ?? 1, g.type === 'limit' ? r.value + r.planned : 0) || 1
  const fill = g.type === 'habit' || g.type === 'measure' ? Math.max(0, Math.min(1, r.rate ?? 0)) : Math.min(1, r.value / max)
  const plan = g.type === 'limit' ? r.planned / max : 0
  const box = s.addStack()
  box.size = new Size(width, 6)
  box.cornerRadius = 3
  box.backgroundColor = SOFT
  box.layoutHorizontally()
  const part = (w: number, c: Color) => {
    if (w < 1) return
    const p = box.addStack()
    p.size = new Size(w, 6)
    p.backgroundColor = c
  }
  const [l, d] = HUE[(g.color - 1) % 8] ?? HUE[0]
  part(width * fill, r.label === '초과' ? TONE.fail : hue(g))
  part(width * plan, Color.dynamic(new Color(l, 0.45), new Color(d, 0.45)))
  box.addSpacer()
}

const SHORT = { day: '오늘', week: '이번 주', month: '이번 달', quarter: '이번 분기', half: '이번 반기', year: '올해' }
const ORDER = ['day', 'week', 'month', 'quarter', 'half', 'year'] as const
function view(ctx: Ctx) {
  const today = seoulDate(ctx.now)
  const live = ctx.data.goals.filter((g) => !g.archived && g.start <= today && !(g.end && g.end < today))
  const habits = live.filter((g) => g.type === 'habit').map((g) => ({ g, state: habitDays(ctx, g, today, today)[0].state }))
  const month = periodOf('month', today)
  const monthly = live.map((goal) => ({ goal, result: evaluate(ctx, goal, month)! }))
  // 한도는 가장 빠듯한 기간 하나만 보여준다
  const weight: Record<Status, number> = { fail: 3, warn: 2, risk: 2, ok: 1, done: 0, none: 0 }
  const limits = live.filter((g) => g.type === 'limit').flatMap((g) => {
    const all = ORDER.filter((k) => ruleOf(g, k)).map((k) => ({ g, k, r: evaluate(ctx, g, periodOf(k, today))! }))
    const top = all.sort((a, b) => weight[b.r.status] - weight[a.r.status])[0]
    return top ? [top] : []
  })
  return { today, live, habits, monthly, limits, attention: needsAttention(monthly) }
}
const amount = (g: Goal, r: Result) =>
  g.type === 'habit' ? (r.rate === null ? '–' : `${Math.round(r.rate * 100)}%`)
    : g.type === 'measure' ? (r.label === '아직 기록 없음' ? '–' : `${fmt(r.value)}${g.unit}`)
      : `${fmt(r.value)}${r.planned ? `+${fmt(r.planned)}` : ''}${r.target === null ? '' : `/${fmt(r.target)}`}`

function build(family: string, cache: Cache | null, warning: string): ListWidget {
  const w = new ListWidget()
  w.backgroundColor = BG
  w.setPadding(14, 14, 12, 14)
  w.url = `${__SITE_URL__}#today`
  w.refreshAfterDate = new Date(Date.now() + 30 * 60000)
  if (!cache) {
    text(w, '연간 계획표', 14, INK, true)
    w.addSpacer(6)
    text(w, warning || 'Scriptable에서', 12, SUB)
    text(w, '스크립트를 실행해 주세요', 12, SUB)
    return w
  }
  const v = view({ data: cache.data, now: Date.now() })
  const done = v.habits.filter((h) => h.state === 'done').length
  const head = row(w)
  text(head, dayLabel(v.today), 12, SUB)
  head.addSpacer()
  if (family !== 'small' && v.habits.length) text(head, `습관 ${done}/${v.habits.length}`, 12, INK, true)
  w.addSpacer(8)

  if (!v.live.length) {
    text(w, '진행 중인 목표가 없어요', 13, SUB)
  } else if (family === 'small') {
    if (v.habits.length) {
      text(w, `${done}/${v.habits.length}`, 32, INK, true)
      text(w, done === v.habits.length ? '오늘 습관 완료' : '오늘 습관', 12, SUB)
    } else text(w, `목표 ${v.live.length}개`, 20, INK, true)
    w.addSpacer()
    const a = v.attention[0]
    if (a) {
      text(w, `${a.goal.icon} ${a.goal.name}`, 12, INK, true)
      text(w, `${MARK[a.result.status]} ${a.result.note}`, 11, TONE[a.result.status])
    } else text(w, '✓ 모두 순항 중', 12, TONE.done)
  } else if (family === 'medium') {
    const cols = w.addStack()
    cols.spacing = 14
    const column = () => {
      const c = cols.addStack()
      c.layoutVertically()
      c.size = new Size(140, 0)
      c.spacing = 6
      return c
    }
    const left = column()
    for (const { g, state } of v.habits.slice(0, 4)) {
      const r = row(left)
      text(r, state === 'done' ? '✓' : state === 'rest' ? '–' : '○', 13, state === 'done' ? TONE.done : SUB, true)
      text(r, `${g.icon} ${g.name}`, 13, state === 'done' ? SUB : INK)
      r.addSpacer()
    }
    if (!v.habits.length) text(left, '등록한 습관이 없어요', 12, SUB)
    const right = column()
    for (const { g, k, r } of v.limits.slice(0, 2)) {
      const t = row(right)
      text(t, `${g.icon} ${g.name}`, 13)
      t.addSpacer()
      text(t, amount(g, r), 13, INK, true)
      bar(right, 140, g, r)
      text(right, `${MARK[r.status]} ${SHORT[k]} ${r.label}`, 11, TONE[r.status])
    }
    if (!v.limits.length) for (const { goal, result } of v.monthly.filter((x) => x.goal.type === 'total').slice(0, 3)) {
      const t = row(right)
      text(t, `${goal.icon} ${goal.name}`, 13)
      t.addSpacer()
      text(t, amount(goal, result), 13, INK, true)
    }
  } else {
    text(w, '이번 달', 15, INK, true)
    w.addSpacer(6)
    for (const { goal, result } of v.monthly.slice(0, 7)) {
      const t = row(w)
      text(t, `${goal.icon} ${goal.name}`, 13)
      t.addSpacer()
      text(t, amount(goal, result), 13, INK, true)
      text(t, `${MARK[result.status]} ${result.label}`, 11, TONE[result.status])
      w.addSpacer(3)
      bar(w, 300, goal, result)
      w.addSpacer(7)
    }
    if (v.monthly.length > 7) text(w, `외 ${v.monthly.length - 7}개`, 11, SUB)
  }
  w.addSpacer()
  const at = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(cache.at))
  text(w, warning ? `${warning} · ${at} 기준` : `${at} 갱신`, 9, SUB)
  return w
}

async function say(title: string, message: string) {
  const a = new Alert()
  a.title = title
  a.message = message
  a.addAction('확인')
  await a.presentAlert()
}
async function connect(): Promise<boolean> {
  const a = new Alert()
  a.title = '연간 계획표 연결'
  a.message = '웹의 설정 → 아이폰 위젯에서 만든 연결 코드를 붙여넣어 주세요.'
  a.addTextField('ap_...')
  a.addAction('연결')
  a.addCancelAction('취소')
  if ((await a.presentAlert()) === -1) return false
  const code = a.textFieldValue(0).trim()
  if (!/^ap_[0-9a-f]{64}$/.test(code)) {
    await say('코드를 다시 확인해 주세요', 'ap_로 시작하는 코드 전체를 붙여넣어야 해요.')
    return false
  }
  Keychain.set(TOKEN, code)
  return true
}

async function main() {
  const inWidget = config.runsInWidget
  if (!Keychain.contains(TOKEN) && (inWidget || !(await connect()))) {
    if (inWidget) Script.setWidget(build(config.widgetFamily ?? 'small', null, ''))
    return
  }
  let warning = ''
  try {
    const s = await sync(Keychain.get(TOKEN))
    warning = s.note
    if (!inWidget) {
      const upcoming = s.found?.filter((e) => new Date(e.endsAt).getTime() > Date.now()).length ?? 0
      await say('동기화했어요', [
        `목표 ${s.data.goals.length}개를 받았어요.`,
        s.found ? `캘린더에서 ${s.found.length}건을 찾았어요. 그중 앞으로의 일정은 ${upcoming}건이에요.` : s.note || '캘린더를 세는 목표가 아직 없어요.',
        s.calendars.length ? `이 기기의 캘린더: ${s.calendars.join(', ')}` : '',
      ].filter(Boolean).join('\n'))
    }
  } catch (e) {
    const lost = e instanceof Unknown
    if (lost) {
      Keychain.remove(TOKEN)
      if (fm.fileExists(cachePath)) fm.remove(cachePath)
    }
    warning = lost ? '연결이 끊겼어요' : '오프라인'
    if (!inWidget) await say(lost ? '연결이 끊겼어요' : '동기화하지 못했어요', lost ? '웹에서 연결 코드를 새로 만들고 다시 실행해 주세요.' : `저장해 둔 내용을 보여줄게요.\n${e instanceof Error ? e.message : e}`)
  }
  const cache = readCache()
  if (inWidget) Script.setWidget(build(config.widgetFamily ?? 'medium', cache, warning))
  else await build('medium', cache, warning).presentMedium()
}

try {
  await main()
} catch (e) {
  // 예상 못 한 오류에도 빈 위젯을 남기지 않는다
  if (config.runsInWidget) Script.setWidget(build('small', null, '오류가 났어요'))
  else await say('오류가 났어요', String(e))
}
Script.complete()
