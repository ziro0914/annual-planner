import { useState } from 'react'
import { addDays, dayLabel, periodOf } from '../engine/dates'
import { evaluate, fmt, habitDays, streak, targetFor, tally } from '../engine/evaluate'
import type { Goal } from '../engine/types'
import { addEntry, newEntry, putGoal, toggleRest, useStore } from '../store'
import { Badge, Icon, Tabs } from './Bits'
import { LimitMeter } from './Charts'
import { EntrySheet } from './Entry'

const NOW_LABEL = { day: '오늘', week: '이번 주', month: '이번 달', quarter: '이번 분기', half: '이번 반기', year: '올해' }
const ORDER = ['day', 'week', 'month', 'quarter', 'half', 'year'] as const

export function Today({ open }: { open: (g: Goal) => void }) {
  const { ctx, data, today, update } = useStore()
  const [which, setWhich] = useState<'today' | 'yesterday'>('today')
  const [entry, setEntry] = useState<Goal | null>(null)
  const date = which === 'today' ? today : addDays(today, -1)
  const all = data.goals.filter((g) => !g.archived && !(g.end && g.end < date))
  const live = all.filter((g) => g.start <= date)
  const soon = all.filter((g) => g.start > today)
  const of = (t: Goal['type']) => live.filter((g) => g.type === t)
  const habits = of('habit')
  const states = new Map(habits.map((g) => [g.id, habitDays(ctx, g, date, date)[0]]))
  const doneCount = habits.filter((g) => states.get(g.id)!.state === 'done').length

  const toggle = (g: Goal) => {
    if (states.get(g.id)!.state === 'done') {
      update((d) => ({ ...d, entries: d.entries.filter((e) => !(e.goalId === g.id && e.date === date)) }), `${g.name} 기록을 지웠어요`)
    } else {
      const need = targetFor(g.habit!.min, periodOf('day', date), date) - states.get(g.id)!.value
      update(addEntry(newEntry(g, date, need)), `${g.name} 완료`)
    }
  }

  return (
    <div className="page">
      <header className="page-head">
        <div><h1>{dayLabel(date)}</h1>
          {habits.length > 0 && <p>습관 {habits.length}개 중 <strong>{doneCount}개</strong> 완료</p>}</div>
        <Tabs label="날짜" value={which} onChange={setWhich} options={[['yesterday', '어제'], ['today', '오늘']]} />
      </header>
      {data.goals.length === 0 && <p className="empty">아직 목표가 없어요. 계획 탭에서 첫 목표를 추가해 보세요.</p>}
      <div className="today-grid">
        {habits.length > 0 && (
          <section className="group"><h2>습관</h2>
            {habits.map((g) => {
              const s = states.get(g.id)!
              const st = streak(ctx, g)
              const min = targetFor(g.habit!.min, periodOf('day', date), date)
              return (
                <div key={g.id} className={`row c${g.color}`}>
                  <button className={`check ${s.state === 'done' ? 'on' : ''}`} aria-pressed={s.state === 'done'} aria-label={`${g.name} 완료`} onClick={() => toggle(g)}>✓</button>
                  <button className="row-main" onClick={() => open(g)}>
                    <b><Icon goal={g} />{g.name}</b>
                    <small>{s.state === 'rest' ? '쉬는 날' : `${fmt(s.value)} / ${fmt(min)}${g.unit}`}{st.count > 0 && ` · 연속 ${st.count}${st.unit}`}</small>
                  </button>
                  {s.state !== 'done' && <button className="btn quiet" onClick={() => update(toggleRest(g.id, date))}>{s.state === 'rest' ? '쉬기 취소' : '쉬기'}</button>}
                  <button className="btn" onClick={() => setEntry(g)}>입력</button>
                </div>
              )
            })}
          </section>
        )}
        {of('limit').length > 0 && (
          <section className="group"><h2>한도</h2>
            {of('limit').map((g) => (
              <div key={g.id} className={`row tall c${g.color}`}>
                <div className="row-top">
                  <button className="row-main" onClick={() => open(g)}><b><Icon goal={g} />{g.name}</b></button>
                  <button className="btn" onClick={() => setEntry(g)}>기록</button>
                </div>
                {ORDER.filter((k) => g.rules.some((r) => r.period === k)).map((k) => {
                  const r = evaluate(ctx, g, periodOf(k, date))!
                  return (
                    <div key={k} className="limit-line">
                      <span>{which === 'today' ? NOW_LABEL[k] : { ...NOW_LABEL, day: '어제' }[k]}</span>
                      <LimitMeter r={r} unit={g.unit} />
                      <em>{fmt(r.value)}{r.planned > 0 && `+${fmt(r.planned)}`} / {fmt(r.target!)}</em>
                      <Badge r={r} />
                    </div>
                  )
                })}
              </div>
            ))}
          </section>
        )}
        {of('total').length + of('measure').length + of('milestone').length > 0 && (
          <section className="group"><h2>쌓아가기</h2>
            {of('total').map((g) => {
              const k = ORDER.find((x) => g.rules.some((r) => r.period === x))!
              const r = evaluate(ctx, g, periodOf(k, date))!
              return (
                <div key={g.id} className={`row c${g.color}`}>
                  <button className="row-main" onClick={() => open(g)}>
                    <b><Icon goal={g} />{g.name}</b><small>{NOW_LABEL[k]} {fmt(r.value)} / {fmt(r.target!)}{g.unit}{tally(ctx, g, date, date).value > 0 && ` · ${which === 'today' ? '오늘' : '어제'} 기록함`}</small>
                  </button>
                  <button className="btn" onClick={() => update(addEntry(newEntry(g, date, 1)), `${g.name} +1${g.unit}`)}>+1</button>
                  <button className="btn" onClick={() => setEntry(g)}>입력</button>
                </div>
              )
            })}
            {of('milestone').map((g) => {
              const next = g.steps.find((s) => !s.doneOn)
              return (
                <div key={g.id} className={`row c${g.color}`}>
                  <button className="row-main" onClick={() => open(g)}>
                    <b><Icon goal={g} />{g.name}</b><small>{next ? `다음 단계: ${next.title}` : '모든 단계 완료'}</small>
                  </button>
                  {next && <button className="btn" onClick={() => update(putGoal({ ...g, steps: g.steps.map((s) => (s.id === next.id ? { ...s, doneOn: date } : s)) }), `‘${next.title}’ 완료`)}>완료</button>}
                </div>
              )
            })}
            {of('measure').map((g) => {
              const r = evaluate(ctx, g, periodOf('day', date))!
              return (
                <div key={g.id} className={`row c${g.color}`}>
                  <button className="row-main" onClick={() => open(g)}>
                    <b><Icon goal={g} />{g.name}</b><small>{r.label === '아직 기록 없음' ? r.label : `지금 ${fmt(r.value)}${g.unit}`} · 목표 {fmt(g.measure!.to)}{g.unit}</small>
                  </button>
                  <button className="btn" onClick={() => setEntry(g)}>입력</button>
                </div>
              )
            })}
          </section>
        )}
        {soon.length > 0 && (
          <section className="group"><h2>곧 시작</h2>
            {soon.map((g) => <div key={g.id} className={`row c${g.color}`}><button className="row-main" onClick={() => open(g)}><b><Icon goal={g} />{g.name}</b><small>{dayLabel(g.start)}부터</small></button></div>)}
          </section>
        )}
      </div>
      {entry && <EntrySheet goal={entry} date={date} onClose={() => setEntry(null)} />}
    </div>
  )
}
