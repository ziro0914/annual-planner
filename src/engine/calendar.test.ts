import { expect, it } from 'vitest'
import { blankGoal } from '../sample'
import { DRINK_WORDS, findEvents, matches, type RawEvent } from './calendar'

const rule = { include: DRINK_WORDS, exclude: ['회식비'], calendars: [] as string[] }
it.each([['팀 회식', true], ['술', true], ['맥주 한잔', true], ['미술관', false], ['기술 미팅', false], ['수술 예약', false], ['예술의전당', false], ['회식비 정산', false]])(
  '%s → %s', (title, want) => expect(matches(title, rule)).toBe(want))
it('맥에서 쓴 풀어쓴 한글도 찾는다', () => expect(matches('회식'.normalize('NFD'), rule)).toBe(true))
it('캘린더 이름과 기간을 지키고, 없는 캘린더를 고른 목표는 건너뛴다', () => {
  const ev = (d: string, calendar: string): RawEvent => ({ identifier: 'x', title: '회식', startDate: new Date(d), endDate: new Date(d), calendar })
  const a = { ...blankGoal('2027-01-01'), id: 'a', calendar: { ...rule, calendars: ['개인'] } }
  const b = { ...a, id: 'b', calendar: { ...rule, calendars: ['없음'] } }
  const range = { from: '2027-01-01', to: '2027-02-01' }
  const r = findEvents([a, b], [ev('2027-01-05T10:00:00Z', '개인'), ev('2027-01-05T10:00:00Z', '회사'), ev('2026-12-31T14:59:00Z', '개인'), ev('2026-12-31T15:00:00Z', '개인')], ['개인', '회사'], range)
  expect(r.goalIds).toEqual(['a'])
  expect(r.found.map((x) => x.date)).toEqual(['2027-01-05', '2027-01-01'])
})
