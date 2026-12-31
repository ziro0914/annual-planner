// 기기 간 동기화. 화면과 서버 종류에 의존하지 않는다.
// 바뀐 항목만 주고받고, 같은 항목을 두 기기에서 고치면 나중에 올라간 쪽이 남는다.
import type { Data, Entry, Goal, Rest } from './engine/types'

export type Kind = 'goal' | 'entry' | 'rest'
export interface Row { kind: Kind; id: string; body: unknown; deleted: boolean; rev: number }
export type OutRow = Omit<Row, 'rev'>
export interface Remote {
  /** rev가 after보다 큰 항목을 rev 순서로 최대 limit개 */
  pull(after: number, limit: number): Promise<Row[]>
  push(rows: OutRow[]): Promise<void>
}
export interface Meta { userId: string | null; rev: number; dirty: string[] }
export const emptyMeta = (): Meta => ({ userId: null, rev: 0, dirty: [] })

const PAGE = 500
/** 거의 동시에 저장된 항목을 놓치지 않도록 조금 겹쳐서 받는다 */
const OVERLAP = 50

const keyOf = (kind: Kind, id: string) => `${kind}/${id}`
const restId = (r: Rest) => `${r.goalId}:${r.date}`

export function flatten(d: Data | null): Map<string, object> {
  const m = new Map<string, object>()
  if (!d) return m
  for (const g of d.goals) m.set(keyOf('goal', g.id), g)
  for (const e of d.entries) m.set(keyOf('entry', e.id), e)
  for (const r of d.rests) m.set(keyOf('rest', restId(r)), r)
  return m
}

function stable(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stable).join()}]`
  if (v && typeof v === 'object') {
    return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${stable((v as Record<string, unknown>)[k])}`).join()}}`
  }
  return JSON.stringify(v) ?? 'null'
}

/** 두 상태 사이에서 바뀌거나 사라진 항목 */
export function changedKeys(prev: Data | null, next: Data | null): string[] {
  const a = flatten(prev), b = flatten(next)
  const out: string[] = []
  for (const [k, v] of b) if (a.get(k) !== v && (!a.has(k) || stable(a.get(k)) !== stable(v))) out.push(k)
  for (const k of a.keys()) if (!b.has(k)) out.push(k)
  return out
}

// id 뒤 8자리는 만든 시각이라 모든 기기에서 순서가 같다
const byAge = (a: { id: string }, b: { id: string }) => {
  const x = a.id.slice(-8) + a.id, y = b.id.slice(-8) + b.id
  return x < y ? -1 : x > y ? 1 : 0
}

/** 받은 항목을 합친다. 아직 올리지 않은 내 변경은 지킨다. 달라진 게 없으면 원래 객체를 돌려준다 */
export function merge(data: Data | null, rows: Row[], dirty: Set<string>): Data | null {
  const items = flatten(data)
  let changed = false
  for (const r of rows) {
    const k = keyOf(r.kind, r.id)
    if (dirty.has(k)) continue
    if (r.deleted) changed = items.delete(k) || changed
    else if (!items.has(k) || stable(items.get(k)) !== stable(r.body)) {
      items.set(k, r.body as object)
      changed = true
    }
  }
  if (!changed) return data
  const pick = <T,>(kind: Kind) => [...items].filter(([k]) => k.startsWith(`${kind}/`)).map(([, v]) => v as T)
  const goals = pick<Goal>('goal').sort(byAge)
  const ids = new Set(goals.map((g) => g.id))
  return {
    version: 1,
    goals,
    // 다른 기기에서 지운 목표의 기록은 버린다
    entries: pick<Entry>('entry').filter((e) => ids.has(e.goalId)).sort(byAge),
    rests: pick<Rest>('rest').filter((r) => ids.has(r.goalId)),
  }
}

/** before → after로 바뀐 항목만 before 상태로 되돌린다 */
export function revert(current: Data, before: Data, after: Data): Data {
  const old = flatten(before)
  const rows = changedKeys(before, after).map((k): Row => {
    const cut = k.indexOf('/')
    return { kind: k.slice(0, cut) as Kind, id: k.slice(cut + 1), body: old.get(k) ?? {}, deleted: !old.has(k), rev: 0 }
  })
  return merge(current, rows, new Set()) ?? current
}

export interface Local {
  get(): { data: Data | null; meta: Meta }
  set(data: Data | null, meta: Meta): void
}

/** 한 번 동기화한다: 받기 → 합치기 → 내 변경 올리기 */
export async function syncOnce(local: Local, remote: Remote): Promise<void> {
  const user = local.get().meta.userId
  const stale = () => local.get().meta.userId !== user
  let cursor = Math.max(0, local.get().meta.rev - OVERLAP)
  const rows: Row[] = []
  for (;;) {
    const page = await remote.pull(cursor, PAGE)
    rows.push(...page)
    if (page.length) cursor = page[page.length - 1].rev
    if (page.length < PAGE) break
  }
  if (stale()) return
  {
    const { data, meta } = local.get()
    local.set(merge(data, rows, new Set(meta.dirty)), { ...meta, rev: Math.max(meta.rev, cursor) })
  }
  const { data, meta } = local.get()
  const sent = flatten(data)
  const keys = meta.dirty
  for (let i = 0; i < keys.length; i += 200) {
    const batch = keys.slice(i, i + 200)
    await remote.push(batch.map((k) => {
      const cut = k.indexOf('/')
      const body = sent.get(k)
      return { kind: k.slice(0, cut) as Kind, id: k.slice(cut + 1), body: body ?? {}, deleted: !body }
    }))
    if (stale()) return
    // 올리는 동안 다시 바뀐 항목은 다음 차례에 올린다
    const now = local.get()
    const current = flatten(now.data)
    const done = new Set(batch.filter((k) => current.get(k) === sent.get(k)))
    local.set(now.data, { ...now.meta, dirty: now.meta.dirty.filter((k) => !done.has(k)) })
  }
}
