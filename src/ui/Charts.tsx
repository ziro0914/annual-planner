import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { WEEKDAYS, addDays, dayLabel, daysInclusive, periodLabel, periodOf, weekday, type Period } from '../engine/dates'
import { breakdown, effective, evaluate, fmt, habitDays, measurePoints, todayOf, type Ctx, type HabitDay, type Result } from '../engine/evaluate'
import type { Goal } from '../engine/types'
import { MARK } from './Bits'

/** 한도: 칸을 채운다. 확정은 진하게, 예정은 빗금 */
export function LimitMeter({ r, unit }: { r: Result; unit: string }) {
  const { value, planned } = r
  const target = r.target ?? 0
  const text = `확정 ${fmt(value)}${unit}, 예정 ${fmt(planned)}${unit}, 한도 ${fmt(target)}${unit}`
  const size = Math.max(target, value + planned)
  if (size <= 12 && Number.isInteger(size) && Number.isInteger(value) && size > 0) {
    return (
      <div className="cells" role="img" aria-label={text} title={text}>
        {Array.from({ length: size }, (_, i) => (
          <i key={i} className={`${i < value ? 'sure' : i < value + planned ? 'plan' : ''} ${i >= target ? 'over' : ''}`} />
        ))}
      </div>
    )
  }
  const pct = (n: number) => `${size ? (n / size) * 100 : 0}%`
  return (
    <div className="bar" role="img" aria-label={text} title={text}>
      <i className={`fill ${value > target ? 'over' : ''}`} style={{ width: pct(value) }} />
      {planned > 0 && <i className="fill plan" style={{ width: pct(planned) }} />}
      {size > target && <b style={{ left: pct(target) }} />}
    </div>
  )
}

export function TotalBar({ r, unit }: { r: Result; unit: string }) {
  const target = r.target || 1
  const exp = r.expected ?? 0
  const show = r.status !== 'done' && r.status !== 'fail' && exp > 0
  const text = `${fmt(r.value)}${unit} / ${fmt(target)}${unit}${show ? `, 오늘까지 기대값 ${fmt(exp)}${unit}` : ''}`
  return (
    <div role="img" aria-label={text} title={text}>
      <div className="bar">
        <i className="fill" style={{ width: `${Math.min(100, (r.value / target) * 100)}%` }} />
        {show && <b style={{ left: `${Math.min(100, (exp / target) * 100)}%` }} />}
      </div>
      {show && <p className="cap">│ 눈금: 오늘까지 기대값 {fmt(exp)}{unit}</p>}
    </div>
  )
}

const STATE: Record<HabitDay['state'], string> = { done: '달성', miss: '못 함', rest: '쉬는 날', today: '오늘 아직', future: '예정', out: '기간 밖' }

/** 습관 달력. 한 달 이하는 달력 모양, 그보다 길면 주 단위 열 */
export function HabitMap({ ctx, goal, period }: { ctx: Ctx; goal: Goal; period: Period }) {
  const [tip, setTip] = useState('')
  const days = habitDays(ctx, goal, period.start, period.end)
  const today = todayOf(ctx)
  const long = period.kind !== 'month' && period.kind !== 'week'
  const pick = (e: PointerEvent<HTMLDivElement>) => {
    const d = days.find((x) => x.date === (e.target as HTMLElement).dataset.d)
    if (d) setTip(`${dayLabel(d.date)} · ${d.value ? `${fmt(d.value)}${goal.unit} · ` : ''}${STATE[d.state]}`)
  }
  // 긴 기간은 오늘이 보이도록 옆으로 밀어 둔다
  const scroller = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const box = scroller.current
    const now = box?.querySelector<HTMLElement>('.now')
    if (box && now) box.scrollLeft = now.offsetLeft - box.clientWidth + 48
  }, [period.start, period.kind])
  const done = days.filter((d) => d.state === 'done').length
  const months = long ? days.filter((d) => d.date.endsWith('-01')) : []
  const col = (date: string) => Math.floor((weekday(period.start) + daysInclusive(period.start, date) - 1) / 7) + 1
  return (
    <div>
      <div ref={scroller} className={long ? 'map-scroll' : ''}>
        <div className={long ? 'map long' : 'map'} role="img" onPointerOver={pick} onPointerDown={pick} onPointerLeave={() => setTip('')}
          aria-label={`${periodLabel(period)} ${done}일 달성`}
          style={long ? { gridTemplateColumns: `repeat(${col(period.end)}, minmax(${period.kind === 'year' ? 9 : 11}px, ${period.kind === 'year' ? 15 : 20}px))` } : undefined}>
          {long
            ? months.map((d) => <span key={d.date} className="m" style={{ gridRow: 1, gridColumn: `${col(d.date)} / span 3` }}>{+d.date.slice(5, 7)}월</span>)
            : WEEKDAYS.map((w) => <span key={w} className="m">{w}</span>)}
          {days.map((d, i) => (
            <i key={d.date} data-d={d.date} className={`${d.state} ${d.date === today ? 'now' : ''}`}
              style={long ? { gridRow: weekday(d.date) + 2, gridColumn: col(d.date) } : i === 0 ? { gridColumnStart: weekday(d.date) + 1 } : undefined}>
              {long ? null : +d.date.slice(8)}
            </i>
          ))}
        </div>
      </div>
      <p className="cap legend">{tip || <><i className="k done" />달성 <i className="k miss" />못 함 <i className="k rest" />쉬는 날</>}</p>
    </div>
  )
}

