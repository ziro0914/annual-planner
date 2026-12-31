import type { CalendarRule } from './calendar'
import type { PeriodKind } from './dates'

export type GoalType = 'limit' | 'habit' | 'total' | 'milestone' | 'measure'
/** 목표값 변경 이력. from 날짜부터 value를 적용한다 */
export type History = { from: string; value: number }[]
export interface Rule { period: PeriodKind; targets: History }
export interface Step { id: string; title: string; doneOn: string | null }

export interface Goal {
  id: string
  type: GoalType
  name: string
  icon: string
  color: number // 색 번호 1~8
  category: string
  unit: string
  start: string
  end: string | null
  memo: string
  parentId: string | null
  archived: boolean
  /** 소수점 없이 세는 단위인지 */
  integer: boolean
  /** 같은 날 여러 건을 1회로 셀지 */
  oncePerDay: boolean
  rules: Rule[] // limit, total
  habit: { min: History; daysPerWeek: number; successRate: number } | null
  steps: Step[] // milestone
  measure: { from: number; to: number } | null
  /** 아이폰 캘린더에서 자동으로 셀 일정. 예전에 만든 목표에는 없을 수 있다 */
  calendar?: CalendarRule | null
}

export interface Entry {
  id: string
  goalId: string
  date: string
  value: number
  note: string
  source: 'manual' | 'calendar'
  /** 캘린더 일정이 끝나는 시각(ISO). 아직 안 끝났으면 예정으로 본다 */
  endsAt: string | null
  excluded: boolean
}

export interface Rest { goalId: string; date: string }

export interface Data { version: 1; goals: Goal[]; entries: Entry[]; rests: Rest[] }
