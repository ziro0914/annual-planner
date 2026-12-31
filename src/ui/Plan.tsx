import { useState } from 'react'
import { KIND_LABEL, dayLabel, periodOf } from '../engine/dates'
import { childProgress, evaluate, isPlanned, fmt, overall, targetFor } from '../engine/evaluate'
import type { Entry, Goal } from '../engine/types'
import { dropGoal, putEntry, putGoal, useStore } from '../store'
import { Badge, ConfirmButton, Icon } from './Bits'
import { MonthBars } from './Charts'
import { GoalBody } from './Dashboard'
import { EntrySheet } from './Entry'
import { GoalForm } from './GoalForm'

export function describe(g: Goal, today: string): string {
  const v = (h: { from: string; value: number }[]) => fmt(targetFor(h, periodOf('day', today), today))
  if (g.type === 'habit') return `${g.habit!.daysPerWeek === 7 ? '매일' : `주 ${g.habit!.daysPerWeek}일`} ${v(g.habit!.min)}${g.unit}`
  if (g.type === 'milestone') return `${g.steps.length}단계${g.end ? `, ${dayLabel(g.end)}까지` : ''}`
  if (g.type === 'measure') return `${fmt(g.measure!.from)} → ${fmt(g.measure!.to)}${g.unit}`
  return g.rules.map((r) => `${KIND_LABEL[r.period]} ${v(r.targets)}${g.unit}`).join(' · ') + (g.type === 'limit' ? ' 이하' : ' 이상')
}

export function Plan({ open }: { open: (g: Goal) => void }) {
  const { ctx, data, today } = useStore()
  const [adding, setAdding] = useState(false)
  const live = data.goals.filter((g) => !g.archived)
  const ids = new Set(live.map((g) => g.id))
  const Node = ({ g }: { g: Goal }) => {
    const r = overall(ctx, g)
    const kids = live.filter((x) => x.parentId === g.id)
    const cp = childProgress(ctx, g)
    return (
      <li>
        <button className={`plan-row c${g.color}`} onClick={() => open(g)}>
          <Icon goal={g} /><span><b>{g.name}</b><small>{describe(g, today)}{cp.total > 0 && ` · 하위 목표 ${cp.total}개 중 ${cp.done}개 달성`}</small></span>{r && <Badge r={r} />}
        </button>
        {kids.length > 0 && <ul>{kids.map((k) => <Node key={k.id} g={k} />)}</ul>}
      </li>
    )
  }
  const archived = data.goals.filter((g) => g.archived)
  return (
    <div className="page narrow-page">
      <header className="page-head"><h1>계획</h1><button className="btn primary" onClick={() => setAdding(true)}>목표 추가</button></header>
      {live.length === 0 && <p className="empty">아직 목표가 없어요. ‘목표 추가’를 눌러 시작해 보세요.</p>}
      <ul className="tree">{live.filter((g) => !g.parentId || !ids.has(g.parentId)).map((g) => <Node key={g.id} g={g} />)}</ul>
      {archived.length > 0 && <details><summary>보관한 목표 {archived.length}개</summary><ul className="tree">{archived.map((g) => <li key={g.id}><button className="plan-row" onClick={() => open(g)}><Icon goal={g} /><span><b>{g.name}</b></span></button></li>)}</ul></details>}
      {adding && <GoalForm onClose={() => setAdding(false)} />}
    </div>
  )
}

