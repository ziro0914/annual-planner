import { describe, expect, it } from 'vitest'
import { periodOf, seoulDate, weeksOfMonth, type PeriodKind } from './dates'
import { breakdown, evaluate, habitDays, streak, targetFor } from './evaluate'
import type { Data, Entry, Goal } from './types'

const noon = (d: string) => new Date(`${d}T12:00:00+09:00`).getTime()
const goal = (over: Partial<Goal>): Goal => ({
  id: 'g', type: 'limit', name: '목표', icon: '', color: 1, category: '', unit: '회', start: '2026-01-01', end: null,
  memo: '', parentId: null, archived: false, integer: true, oncePerDay: false, rules: [], habit: null, steps: [], measure: null, ...over,
})
const rule = (period: PeriodKind, value: number) => ({ period, targets: [{ from: '2026-01-01', value }] })
let n = 0
const entry = (date: string, value = 1, over: Partial<Entry> = {}): Entry => ({
  id: `e${n++}`, goalId: 'g', date, value, note: '', source: 'manual', endsAt: null, excluded: false, ...over,
})
const ctx = (g: Goal, entries: Entry[], today: string, rests: string[] = []) => ({
  data: { version: 1, goals: [g], entries, rests: rests.map((date) => ({ goalId: 'g', date })) } as Data, now: noon(today),
})
const run = (g: Goal, entries: Entry[], today: string, kind: PeriodKind, at = today, rests: string[] = []) =>
  evaluate(ctx(g, entries, today, rests), g, periodOf(kind, at))!

describe('날짜', () => {
  it('한국 시간 1월 1일 00:30은 1월 1일이다', () => {
    expect(seoulDate('2027-01-01T00:30:00+09:00')).toBe('2027-01-01')
    expect(seoulDate('2026-12-31T23:59:00+09:00')).toBe('2026-12-31')
  })
  it('연말을 걸친 주는 월~일 그대로다', () => {
    expect(periodOf('week', '2027-01-02')).toMatchObject({ start: '2026-12-28', end: '2027-01-03' })
  })
  it('걸친 주는 목요일이 속한 달에 넣는다', () => {
    expect(weeksOfMonth(periodOf('month', '2026-12-01')).at(-1)!.start).toBe('2026-12-28')
    expect(weeksOfMonth(periodOf('month', '2027-01-01'))[0].start).toBe('2027-01-04')
  })
  it('분기·반기·윤년 경계', () => {
    expect(periodOf('quarter', '2027-08-15')).toMatchObject({ start: '2027-07-01', end: '2027-09-30' })
    expect(periodOf('half', '2027-06-30')).toMatchObject({ start: '2027-01-01', end: '2027-06-30' })
    expect(periodOf('month', '2028-02-10').end).toBe('2028-02-29')
  })
})

describe('이하', () => {
  const g = goal({ rules: (['week', 'month', 'quarter', 'half', 'year'] as const).map((k) => rule(k, 4)) })
  const past = (c: number) => Array.from({ length: c }, (_, i) => entry(`2027-03-0${i + 1}`))
  it('기록 하나가 모든 기간에 1회로 잡힌다', () => {
    for (const k of ['week', 'month', 'quarter', 'half', 'year'] as const) {
      expect(run(g, [entry('2027-01-02')], '2027-01-03', k).value).toBe(1)
    }
    expect(run(g, [entry('2027-01-02')], '2027-01-03', 'month', '2026-12-31').value).toBe(0)
  })
  it('확정 3 + 예정 2는 초과 예상', () => {
    const r = run(g, [...past(3), entry('2027-03-20'), entry('2027-03-21')], '2027-03-10', 'month')
    expect(r).toMatchObject({ label: '초과 예상', status: 'warn', value: 3, planned: 2 })
  })
  it('확정 4는 한도 도달, 5는 초과', () => {
    expect(run(g, past(4), '2027-03-10', 'month').label).toBe('한도 도달')
    expect(run(g, past(5), '2027-03-10', 'month')).toMatchObject({ label: '초과', status: 'fail' })
  })
  it('기간이 끝났을 때 한도 이하면 성공', () => {
    expect(run(g, past(4), '2027-04-01', 'month', '2027-03-01').status).toBe('done')
  })
  it('같은 날 여러 건을 1회로 센다. 제외한 일정은 빠진다', () => {
    const once = { ...g, oncePerDay: true }
    const list = [entry('2027-03-02'), entry('2027-03-02'), entry('2027-03-03', 1, { excluded: true })]
    expect(run(once, list, '2027-03-10', 'month').value).toBe(1)
    expect(run(g, list, '2027-03-10', 'month').value).toBe(2)
  })
  it('오늘 저녁 일정은 끝나기 전까지 예정이다', () => {
    const e = entry('2027-03-10', 1, { endsAt: '2027-03-10T22:00:00+09:00', source: 'calendar' })
    expect(run(g, [e], '2027-03-10', 'month')).toMatchObject({ value: 0, planned: 1 })
    expect(run(g, [e], '2027-03-11', 'month')).toMatchObject({ value: 1, planned: 0 })
  })
})

