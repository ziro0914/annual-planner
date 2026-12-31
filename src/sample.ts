import { addDays, eachDay, seoulDate } from './engine/dates'
import { DRINK_WORDS } from './engine/calendar'
import type { Data, Entry, Goal } from './engine/types'

let lastId = 0
/** 앞은 무작위, 뒤 8자리는 만든 시각. 뒤 8자리로 만든 순서를 알 수 있다 */
export const uid = () => {
  lastId = Math.max(lastId + 1, Date.now())
  return Math.random().toString(36).slice(2, 10) + lastId.toString(36).padStart(8, '0')
}
export const emptyData = (): Data => ({ version: 1, goals: [], entries: [], rests: [] })

export const blankGoal = (start: string): Goal => ({
  id: uid(), type: 'habit', name: '', icon: '⭐️', color: 1, category: '', unit: '분', start, end: null, memo: '',
  parentId: null, archived: false, integer: false, oncePerDay: false, rules: [],
  habit: { min: [{ from: start, value: 10 }], daysPerWeek: 7, successRate: 0.8 }, steps: [], measure: null, calendar: null,
})

const rule = (period: Goal['rules'][number]['period'], value: number, from: string) => ({ period, targets: [{ from, value }] })

export function exampleGoals(start: string): Goal[] {
  const b = blankGoal(start)
  return [
    { ...b, id: uid(), name: '운동 10분', icon: '🏃', color: 1, category: '건강' },
    { ...b, id: uid(), type: 'limit', name: '술약속', icon: '🍺', color: 2, category: '건강', unit: '회', integer: true, oncePerDay: true, habit: null,
      calendar: { include: DRINK_WORDS, exclude: [], calendars: [] },
      rules: [rule('week', 1, start), rule('month', 4, start), rule('year', 40, start)] },
    { ...b, id: uid(), type: 'total', name: '책 읽기', icon: '📚', color: 3, category: '성장', unit: '권', integer: true, habit: null,
      rules: [rule('month', 2, start), rule('year', 24, start)] },
  ]
}

/** 12월에는 새해 첫날부터, 그 밖에는 오늘부터 시작한다 */
export function defaultStart(now: number): string {
  const t = seoulDate(now)
  return t.slice(5, 7) === '12' ? `${+t.slice(0, 4) + 1}-01-01` : t
}

export const SAMPLE_NOW = new Date('2027-07-20T14:00:00+09:00').getTime()

/** 둘러보기용 샘플. 실제 기록이 아니다 */
export function sampleData(): Data {
  const S = '2027-01-01'
  const today = '2027-07-20'
  const [run, drink, book] = exampleGoals(S)
  const race: Goal = {
    ...blankGoal(S), name: '하프 마라톤 완주', icon: '🏅', color: 7, category: '건강', type: 'milestone', unit: '단계', integer: true, habit: null,
    end: '2027-10-31',
    steps: [['5km 쉬지 않고 뛰기', '2027-03-14'], ['10km 완주', '2027-05-22'], ['대회 신청', '2027-06-30'], ['15km 완주', null], ['하프 완주', null]]
      .map(([title, doneOn]) => ({ id: uid(), title: title!, doneOn })),
  }
  const pace: Goal = {
    ...blankGoal(S), name: '5km 기록 줄이기', icon: '⏱️', color: 5, category: '건강', type: 'measure', unit: '분', habit: null,
    measure: { from: 34, to: 27 }, end: '2027-12-31', parentId: race.id,
  }
  const eng: Goal = {
    ...blankGoal(S), name: '영어 회화', icon: '💬', color: 4, category: '성장', unit: '분',
    habit: { min: [{ from: S, value: 20 }], daysPerWeek: 3, successRate: 0.8 },
  }
  run.parentId = race.id
  const entries: Entry[] = []
  const add = (g: Goal, date: string, value: number, note = '', source: Entry['source'] = 'manual') =>
    entries.push({ id: uid(), goalId: g.id, date, value, note, source, endsAt: source === 'calendar' ? `${date}T22:00:00+09:00` : null, excluded: false })
  let seed = 7
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
  for (const d of eachDay(S, addDays(today, -1))) {
    if (rnd() < (d.slice(5, 7) === '04' ? 0.66 : 0.89)) add(run, d, 10 + Math.floor(rnd() * 5) * 5)
    if (rnd() < 0.44) add(eng, d, 20)
  }
  const drinks = ['01-09', '01-15', '01-28', '02-05', '02-11', '02-19', '02-26', '03-05', '03-18', '03-26', '04-02', '04-08', '04-16', '04-22', '04-30',
    '05-07', '05-13', '05-21', '05-28', '06-04', '06-17', '06-25', '07-02', '07-08', '07-16', '07-23', '07-30']
  drinks.forEach((d, i) => add(drink, `2027-${d}`, 1, ['팀 회식', '동창 술약속', '맥주 한잔'][i % 3], 'calendar'))
  for (const d of ['01-12', '01-27', '02-10', '02-25', '03-20', '04-09', '04-28', '05-11', '05-30', '06-13', '06-28', '07-11']) add(book, `2027-${d}`, 1)
  ;[['01-10', 33.5], ['02-07', 32.8], ['03-14', 31.9], ['04-18', 31.6], ['05-16', 30.7], ['06-20', 30.1], ['07-11', 29.6]].forEach(([d, v]) => add(pace, `2027-${d}`, v as number))
  return { version: 1, goals: [run, drink, book, eng, race, pace], entries, rests: [{ goalId: run.id, date: '2027-05-05' }, { goalId: run.id, date: '2027-05-06' }] }
}
