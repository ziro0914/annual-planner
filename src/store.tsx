import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { evaluate, overall, type Ctx } from './engine/evaluate'
import { periodOf, seoulDate } from './engine/dates'
import type { Data, Entry, Goal } from './engine/types'
import { SAMPLE_NOW, emptyData, sampleData, uid } from './sample'

const KEY = 'annual-planner:v1'
export const PREVIEW = import.meta.env.MODE === 'preview'

function load(): Data | null {
  try {
    const raw = localStorage.getItem(KEY)
    return raw ? parseBackup(raw) : null
  } catch { return null }
}

/** 백업 파일을 검사하며 읽는다. 문제가 있으면 예외를 던진다 */
export function parseBackup(raw: string): Data {
  const d = JSON.parse(raw) as Data
  if (d?.version !== 1 || ![d.goals, d.entries, d.rests].every(Array.isArray)) throw new Error('형식이 다름')
  const date = /^\d{4}-\d{2}-\d{2}$/
  const ids = new Set(d.goals.map((g) => g.id))
  if (d.goals.some((g) => typeof g.name !== 'string' || !date.test(g.start))) throw new Error('목표가 잘못됨')
  if (d.entries.some((e) => !ids.has(e.goalId) || !date.test(e.date) || !Number.isFinite(e.value))) throw new Error('기록이 잘못됨')
  const ctx = { data: d, now: Date.now() }
  for (const g of d.goals) { overall(ctx, g); evaluate(ctx, g, periodOf('month', g.start)) }
  return d
}

interface Store {
  ctx: Ctx
  data: Data
  today: string
  sample: boolean
  started: boolean
  saveFailed: boolean
  update: (fn: (d: Data) => Data, message?: string) => void
  begin: (d: Data) => void
  openSample: () => void
  closeSample: () => void
  toast: { text: string; undo: () => void } | null
}
const StoreContext = createContext<Store>(null!)
export const useStore = () => useContext(StoreContext)

export function StoreProvider({ children }: { children: ReactNode }) {
  const [real, setReal] = useState<Data | null>(() => (PREVIEW ? null : load()))
  const [sample, setSample] = useState<Data | null>(() => (PREVIEW ? sampleData() : null))
  const [clock, setClock] = useState(Date.now)
  const [toast, setToast] = useState<Store['toast']>(null)
  const [saveFailed, setSaveFailed] = useState(false)
  const timer = useRef(0)

  // 자정이 지나거나 다시 열었을 때 '오늘'을 갱신한다
  useEffect(() => {
    const tick = () => setClock(Date.now())
    const id = setInterval(tick, 30000)
    document.addEventListener('visibilitychange', tick)
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', tick) }
  }, [])
  useEffect(() => {
    if (!real || PREVIEW) return
    try { localStorage.setItem(KEY, JSON.stringify(real)); setSaveFailed(false) } catch { setSaveFailed(true) }
  }, [real])

  const value = useMemo<Store>(() => {
    const now = sample ? SAMPLE_NOW : clock
    const data = sample ?? real ?? emptyData()
    const set = (d: Data) => (sample ? setSample(d) : setReal(d))
    return {
      ctx: { data, now }, data, today: seoulDate(now), sample: !!sample, started: !!sample || !!real, saveFailed, toast,
      update(fn, message) {
        set(fn(data))
        clearTimeout(timer.current)
        setToast(message ? { text: message, undo: () => { set(data); setToast(null) } } : null)
        if (message) timer.current = window.setTimeout(() => setToast(null), 5000)
      },
      begin: (d) => { setSample(null); setReal(d) },
      openSample: () => { setToast(null); setSample(sampleData()) },
      closeSample: () => { setToast(null); setSample(null) },
    }
  }, [real, sample, clock, toast, saveFailed])
  return <StoreContext value={value}>{children}</StoreContext>
}

export const newEntry = (goal: Goal, date: string, value: number, note = ''): Entry =>
  ({ id: uid(), goalId: goal.id, date, value, note, source: 'manual', endsAt: null, excluded: false })
export const addEntry = (e: Entry) => (d: Data): Data => ({ ...d, entries: [...d.entries, e] })
export const putEntry = (e: Entry) => (d: Data): Data => ({ ...d, entries: d.entries.map((x) => (x.id === e.id ? e : x)) })
export const dropEntry = (id: string) => (d: Data): Data => ({ ...d, entries: d.entries.filter((x) => x.id !== id) })
export const putGoal = (g: Goal) => (d: Data): Data => ({
  ...d, goals: d.goals.some((x) => x.id === g.id) ? d.goals.map((x) => (x.id === g.id ? g : x)) : [...d.goals, g],
})
export const dropGoal = (id: string) => (d: Data): Data => ({
  ...d,
  goals: d.goals.filter((g) => g.id !== id).map((g) => (g.parentId === id ? { ...g, parentId: null } : g)),
  entries: d.entries.filter((e) => e.goalId !== id), rests: d.rests.filter((r) => r.goalId !== id),
})
export const toggleRest = (goalId: string, date: string) => (d: Data): Data => {
  const has = d.rests.some((r) => r.goalId === goalId && r.date === date)
  return { ...d, rests: has ? d.rests.filter((r) => !(r.goalId === goalId && r.date === date)) : [...d.rests, { goalId, date }] }
}