export function MeasureLine({ ctx, goal, until }: { ctx: Ctx; goal: Goal; until: string }) {
  const [hit, setHit] = useState<number | null>(null)
  const pts = measurePoints(ctx, goal).filter((p) => p.date <= until)
  if (!pts.length) return null
  const { from, to } = goal.measure!
  const W = 320, H = 120, L = 6, R = 50, T = 12, B = 20
  const first = goal.start
  const last = pts[pts.length - 1].date
  const span = Math.max(1, daysInclusive(first, last) - 1)
  const vals = [from, to, ...pts.map((p) => p.value)]
  const lo = Math.min(...vals), hi = Math.max(...vals)
  const x = (d: string) => L + ((daysInclusive(first, d) - 1) / span) * (W - L - R)
  const y = (v: number) => T + ((hi - v) / (hi - lo || 1)) * (H - T - B)
  const move = (e: PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect()
    const px = ((e.clientX - box.left) / box.width) * W
    let best = 0
    pts.forEach((p, i) => { if (Math.abs(x(p.date) - px) < Math.abs(x(pts[best].date) - px)) best = i })
    setHit(best)
  }
  const p = pts[hit ?? pts.length - 1]
  const near = Math.abs(y(p.value) - y(to)) < 14
  return (
    <div>
      <svg className="line" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`시작 ${fmt(from)}, 최근 ${fmt(pts[pts.length - 1].value)}, 목표 ${fmt(to)}${goal.unit}`}
        onPointerMove={move} onPointerDown={move} onPointerLeave={() => setHit(null)}>
        <line className="goal-line" x1={L} x2={W - R} y1={y(to)} y2={y(to)} />
        {!near && <text x={W - R + 6} y={y(to) + 4}>목표 {fmt(to)}</text>}
        {hit !== null && <line className="cross" x1={x(p.date)} x2={x(p.date)} y1={T} y2={H - B} />}
        <polyline points={[`${x(first)},${y(from)}`, ...pts.map((q) => `${x(q.date)},${y(q.value)}`)].join(' ')} />
        <circle cx={x(p.date)} cy={y(p.value)} r="5" />
        {hit === null && <text className="strong" x={x(p.date) + 9} y={y(p.value) + 4}>{fmt(p.value)}</text>}
        <text x={L} y={H - 4}>{+first.slice(5, 7)}월 {+first.slice(8)}일</text>
        <text x={W - R} y={H - 4} textAnchor="end">{+last.slice(5, 7)}월 {+last.slice(8)}일</text>
      </svg>
      <p className="cap">{hit !== null ? `${dayLabel(p.date)} · ${fmt(p.value)}${goal.unit}` : `시작 ${fmt(from)}${goal.unit} → 목표 ${fmt(to)}${goal.unit}`}</p>
    </div>
  )
}

/** 최근 12개월 막대 */
export function MonthBars({ ctx, goal }: { ctx: Ctx; goal: Goal }) {
  let m = periodOf('month', todayOf(ctx))
  const list: { m: Period; v: number }[] = []
  for (let i = 0; i < 12 && effective(goal, m); i++, m = periodOf('month', addDays(m.start, -1))) {
    list.unshift({ m, v: evaluate(ctx, goal, m)?.value ?? 0 })
  }
  if (list.length < 2) return null
  const max = Math.max(1, ...list.map((x) => x.v))
  return (
    <div className="bars">
      {list.map(({ m, v }) => (
        <div key={m.start} title={`${periodLabel(m)} ${fmt(v)}`}>
          <span>{fmt(v)}</span><i style={{ height: `${(v / max) * 72}px` }} /><small>{+m.start.slice(5, 7)}월</small>
        </div>
      ))}
    </div>
  )
}

/** 월별(또는 주별) 성공·실패 표 */
export function ResultTable({ ctx, goals, period }: { ctx: Ctx; goals: Goal[]; period: Period }) {
  const rows = goals.map((g) => ({ g, cells: breakdown(ctx, g, period) })).filter((r) => r.cells.length && r.cells.some((c) => c.result))
  if (!rows.length) return null
  const weekly = period.kind === 'month'
  return (
    <section className="card wide">
      <h3>{weekly ? '주별 결과' : '월별 결과'}</h3>
      <div className="table-scroll">
        <table>
          <thead><tr><th scope="col">목표</th>{rows[0].cells.map((c) => (
            <th scope="col" key={c.period.start}>{weekly ? `${+c.period.start.slice(5, 7)}/${+c.period.start.slice(8)}~` : `${+c.period.start.slice(5, 7)}월`}</th>
          ))}</tr></thead>
          <tbody>{rows.map(({ g, cells }) => (
            <tr key={g.id}><th scope="row">{g.name}</th>{cells.map(({ period: p, result: r }) => {
              const val = !r || r.label === '예정' ? '' : g.type === 'habit' ? (r.rate === null ? '' : `${Math.round(r.rate * 100)}%`) : fmt(r.value)
              return (
                <td key={p.start} title={r ? `${periodLabel(p)} ${r.label}` : ''}>
                  {r && r.status !== 'none' && <i className={`mark ${r.status}`} aria-label={r.label}>{MARK[r.status]}</i>}
                  <span>{val || (r?.status === 'none' || !r ? '·' : '')}</span>
                </td>
              )
            })}</tr>
          ))}</tbody>
        </table>
      </div>
      <p className="cap">✓ 성공 · ● 순항 · ! 주의 · ▲ 위험 · ✕ 실패</p>
    </section>
  )
}
