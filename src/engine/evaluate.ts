// 화면과 분리된 계산 규칙(PLAN.md 4장). 웹과 위젯용 서버 함수가 이 파일을 함께 쓴다.
import {
  addDays, daysInclusive, eachDay, maxDate, minDate, monthsIn, periodOf, seoulDate, shiftPeriod, weeksOfMonth,
  type Period, type PeriodKind,
} from './dates'
import type { Data, Entry, Goal, History } from './types'

/** done 달성 · ok 순항 · warn 주의 · risk 위험 · fail 실패 · none 판정 없음 */
export type Status = 'done' | 'ok' | 'warn' | 'risk' | 'fail' | 'none'

export interface Result {
  status: Status
  label: string
  /** 상태의 이유. "1권 뒤처짐" 같은 짧은 문장 */
  note: string
  value: number
  planned: number
  target: number | null
  expected: number | null
  /** 0~1 */
  rate: number | null
}

export interface Ctx { data: Data; now: number }
export const todayOf = (ctx: Ctx) => seoulDate(ctx.now)

const EPS = 1e-9
export const fmt = (n: number) => (Math.round(n * 100) / 100).toLocaleString('ko-KR')

export function isPlanned(e: Entry, now: number): boolean {
  return e.endsAt ? new Date(e.endsAt).getTime() > now : e.date > seoulDate(now)
}

/** 기간에 적용할 목표값. 기간 중에 바뀌었으면 지금까지의 가장 최근 값 */
export function targetFor(history: History, p: Period, today: string): number {
  const at = minDate(p.end, maxDate(today, p.start))
  const sorted = [...history].sort((a, b) => (a.from < b.from ? -1 : 1))
  let value = sorted[0]?.value ?? 0
  for (const h of sorted) if (h.from <= at) value = h.value
  return value
}

/** 목표의 시작일·종료일과 겹치는 구간. 안 겹치면 null */
export function effective(goal: Goal, p: Period): { start: string; end: string } | null {
  const start = maxDate(p.start, goal.start)
  const end = goal.end ? minDate(p.end, goal.end) : p.end
  return start <= end ? { start, end } : null
}

const entriesIn = (ctx: Ctx, goal: Goal, start: string, end: string) =>
  ctx.data.entries.filter((e) => e.goalId === goal.id && !e.excluded && e.date >= start && e.date <= end)

/** 확정과 예정 합계 */
export function tally(ctx: Ctx, goal: Goal, start: string, end: string) {
  const list = entriesIn(ctx, goal, start, end)
  if (goal.oncePerDay) {
    const sure = new Set<string>()
    const plan = new Set<string>()
    for (const e of list) (isPlanned(e, ctx.now) ? plan : sure).add(e.date)
    return { value: sure.size, planned: [...plan].filter((d) => !sure.has(d)).length }
  }
  let value = 0
  let planned = 0
  for (const e of list) isPlanned(e, ctx.now) ? (planned += e.value) : (value += e.value)
  return { value, planned }
}

export type DayState = 'done' | 'miss' | 'rest' | 'today' | 'future' | 'out'
export interface HabitDay { date: string; state: DayState; value: number }

/** 습관의 날짜별 상태 */
export function habitDays(ctx: Ctx, goal: Goal, start: string, end: string): HabitDay[] {
  const today = todayOf(ctx)
  const sums = new Map<string, number>()
  for (const e of entriesIn(ctx, goal, start, end)) {
    if (!isPlanned(e, ctx.now)) sums.set(e.date, (sums.get(e.date) ?? 0) + e.value)
  }
  const rests = new Set(ctx.data.rests.filter((r) => r.goalId === goal.id).map((r) => r.date))
  return eachDay(start, end).map((date) => {
    const value = sums.get(date) ?? 0
    const min = targetFor(goal.habit!.min, periodOf('day', date), date)
    let state: DayState
    if (date < goal.start || (goal.end && date > goal.end)) state = 'out'
    else if (date > today) state = 'future'
    else if (value > 0 && value + EPS >= min) state = 'done'
    else if (rests.has(date)) state = 'rest'
    else state = date === today ? 'today' : 'miss'
    return { date, state, value }
  })
}

