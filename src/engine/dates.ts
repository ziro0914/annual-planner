// 날짜는 모두 'YYYY-MM-DD' 문자열(한국 날짜)로 다룬다. 기기 시간대의 영향을 받지 않는다.
export type PeriodKind = 'day' | 'week' | 'month' | 'quarter' | 'half' | 'year'
export interface Period { kind: PeriodKind; start: string; end: string }

export const KIND_LABEL: Record<PeriodKind, string> = {
  day: '일', week: '주', month: '월', quarter: '분기', half: '반기', year: '연',
}

const DAY = 86400000
const toMs = (d: string) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10))
const fromMs = (ms: number) => new Date(ms).toISOString().slice(0, 10)
const make = (y: number, m0: number, d: number) => fromMs(Date.UTC(y, m0, d))

export function seoulDate(at: Date | number | string): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date(at))
  const get = (t: string) => parts.find((p) => p.type === t)!.value
  return `${get('year')}-${get('month')}-${get('day')}`
}

export const addDays = (d: string, n: number) => fromMs(toMs(d) + n * DAY)
/** a부터 b까지 양 끝을 포함한 일수. b가 a보다 앞이면 0 */
export const daysInclusive = (a: string, b: string) => Math.max(0, Math.round((toMs(b) - toMs(a)) / DAY) + 1)
/** 월요일 0 ~ 일요일 6 */
export const weekday = (d: string) => (new Date(toMs(d)).getUTCDay() + 6) % 7
export const minDate = (a: string, b: string) => (a < b ? a : b)
export const maxDate = (a: string, b: string) => (a > b ? a : b)

export function eachDay(a: string, b: string): string[] {
  const out: string[] = []
  for (let d = a; d <= b; d = addDays(d, 1)) out.push(d)
  return out
}

const SPAN: Partial<Record<PeriodKind, number>> = { month: 1, quarter: 3, half: 6, year: 12 }

export function periodOf(kind: PeriodKind, date: string): Period {
  if (kind === 'day') return { kind, start: date, end: date }
  if (kind === 'week') {
    const start = addDays(date, -weekday(date))
    return { kind, start, end: addDays(start, 6) }
  }
  const span = SPAN[kind]!
  const y = +date.slice(0, 4)
  const first = Math.floor((+date.slice(5, 7) - 1) / span) * span
  return { kind, start: make(y, first, 1), end: make(y, first + span, 0) }
}

export const shiftPeriod = (p: Period, dir: 1 | -1): Period =>
  periodOf(p.kind, dir === 1 ? addDays(p.end, 1) : addDays(p.start, -1))

/** 기간 안의 월 목록 */
export function monthsIn(p: Period): Period[] {
  const out: Period[] = []
  for (let m = periodOf('month', p.start); m.start <= p.end; m = shiftPeriod(m, 1)) out.push(m)
  return out
}

/** 그 달에 속한 주. 주의 목요일이 속한 달을 기준으로 한다 */
export function weeksOfMonth(month: Period): Period[] {
  const out: Period[] = []
  for (let w = periodOf('week', month.start); w.start <= month.end; w = shiftPeriod(w, 1)) {
    const thu = addDays(w.start, 3)
    if (thu >= month.start && thu <= month.end) out.push(w)
  }
  return out
}

const md = (d: string) => `${+d.slice(5, 7)}월 ${+d.slice(8, 10)}일`
export const WEEKDAYS = ['월', '화', '수', '목', '금', '토', '일']
export const dayLabel = (d: string) => `${md(d)} (${WEEKDAYS[weekday(d)]})`

export function periodLabel(p: Period): string {
  const y = p.start.slice(0, 4)
  const m = +p.start.slice(5, 7)
  switch (p.kind) {
    case 'day': return dayLabel(p.start)
    case 'week': return `${md(p.start)} ~ ${md(p.end)}`
    case 'month': return `${y}년 ${m}월`
    case 'quarter': return `${y}년 ${(m + 2) / 3}분기`
    case 'half': return `${y}년 ${m === 1 ? '상' : '하'}반기`
    case 'year': return `${y}년`
  }
}
