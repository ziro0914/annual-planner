import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { evaluate, overall, type Ctx } from './engine/evaluate'
import { periodOf, seoulDate } from './engine/dates'
import type { Data, Entry, Goal } from './engine/types'
import { remoteFor, supabase } from './remote'
import { changedKeys, emptyMeta, revert, syncOnce, type Meta } from './sync'
import { SAMPLE_NOW, emptyData, sampleData, uid } from './sample'

const KEY = 'annual-planner:v1'
const META = 'annual-planner:sync'
export const PREVIEW = import.meta.env.MODE === 'preview'

function load(): Data | null {
  if (PREVIEW) return null
  let raw: string | null = null
  try {
    raw = localStorage.getItem(KEY)
    return raw ? parseBackup(raw) : null
  } catch {
    // 읽지 못한 원본은 덮어쓰지 않고 따로 남긴다
    try { if (raw) localStorage.setItem(`${KEY}:broken`, raw) } catch { /* 저장소를 쓸 수 없음 */ }
    return null
  }
}
function loadMeta(): Meta {
  try { return { ...emptyMeta(), ...JSON.parse(localStorage.getItem(META) ?? '{}') } } catch { return emptyMeta() }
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

export type SyncState = 'local' | 'signedOut' | 'syncing' | 'ok' | 'offline' | 'error'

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
  sync: { state: SyncState; pending: number; ready: boolean; email: string; now: () => void; signOut: () => Promise<void> }
}
const StoreContext = createContext<Store>(null!)
export const useStore = () => useContext(StoreContext)

export function StoreProvider({ children }: { children: ReactNode }) {
  const [real, setRealState] = useState<Data | null>(load)
  const [meta, setMetaState] = useState<Meta>(loadMeta)
  const local = useRef({ data: real, meta })
  const [sample, setSample] = useState<Data | null>(() => (PREVIEW ? sampleData() : null))
  const [clock, setClock] = useState(Date.now)
  const [toast, setToast] = useState<Store['toast']>(null)
  const [saveFailed, setSaveFailed] = useState(false)
  const timer = useRef(0)
  const [user, setUser] = useState<{ id: string; email: string } | null | undefined>(supabase ? undefined : null)
  const [state, setState] = useState<SyncState>(supabase ? 'syncing' : 'local')
  const [ready, setReady] = useState(false)
  const busy = useRef(false)
  const again = useRef(false)
  const soon = useRef(0)

  // 메모리와 브라우저 저장소를 함께 바꾼다. 변경 목록을 먼저 저장해 중간에 꺼져도 잃지 않는다
  const commit = useCallback((data: Data | null, next: Meta) => {
    const old = local.current
    local.current = { data, meta: next }
    setRealState(data)
    setMetaState(next)
    if (PREVIEW) return
    try {
      localStorage.setItem(META, JSON.stringify(next))
      if (data !== old.data) data ? localStorage.setItem(KEY, JSON.stringify(data)) : localStorage.removeItem(KEY)
      setSaveFailed(false)
    } catch { setSaveFailed(true) }
  }, [])

  const run = useCallback(async () => {
    if (!supabase || !local.current.meta.userId) return
    if (busy.current) { again.current = true; return }
    busy.current = true
    setState('syncing')
    try {
      do {
        again.current = false
        await syncOnce({ get: () => local.current, set: commit }, remoteFor(supabase))
      } while (again.current)
      setState('ok')
      setReady(true)
    } catch (e) {
      console.warn('동기화 실패', e)
      setState(navigator.onLine ? 'error' : 'offline')
    } finally { busy.current = false }
  }, [commit])

  const setReal = useCallback((next: Data) => {
    const { data, meta: m } = local.current
    commit(next, supabase ? { ...m, dirty: [...new Set([...m.dirty, ...changedKeys(data, next)])] } : m)
    clearTimeout(soon.current)
    soon.current = window.setTimeout(run, 800)
  }, [commit, run])

  // 로그인 상태. 이 콜백 안에서는 supabase를 다시 부르지 않는다
  useEffect(() => {
    if (!supabase) return
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser((u) => (session ? (u?.id === session.user.id ? u : { id: session.user.id, email: session.user.email ?? '' }) : null))
    })
    return () => data.subscription.unsubscribe()
  }, [])
  useEffect(() => {
    if (user === undefined) return
    if (!user) { setState(supabase ? 'signedOut' : 'local'); setReady(false); return }
    const { data, meta: m } = local.current
    if (m.userId !== user.id) {
      // 로그인 전에 쓰던 기록은 올리고, 다른 계정의 기록은 이 기기에서 치운다
      if (m.userId === null) commit(data, { userId: user.id, rev: 0, dirty: changedKeys(null, data) })
      else commit(null, { ...emptyMeta(), userId: user.id })
    }
    run()
    const go = () => { if (document.visibilityState === 'visible') run() }
    const id = setInterval(go, 60000)
    document.addEventListener('visibilitychange', go)
    window.addEventListener('online', go)
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', go); window.removeEventListener('online', go) }
  }, [user, commit, run])

  // 같은 브라우저의 다른 탭에서 바꾼 내용을 따라간다
  useEffect(() => {
    const follow = (e: StorageEvent) => {
      if (PREVIEW || (e.key !== KEY && e.key !== META)) return
      local.current = { data: load(), meta: loadMeta() }
      setRealState(local.current.data)
      setMetaState(local.current.meta)
    }
    window.addEventListener('storage', follow)
    return () => window.removeEventListener('storage', follow)
  }, [])
  // 자정이 지나거나 다시 열었을 때 '오늘'을 갱신한다
  useEffect(() => {
    const tick = () => setClock(Date.now())
    const id = setInterval(tick, 30000)
    document.addEventListener('visibilitychange', tick)
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', tick) }
  }, [])

  const value = useMemo<Store>(() => {
    const now = sample ? SAMPLE_NOW : clock
    const data = sample ?? real ?? emptyData()
    const set = (d: Data) => (sample ? setSample(d) : setReal(d))
    return {
      ctx: { data, now }, data, today: seoulDate(now), sample: !!sample, started: !!sample || !!real, saveFailed, toast,
      update(fn, message) {
        const before = sample ?? local.current.data ?? emptyData()
        const after = fn(before)
        set(after)
        clearTimeout(timer.current)
        const undo = () => {
          // 그사이 동기화로 들어온 내용은 두고, 이번에 바꾼 항목만 되돌린다
          if (sample) setSample(before)
          else setReal(revert(local.current.data ?? emptyData(), before, after))
          setToast(null)
        }
        setToast(message ? { text: message, undo } : null)
        if (message) timer.current = window.setTimeout(() => setToast(null), 5000)
      },
      begin: (d) => { setSample(null); setReal(d) },
      openSample: () => { setToast(null); setSample(sampleData()) },
      closeSample: () => { setToast(null); setSample(null) },
      sync: {
        state, pending: meta.dirty.length, ready: user === null || ready || !!real, email: user?.email ?? '', now: run,
        async signOut() {
          await supabase?.auth.signOut({ scope: 'local' })
          setToast(null)
          commit(null, emptyMeta())
        },
      },
    }
  }, [real, sample, clock, toast, saveFailed, state, ready, user, meta, run, commit, setReal])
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
