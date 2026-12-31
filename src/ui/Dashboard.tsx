import { useState } from 'react'
import { addDays, daysInclusive, eachDay, minDate, monthsIn, periodLabel, periodOf, shiftPeriod, type Period, type PeriodKind } from '../engine/dates'
import { evaluate, fmt, needsAttention, streak, type Result, type Status } from '../engine/evaluate'
import type { Goal } from '../engine/types'
import { useStore } from '../store'
import { Badge, Icon, MARK, Tabs } from './Bits'
import { HabitMap, LimitMeter, MeasureLine, ResultTable, TotalBar } from './Charts'

type Kind = Exclude<PeriodKind, 'day'>

/** 기간이 얼마나 지났는지 보여주는 띠 */
function Ribbon({ p, today }: { p: Period; today: string }) {
  const parts = p.kind === 'week' || p.kind === 'month' ? eachDay(p.start, p.end).map((d) => ({ start: d, end: d })) : monthsIn(p)
  const total = daysInclusive(p.start, p.end)
  const past = daysInclusive(p.start, minDate(p.end, addDays(today, -1)))
  const inside = today >= p.start && today <= p.end
  return (
    <div className="ribbon">
      <div className="ribbon-track" aria-hidden="true">
        {parts.map((m) => {
          const len = daysInclusive(m.start, m.end)
          const f = daysInclusive(m.start, minDate(m.end, addDays(today, -1))) / len
          return <i key={m.start} style={{ flexGrow: len }} className={m.start <= today && today <= m.end ? 'now' : ''}><b style={{ width: `${f * 100}%` }} /></i>
        })}
      </div>
      <p>{inside ? <>{total}일 중 {past}일 지남 · <strong>{total - past}일 남음</strong></> : today > p.end ? '끝난 기간이에요' : '아직 시작 전이에요'}</p>
    </div>
  )
}

export function GoalBody({ goal, r, p }: { goal: Goal; r: Result; p: Period }) {
  const { ctx, today } = useStore()
  if (goal.type === 'limit' || goal.type === 'total') {
    return (
      <>
        <p className="big">{fmt(r.value)}<small>{r.target !== null && ` / ${fmt(r.target)}`}{goal.unit}</small>
          {r.planned > 0 && <small className="plan-note">예정 {fmt(r.planned)}{goal.unit}</small>}</p>
        {r.target !== null && (goal.type === 'limit' ? <LimitMeter r={r} unit={goal.unit} /> : <TotalBar r={r} unit={goal.unit} />)}
        {r.target === null && <p className="cap">이 기간에는 정한 목표가 없어서 합계만 보여줘요.</p>}
      </>
    )
  }
  if (goal.type === 'habit') {
    const st = streak(ctx, goal)
    return (
      <>
        <p className="big">{r.rate === null ? '–' : `${Math.round(r.rate * 100)}%`}
          <small>{fmt(r.value)}일 달성</small>{st.count > 0 && today <= p.end && <small>연속 {st.count}{st.unit}</small>}</p>
        <HabitMap ctx={ctx} goal={goal} period={p} />
      </>
    )
  }
  if (goal.type === 'milestone') {
    return (
      <>
        <p className="big">{r.value}<small> / {goal.steps.length}단계</small></p>
        <ul className="steps">{goal.steps.map((s) => <li key={s.id} className={s.doneOn ? 'on' : ''}><i aria-hidden="true">{s.doneOn ? '✓' : ''}</i>{s.title}</li>)}</ul>
      </>
    )
  }
  return (
    <>
      <p className="big">{r.label === '아직 기록 없음' ? '–' : fmt(r.value)}<small>{goal.unit}</small>
        {r.rate !== null && <small>목표까지 {Math.max(0, Math.min(100, Math.round(r.rate * 100)))}% 진행</small>}</p>
      <MeasureLine ctx={ctx} goal={goal} until={minDate(p.end, today)} />
    </>
  )
}

const TILES: [Status, string][] = [['done', '달성'], ['ok', '순항'], ['warn', '주의'], ['risk', '위험'], ['fail', '실패']]

export function Dashboard({ open }: { open: (g: Goal) => void }) {
  const { ctx, data, today } = useStore()
  const [p, setP] = useState<Period>(() => periodOf('month', today))
  const current = periodOf(p.kind, today)
  const list = data.goals.filter((g) => !g.archived)
    .map((goal) => ({ goal, result: evaluate(ctx, goal, p) }))
    .filter((x): x is { goal: Goal; result: Result } => x.result !== null)
  const attention = needsAttention(list)
  return (
    <div className="page">
      <header className="page-head">
        <div className="pager">
          <button className="btn quiet" aria-label="이전 기간" onClick={() => setP(shiftPeriod(p, -1))}>‹</button>
          <h1>{periodLabel(p)}</h1>
          <button className="btn quiet" aria-label="다음 기간" onClick={() => setP(shiftPeriod(p, 1))}>›</button>
          {p.start !== current.start && <button className="btn" onClick={() => setP(current)}>지금</button>}
        </div>
        <Tabs<Kind> label="기간" value={p.kind as Kind}
          onChange={(k) => setP(periodOf(k, today >= p.start && today <= p.end ? today : p.start))}
          options={[['week', '주'], ['month', '월'], ['quarter', '분기'], ['half', '반기'], ['year', '연']]} />
      </header>
      <Ribbon p={p} today={today} />
      {list.length === 0 ? <p className="empty">이 기간에 진행하는 목표가 없어요.</p> : (
        <>
          <div className="tiles">
            {TILES.map(([s, t]) => <div key={s} className={s}><span><i className={`mark ${s}`} aria-hidden="true">{MARK[s]}</i>{t}</span><b>{list.filter((x) => x.result.status === s).length}</b></div>)}
          </div>
          {attention.length > 0 && (
            <section className="attention"><h2>지금 신경 쓸 것</h2>
              {attention.map(({ goal, result }) => (
                <button key={goal.id} onClick={() => open(goal)}><Icon goal={goal} /><b>{goal.name}</b><span>{result.note}</span><Badge r={result} /></button>
              ))}
            </section>
          )}
          <div className="cards">
            {list.map(({ goal, result }) => (
              <section key={goal.id} className={`card c${goal.color}`}>
                <header><button className="link" onClick={() => open(goal)}><Icon goal={goal} />{goal.name}</button><Badge r={result} /></header>
                <GoalBody goal={goal} r={result} p={p} />
              </section>
            ))}
            <ResultTable ctx={ctx} goals={list.map((x) => x.goal)} period={p} />
          </div>
        </>
      )}
    </div>
  )
}