/** 연속 기록. 매일 습관은 일, 주 N일 습관은 주 단위 */
export function streak(ctx: Ctx, goal: Goal): { count: number; unit: '일' | '주' } {
  const today = todayOf(ctx)
  if (today < goal.start) return { count: 0, unit: goal.habit!.daysPerWeek < 7 ? '주' : '일' }
  const days = habitDays(ctx, goal, goal.start, today)
  if (goal.habit!.daysPerWeek < 7) {
    let count = 0
    const n = goal.habit!.daysPerWeek
    for (let w = periodOf('week', today); w.end >= goal.start; w = shiftPeriod(w, -1)) {
      const inWeek = days.filter((d) => d.date >= w.start && d.date <= w.end)
      if (inWeek.filter((d) => d.state === 'done').length >= n) count++
      else if (today <= w.end || (inWeek.length > 0 && inWeek.every((d) => d.state === 'rest'))) continue
      else break
    }
    return { count, unit: '주' }
  }
  let count = 0
  for (let i = days.length - 1; i >= 0; i--) {
    if (days[i].state === 'done') count++
    else if (days[i].state === 'miss') break
  }
  return { count, unit: '일' }
}

/** 진도 비교: 순항 / 주의(80% 이상) / 위험 */
function pace(actual: number, expected: number): 'ok' | 'warn' | 'risk' {
  if (expected <= 0 || actual + EPS >= expected) return 'ok'
  return actual + EPS >= expected * 0.8 ? 'warn' : 'risk'
}
const PACE_LABEL = { ok: '순항', warn: '주의', risk: '위험' } as const

export const ruleOf = (goal: Goal, kind: PeriodKind) => goal.rules.find((r) => r.period === kind) ?? null