export function Detail({ goal, back }: { goal: Goal; back: () => void }) {
  const { ctx, data, today, update } = useStore()
  const [edit, setEdit] = useState(false)
  const [entry, setEntry] = useState<Entry | 'new' | null>(null)
  const [limit, setLimit] = useState(20)
  const list = data.entries.filter((e) => e.goalId === goal.id).sort((a, b) => (a.date < b.date ? 1 : -1))
  const month = periodOf('month', today)
  const now = evaluate(ctx, goal, month)
  const others = goal.type === 'milestone' || goal.type === 'measure' ? [] : (['week', 'quarter', 'half', 'year'] as const)
    .map((k) => ({ k, r: evaluate(ctx, goal, periodOf(k, today)) })).filter((x) => x.r && (goal.type === 'habit' || x.r.target !== null))
  return (
    <div className={`page narrow-page c${goal.color}`}>
      <button className="btn quiet back" onClick={back}>‹ 돌아가기</button>
      <header className="page-head"><div><h1><Icon goal={goal} /> {goal.name}</h1><p>{describe(goal, today)}</p></div>
        <div className="btns">{goal.type !== 'milestone' && today >= goal.start && <button className="btn primary" onClick={() => setEntry('new')}>기록</button>}<button className="btn" onClick={() => setEdit(true)}>수정</button></div></header>
      {goal.memo && <p className="memo">{goal.memo}</p>}
      {now ? (
        <section className="card"><header><h3>{goal.type === 'milestone' || goal.type === 'measure' ? '진행 상황' : '이번 달'}</h3><Badge r={now} /></header>
          {goal.type === 'milestone' ? (
            <div className="form">{goal.steps.map((s) => <label key={s.id} className="tick"><input type="checkbox" checked={!!s.doneOn}
              onChange={() => update(putGoal({ ...goal, steps: goal.steps.map((x) => (x.id === s.id ? { ...x, doneOn: x.doneOn ? null : today } : x)) }))} />{s.title}{s.doneOn && <small>{dayLabel(s.doneOn)}</small>}</label>)}</div>
          ) : <GoalBody goal={goal} r={now} p={month} />}
        </section>
      ) : <p className="empty">{today < goal.start ? `${dayLabel(goal.start)}부터 시작해요.` : '끝난 목표예요.'}</p>}
      {others.length > 0 && <section className="card"><h3>다른 기간</h3>{others.map(({ k, r }) => <div key={k} className="other"><span>{{ week: '이번 주', quarter: '이번 분기', half: '이번 반기', year: '올해' }[k]}</span><em>{goal.type === 'habit' ? (r!.rate === null ? '–' : `${Math.round(r!.rate * 100)}%`) : `${fmt(r!.value)} / ${fmt(r!.target!)}${goal.unit}`}</em><Badge r={r!} /></div>)}</section>}
      {goal.type !== 'milestone' && goal.type !== 'measure' && list.length > 0 && <section className="card"><h3>월별 추이 ({goal.type === 'habit' ? '달성일' : goal.unit})</h3><MonthBars ctx={ctx} goal={goal} /></section>}
      {goal.type !== 'milestone' && (
        <section className="card"><h3>기록 {list.length}건</h3>
          {list.length === 0 && <p className="cap">아직 기록이 없어요.</p>}
          <ul className="log">{list.slice(0, limit).map((e) => (
            <li key={e.id} className={e.excluded ? 'off' : ''}>
              <button onClick={() => setEntry(e)} disabled={e.source === 'calendar'}><b>{dayLabel(e.date)}</b><span>{fmt(e.value)}{goal.unit}</span><small>{[isPlanned(e, ctx.now) ? '예정' : '', e.source === 'calendar' ? '캘린더' : '', e.note].filter(Boolean).join(' · ')}</small></button>
              {e.source === 'calendar' && <button className="btn quiet" onClick={() => update(putEntry({ ...e, excluded: !e.excluded }))}>{e.excluded ? '다시 포함' : '제외'}</button>}
            </li>
          ))}</ul>
          {list.length > limit && <button className="btn" onClick={() => setLimit(limit + 50)}>더 보기</button>}
        </section>
      )}
      <div className="btns end">
        <button className="btn" onClick={() => update(putGoal({ ...goal, archived: !goal.archived }), goal.archived ? '다시 진행해요' : '보관했어요')}>{goal.archived ? '보관 해제' : '보관'}</button>
        <ConfirmButton label="목표 삭제" ask="기록까지 모두 삭제" onConfirm={() => { update(dropGoal(goal.id), '삭제했어요'); back() }} />
      </div>
      {edit && <GoalForm goal={goal} onClose={() => setEdit(false)} />}
      {entry && <EntrySheet goal={goal} date={today} entry={entry === 'new' ? undefined : entry} onClose={() => setEntry(null)} />}
    </div>
  )
}
