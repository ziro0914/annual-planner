// 캘린더 일정이 목표에 해당하는지 판단한다. 위젯 스크립트가 아이폰 안에서 실행한다.
import { addDays, seoulDate } from './dates'
import type { Goal } from './types'

export interface CalendarRule { include: string[]; exclude: string[]; calendars: string[] }
export interface RawEvent { identifier: string; title: string; startDate: Date; endDate: Date; calendar: string }
export interface FoundEvent { goalId: string; ident: string; start: string; date: string; endsAt: string; title: string }

export const DRINK_WORDS = ['술약속', '술자리', '회식', '소주', '맥주', '와인', '한잔', '술']
const norm = (s: string) => s.normalize('NFC').toLowerCase().trim()
export const words = (s: string) => [...new Set(s.split(/[,\n]/).map((w) => w.trim()).filter(Boolean))]

/** 한 글자 단어는 제목 전체가 같을 때만 인정한다. '술'이 미술, 기술, 수술에 걸리지 않게 한다 */
export function matches(title: string, rule: CalendarRule): boolean {
  const t = norm(title)
  const hit = (w: string) => { const x = norm(w); return x.length === 1 ? t === x : x.length > 1 && t.includes(x) }
  return rule.include.some(hit) && !rule.exclude.some(hit)
}

export const syncRange = (now: number) => {
  const today = seoulDate(now)
  return { from: addDays(today, -60), to: addDays(today, 90) }
}

/** 목표별로 해당하는 일정만 고른다. 지정한 캘린더가 이 기기에 없는 목표는 건너뛴다 */
export function findEvents(goals: Goal[], events: RawEvent[], calendars: string[], range: { from: string; to: string }) {
  const have = new Set(calendars.map(norm))
  const ready = goals.filter((g) => g.calendar && !g.archived && g.calendar.include.length > 0
    && (g.calendar.calendars.length === 0 || g.calendar.calendars.some((c) => have.has(norm(c)))))
  const found: FoundEvent[] = []
  for (const g of ready) {
    const rule = g.calendar!
    const only = new Set(rule.calendars.map(norm))
    for (const e of events) {
      const date = seoulDate(e.startDate)
      if (date < range.from || date > range.to || (only.size && !only.has(norm(e.calendar))) || !matches(e.title, rule)) continue
      found.push({ goalId: g.id, ident: e.identifier, start: e.startDate.toISOString(), date, endsAt: e.endDate.toISOString(), title: e.title })
    }
  }
  return { goalIds: ready.map((g) => g.id), found }
}