describe('누적', () => {
  const g = goal({ type: 'total', unit: '권', rules: [rule('month', 2), rule('year', 24)] })
  const books = (c: number) => Array.from({ length: c }, () => entry('2027-01-05'))
  it.each([
    ['2027-01-15', 'month', 0, 0, '순항'],
    ['2027-01-21', 'month', 0, 1, '위험'],
    ['2027-07-01', 'year', 10, 11, '주의'],
  ] as const)('%s %s %i권', (today, kind, count, expected, label) => {
    expect(run(g, books(count), today, kind)).toMatchObject({ expected, label })
  })
  it('채우면 기간 중에도 달성, 못 채우고 끝나면 실패', () => {
    expect(run(g, books(2), '2027-01-10', 'month').status).toBe('done')
    expect(run(g, books(1), '2027-02-01', 'month', '2027-01-01').status).toBe('fail')
  })
  it('시작일 전과 종료일 후 기록은 세지 않는다', () => {
    const s = { ...g, start: '2027-01-10', end: '2027-01-20' }
    const list = ['2027-01-09', '2027-01-10', '2027-01-20', '2027-01-21'].map((d) => entry(d))
    expect(run(s, list, '2027-01-25', 'month').value).toBe(2)
  })
  it('목표값을 바꿔도 끝난 기간의 결과는 그대로다', () => {
    const h = [{ from: '2027-01-01', value: 2 }, { from: '2027-02-10', value: 3 }]
    expect(targetFor(h, periodOf('month', '2027-01-01'), '2027-02-15')).toBe(2)
    expect(targetFor(h, periodOf('month', '2027-02-01'), '2027-02-15')).toBe(3)
    expect(targetFor(h, periodOf('month', '2027-02-01'), '2027-02-05')).toBe(2)
  })
})

describe('습관', () => {
  const g = goal({
    type: 'habit', unit: '분', start: '2027-01-01',
    habit: { min: [{ from: '2027-01-01', value: 10 }], daysPerWeek: 7, successRate: 0.8 },
  })
  const on = (...days: number[]) => days.map((d) => entry(`2027-01-${String(d).padStart(2, '0')}`, 10))
  const eight = on(1, 2, 3, 4, 5, 8, 9, 10)
  it('오늘 안 했으면 어제까지 8/10', () => {
    expect(run(g, eight, '2027-01-11', 'month')).toMatchObject({ rate: 0.8, status: 'ok' })
  })
  it('오늘 했으면 9/11', () => {
    expect(run(g, [...eight, ...on(11)], '2027-01-11', 'month').rate).toBeCloseTo(9 / 11)
  })
  it('오늘 안 했다고 연속 기록이 끊기지 않는다', () => {
    expect(streak(ctx(g, eight, '2027-01-11'), g).count).toBe(3)
  })
  it('쉬는 날은 대상일에서 빠지고 연속도 이어진다', () => {
    expect(run(g, eight, '2027-01-11', 'month', '2027-01-11', ['2027-01-06', '2027-01-07']).rate).toBe(1)
    expect(streak(ctx(g, eight, '2027-01-11', ['2027-01-06', '2027-01-07']), g).count).toBe(8)
  })
  it('최소량에 못 미치면 달성이 아니고, 나눠서 채우면 달성이다', () => {
    const c = ctx(g, [entry('2027-01-01', 5), entry('2027-01-02', 5), entry('2027-01-02', 5)], '2027-01-03')
    expect(habitDays(c, g, '2027-01-01', '2027-01-03').map((d) => d.state)).toEqual(['miss', 'done', 'today'])
  })
  it('기록이 없으면 실패로 보이지 않는다', () => {
    expect(run(g, [], '2027-01-11', 'month')).toMatchObject({ status: 'none', label: '아직 기록 없음' })
  })
  it('주 3일 습관', () => {
    const w = { ...g, habit: { ...g.habit!, daysPerWeek: 3 } }
    expect(run(w, on(4, 5, 6), '2027-01-07', 'week').status).toBe('done')
    expect(run(w, on(4, 5), '2027-01-11', 'week', '2027-01-04').status).toBe('fail')
    expect(streak(ctx(w, on(4, 5, 6, 11), '2027-01-12'), w)).toEqual({ count: 1, unit: '주' })
  })
})

describe('프로젝트와 수치', () => {
  it('완료 단계 비율', () => {
    const g = goal({ type: 'milestone', steps: [{ id: 'a', title: '', doneOn: '2027-01-02' }, { id: 'b', title: '', doneOn: null }] })
    expect(run(g, [], '2027-01-05', 'month').rate).toBe(0.5)
    expect(run({ ...g, end: '2027-01-04' }, [], '2027-01-05', 'month').status).toBe('fail')
  })
  it('줄이는 목표도 같은 식', () => {
    const g = goal({ type: 'measure', unit: '분', measure: { from: 60, to: 50 } })
    expect(run(g, [entry('2027-01-02', 55)], '2027-01-05', 'month').rate).toBe(0.5)
    expect(run(g, [entry('2027-01-02', 49)], '2027-01-05', 'month').status).toBe('done')
    expect(run(g, [], '2027-01-05', 'month').status).toBe('none')
  })
})

it('분기 화면은 월별, 월 화면은 주별 결과를 준다', () => {
  const g = goal({ rules: [rule('week', 1), rule('month', 4)] })
  const c = ctx(g, [], '2027-03-10')
  expect(breakdown(c, g, periodOf('quarter', '2027-03-10'))).toHaveLength(3)
  expect(breakdown(c, g, periodOf('month', '2027-03-10'))).toHaveLength(4)
})