/** 한 목표를 한 기간으로 판정한다. 목표 기간과 겹치지 않으면 null */
export function evaluate(ctx: Ctx, goal: Goal, p: Period): Result | null {
  const span = effective(goal, p)
  if (!span) return null
  const today = todayOf(ctx)
  const ended = today > span.end
  const base: Result = {
    status: 'none', label: '예정', note: '', value: 0, planned: 0, target: null, expected: null, rate: null,
  }
  const u = goal.unit
  /** 지난 일수는 어제까지만 센다 */
  const elapsed = daysInclusive(span.start, minDate(span.end, addDays(today, -1)))

  if (goal.type === 'limit') {
    const { value, planned } = tally(ctx, goal, span.start, span.end)
    const rule = ruleOf(goal, p.kind)
    if (!rule) return { ...base, value, planned, label: '집계만' }
    const target = targetFor(rule.targets, p, today)
    const r = { ...base, value, planned, target, rate: target ? value / target : null }
    if (value > target + EPS) return { ...r, status: 'fail', label: '초과', note: `${fmt(value - target)}${u} 초과` }
    if (ended) return { ...r, status: 'done', label: '성공', note: `${fmt(value)}${u}로 지킴` }
    if (value + planned > target + EPS) {
      return { ...r, status: 'warn', label: '초과 예상', note: `예정대로면 ${fmt(value + planned - target)}${u} 초과` }
    }
    if (today < span.start) return r
    if (target > 0 && value + EPS >= target) return { ...r, status: 'warn', label: '한도 도달', note: '더 남은 여유 없음' }
    const left = target - value - planned
    return { ...r, status: 'ok', label: target ? '여유' : '지키는 중', note: target ? `${fmt(left)}${u} 남음` : '' }
  }

  if (goal.type === 'total') {
    const { value, planned } = tally(ctx, goal, span.start, span.end)
    const rule = ruleOf(goal, p.kind)
    if (!rule) return { ...base, value, planned, label: '집계만' }
    const target = targetFor(rule.targets, p, today)
    const raw = (target * elapsed) / daysInclusive(span.start, span.end)
    const expected = goal.integer ? Math.floor(raw + EPS) : raw
    const r = { ...base, value, planned, target, expected, rate: target ? value / target : null }
    if (value + EPS >= target) return { ...r, status: 'done', label: '달성', note: `${fmt(value)}${u} 채움` }
    if (ended) return { ...r, status: 'fail', label: '실패', note: `${fmt(target - value)}${u} 부족` }
    if (today < span.start) return r
    const s = pace(value, expected)
    return {
      ...r, status: s, label: PACE_LABEL[s],
      note: s === 'ok' ? `${fmt(target - value)}${u} 남음` : `${fmt(expected - value)}${u} 뒤처짐`,
    }
  }

  if (goal.type === 'habit') {
    const { daysPerWeek: n, successRate } = goal.habit!
    const days = habitDays(ctx, goal, span.start, span.end)
    const done = days.filter((d) => d.state === 'done').length
    const eligible = done + days.filter((d) => d.state === 'miss').length
    if (today < span.start) return base
    const hasAny = ctx.data.entries.some((e) => e.goalId === goal.id && !e.excluded)
    if (!hasAny) return { ...base, label: '아직 기록 없음' }
    if (n < 7) {
      const isWeek = p.kind === 'week'
      const target = isWeek ? n : null
      const need = isWeek && ended ? n : Math.floor((eligible * n) / 7 + EPS)
      const rate = need > 0 ? Math.min(1, done / need) : done > 0 ? 1 : null
      const r = { ...base, value: done, target, expected: need, rate }
      if (isWeek && done >= n) return { ...r, status: 'done', label: '달성', note: `${done}일 했어요` }
      if (ended && eligible === 0) return { ...r, label: '쉬는 기간' }
      if (ended) {
        const pass = !isWeek && (rate === null || rate + EPS >= successRate)
        return { ...r, status: pass ? 'done' : 'fail', label: pass ? '성공' : '실패', note: `${done}일 실천` }
      }
      const s = pace(done, isWeek ? need : need * successRate)
      return { ...r, status: s, label: PACE_LABEL[s], note: s === 'ok' ? `${done}일 실천` : `${Math.max(1, need - done)}일 뒤처짐` }
    }
    if (eligible === 0) return { ...base, label: ended ? '쉬는 기간' : '오늘부터' }
    const rate = done / eligible
    const r = { ...base, value: done, expected: eligible, rate }
    const pct = `${Math.round(rate * 100)}%`
    if (ended) {
      const pass = rate + EPS >= successRate
      return { ...r, status: pass ? 'done' : 'fail', label: pass ? '성공' : '실패', note: `달성률 ${pct}` }
    }
    const s = pace(rate, successRate)
    return { ...r, status: s, label: PACE_LABEL[s], note: `달성률 ${pct}` }
  }

  // 프로젝트와 수치는 기간이 아니라 목표의 시작일~종료일 전체로 진도를 본다
  const asOf = minDate(today, span.end)
  if (today < span.start) return base
  const goalEnded = goal.end !== null && today > goal.end && p.end >= goal.end
  const timeRate = goal.end
    ? daysInclusive(goal.start, minDate(goal.end, addDays(asOf, asOf === today ? -1 : 0))) / daysInclusive(goal.start, goal.end)
    : 0

  if (goal.type === 'milestone') {
    const target = goal.steps.length
    const value = goal.steps.filter((s) => s.doneOn && s.doneOn <= asOf).length
    const expected = goal.end ? Math.floor(target * timeRate + EPS) : null
    const r = { ...base, value, target, expected, rate: target ? value / target : 0 }
    if (target > 0 && value >= target) return { ...r, status: 'done', label: '달성', note: '모든 단계 완료' }
    if (goalEnded) return { ...r, status: 'fail', label: '실패', note: `${target - value}단계 남음` }
    const s = pace(value, expected ?? 0)
    return { ...r, status: s, label: PACE_LABEL[s], note: s === 'ok' ? `${target - value}단계 남음` : `${expected! - value}단계 뒤처짐` }
  }

  const { from, to } = goal.measure!
  const points = measurePoints(ctx, goal).filter((e) => e.date <= asOf)
  if (points.length === 0) return { ...base, target: to, label: '아직 기록 없음' }
  const value = points[points.length - 1].value
  const rate = (value - from) / (to - from)
  const r = { ...base, value, target: to, expected: goal.end ? from + (to - from) * timeRate : null, rate }
  const left = `${fmt(Math.abs(to - value))}${u} 남음`
  if (rate + EPS >= 1) return { ...r, status: 'done', label: '달성', note: `${fmt(value)}${u}` }
  if (goalEnded) return { ...r, status: 'fail', label: '실패', note: left }
  const s = pace(rate, timeRate)
  return { ...r, status: s, label: PACE_LABEL[s], note: s === 'ok' ? left : `계획보다 ${fmt(Math.abs(r.expected! - value))}${u} 뒤처짐` }
}

