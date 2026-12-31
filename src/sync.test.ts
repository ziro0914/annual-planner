import { describe, expect, it } from 'vitest'
import type { Data, Entry } from './engine/types'
import { blankGoal, emptyData, uid } from './sample'
import { changedKeys, emptyMeta, flatten, revert, syncOnce, type Local, type Meta, type Remote, type Row } from './sync'

/** 순번을 매기는 가짜 서버 */
function server() {
  const rows = new Map<string, Row>()
  let rev = 0
  let down = false
  const remote: Remote = {
    async pull(after, limit) {
      if (down) throw new Error('offline')
      return structuredClone([...rows.values()].filter((r) => r.rev > after).sort((a, b) => a.rev - b.rev).slice(0, limit))
    },
    async push(list) {
      if (down) throw new Error('offline')
      for (const r of structuredClone(list)) rows.set(`${r.kind}/${r.id}`, { ...r, rev: ++rev })
    },
  }
  return { remote, rows, setDown: (v: boolean) => { down = v } }
}
function device(remote: Remote, data: Data | null = null) {
  let s: { data: Data | null; meta: Meta } = { data, meta: { ...emptyMeta(), userId: 'me', dirty: changedKeys(null, data) } }
  const local: Local = { get: () => s, set: (d, m) => { s = { data: d, meta: m } } }
  return {
    local,
    get data() { return s.data! },
    get pending() { return s.meta.dirty.length },
    edit(fn: (d: Data) => Data) {
      const next = fn(s.data ?? emptyData())
      s = { data: next, meta: { ...s.meta, dirty: [...new Set([...s.meta.dirty, ...changedKeys(s.data, next)])] } }
    },
    sync: () => syncOnce(local, remote),
  }
}
const goal = { ...blankGoal('2027-01-01'), name: '운동' }
const entry = (date: string, value = 10): Entry => ({ id: uid(), goalId: goal.id, date, value, note: '', source: 'manual', endsAt: null, excluded: false })
const start = (): Data => ({ ...emptyData(), goals: [goal] })

describe('동기화', () => {
  it('한 기기의 기록이 다른 기기에 나타난다', async () => {
    const s = server(), a = device(s.remote, start()), b = device(s.remote)
    a.edit((d) => ({ ...d, entries: [entry('2027-01-01')] }))
    await a.sync(); await b.sync()
    expect(b.data).toEqual(a.data)
    expect(a.pending).toBe(0)
  })
  it('두 기기가 동시에 한 서로 다른 기록은 모두 남는다', async () => {
    const s = server(), a = device(s.remote, start()), b = device(s.remote)
    await a.sync(); await b.sync()
    a.edit((d) => ({ ...d, entries: [...d.entries, entry('2027-01-02')] }))
    b.edit((d) => ({ ...d, entries: [...d.entries, entry('2027-01-03')] }))
    await a.sync(); await b.sync(); await a.sync()
    expect(a.data.entries).toHaveLength(2)
    expect(a.data).toEqual(b.data)
  })
  it('오프라인에서 한 기록은 연결되면 올라간다', async () => {
    const s = server(), a = device(s.remote, start()), b = device(s.remote)
    await a.sync(); s.setDown(true)
    a.edit((d) => ({ ...d, entries: [entry('2027-01-02')] }))
    await expect(a.sync()).rejects.toThrow()
    expect(a.data.entries).toHaveLength(1)
    s.setDown(false); await a.sync(); await b.sync()
    expect(b.data.entries).toHaveLength(1)
  })
  it('삭제도 전달되고 되살아나지 않는다', async () => {
    const s = server(), a = device(s.remote, start()), b = device(s.remote)
    a.edit((d) => ({ ...d, entries: [entry('2027-01-02')], rests: [{ goalId: goal.id, date: '2027-01-03' }] }))
    await a.sync(); await b.sync()
    a.edit(() => emptyData())
    await a.sync(); await b.sync(); await b.sync(); await a.sync()
    expect(b.data).toEqual(emptyData())
    expect(a.data).toEqual(emptyData())
  })
  it('다른 기기에서 지운 목표에 남긴 기록은 화면을 망가뜨리지 않는다', async () => {
    const s = server(), a = device(s.remote, start()), b = device(s.remote)
    await a.sync(); await b.sync()
    a.edit(() => emptyData()); await a.sync()
    b.edit((d) => ({ ...d, entries: [entry('2027-01-02')] }))
    await b.sync(); await a.sync()
    expect(a.data.entries).toEqual([])
    expect(b.data.entries).toEqual([])
  })
  it('올리는 사이 또 바꾼 값도 잃지 않는다', async () => {
    const s = server(), a = device(s.remote, start()), b = device(s.remote)
    const slow: Remote = { ...s.remote, async push(r) { await s.remote.push(r); a.edit((d) => ({ ...d, goals: [{ ...d.goals[0], name: '달리기' }] })) } }
    await syncOnce(a.local, slow)
    expect(a.pending).toBe(1)
    await a.sync(); await b.sync()
    expect(b.data.goals[0].name).toBe('달리기')
  })
  it('기록이 많아도 모두 받는다', async () => {
    const s = server(), a = device(s.remote, start()), b = device(s.remote)
    a.edit((d) => ({ ...d, entries: Array.from({ length: 1234 }, () => entry('2027-01-02')) }))
    await a.sync(); await b.sync()
    expect(b.data).toEqual(a.data)
  })
  it('되돌리기는 그사이 들어온 다른 기록을 건드리지 않는다', () => {
    const mine = entry('2027-01-02'), other = entry('2027-01-03')
    const before = start(), after = { ...before, entries: [mine] }
    const now = revert({ ...after, entries: [mine, other] }, before, after)
    expect(now.entries).toEqual([other])
    expect(flatten(revert(emptyData(), before, emptyData())).size).toBe(1)
  })
})