/** 수치 목표의 기록. 하루에 여러 번이면 마지막 값 */
export function measurePoints(ctx: Ctx, goal: Goal): { date: string; value: number }[] {
  const byDate = new Map<string, number>()
  for (const e of ctx.data.entries) {
    if (e.goalId === goal.id && !e.excluded && !isPlanned(e, ctx.now) && e.date >= goal.start && (!goal.end || e.date <= goal.end)) {
      byDate.set(e.date, e.value)
    }
  }
  return [...byDate].map(([date, value]) => ({ date, value })).sort((a, b) => (a.date < b.date ? -1 : 1))
}

/** 월 화면에는 주별, 그보다 긴 기간에는 월별 결과를 준다 */
export function breakdown(ctx: Ctx, goal: Goal, p: Period): { period: Period; result: Result | null }[] {
  if (goal.type === 'milestone' || goal.type === 'measure') return []
  if (p.kind === 'month') {
    if (goal.type !== 'habit' && !ruleOf(goal, 'week')) return []
    return weeksOfMonth(p).map((w) => ({ period: w, result: evaluate(ctx, goal, w) }))
  }
  if (p.kind === 'week' || p.kind === 'day') return []
  return monthsIn(p).map((m) => ({ period: m, result: evaluate(ctx, goal, m) }))
}

/** 하위 목표 달성 수. 각 목표의 가장 긴 규칙(또는 전체 기간)으로 본다 */
export function childProgress(ctx: Ctx, goal: Goal): { done: number; total: number } {
  const kids = ctx.data.goals.filter((g) => g.parentId === goal.id)
  return { total: kids.length, done: kids.filter((k) => overall(ctx, k)?.status === 'done').length }
}

const LONG: PeriodKind[] = ['year', 'half', 'quarter', 'month', 'week', 'day']
export function overall(ctx: Ctx, goal: Goal): Result | null {
  const today = todayOf(ctx)
  const at = maxDate(goal.start, goal.end ? minDate(today, goal.end) : today)
  const kind = goal.rules.length ? LONG.find((k) => ruleOf(goal, k))! : 'year'
  return evaluate(ctx, goal, periodOf(kind, at))
}

const WEIGHT: Record<Status, number> = { fail: 4, risk: 3, warn: 2, ok: 0, done: 0, none: 0 }
export function needsAttention(list: { goal: Goal; result: Result }[]) {
  return list
    .filter((x) => WEIGHT[x.result.status] > 0)
    .sort((a, b) => WEIGHT[b.result.status] - WEIGHT[a.result.status])
    .slice(0, 3)
}
