import { useState, type FormEvent } from 'react'
import { KIND_LABEL, type PeriodKind } from '../engine/dates'
import type { Goal, GoalType, History } from '../engine/types'
import { DRINK_WORDS, words } from '../engine/calendar'
import { blankGoal, defaultStart, uid } from '../sample'
import { putGoal, useStore } from '../store'
import { Sheet } from './Bits'

const TYPES: [GoalType, string, string][] = [
  ['habit', '습관', '매일 운동 10분'], ['limit', '이하', '술약속 월 4회까지'], ['total', '누적', '책 월 2권'],
  ['milestone', '프로젝트', '단계별로 완료'], ['measure', '수치', '기록 단축, 저축'],
]
const KINDS: PeriodKind[] = ['day', 'week', 'month', 'quarter', 'half', 'year']
const UNIT: Record<GoalType, string> = { habit: '분', limit: '회', total: '권', milestone: '단계', measure: '' }
const COUNTED = ['회', '권', '개', '편', '번', '곳', '명', '잔', '일', '단계']
const latest = (h: History) => [...h].sort((a, b) => (a.from < b.from ? -1 : 1)).at(-1)?.value

/** 값이 바뀌었으면 이력에 추가한다 */
function push(h: History, value: number, from: string, start: string): History {
  if (!h.length) return [{ from: start, value }]
  if (latest(h) === value) return h
  return [...h.filter((x) => x.from < from), { from, value }]
}

export function GoalForm({ goal, onClose }: { goal?: Goal; onClose: () => void }) {
  const { data, ctx, today, update } = useStore()
  const [g, setG] = useState<Goal>(() => goal ?? blankGoal(defaultStart(ctx.now)))
  const set = (over: Partial<Goal>) => setG((x) => ({ ...x, ...over }))
  const [rules, setRules] = useState<Partial<Record<PeriodKind, string>>>(() =>
    goal ? Object.fromEntries(goal.rules.map((r) => [r.period, String(latest(r.targets))])) : { month: '' })
  const [min, setMin] = useState(String(goal?.habit ? latest(goal.habit.min) : 10))
  const [perWeek, setPerWeek] = useState(goal?.habit?.daysPerWeek ?? 7)
  const [rate, setRate] = useState(String(Math.round((goal?.habit?.successRate ?? 0.8) * 100)))
  const [steps, setSteps] = useState(goal?.steps.length ? goal.steps : [{ id: uid(), title: '', doneOn: null }])
  const [mFrom, setFrom] = useState(goal?.measure ? String(goal.measure.from) : '')
  const [mTo, setTo] = useState(goal?.measure ? String(goal.measure.to) : '')
  const [cal, setCal] = useState(goal?.calendar ? { include: goal.calendar.include.join(', '), exclude: goal.calendar.exclude.join(', '), calendars: goal.calendar.calendars.join(', ') } : null)
  const [from, setFromDate] = useState(today)
  const [error, setError] = useState('')

  const changed = !!goal && today > goal.start && (goal.type === 'habit'
    ? String(latest(goal.habit!.min)) !== min
    : goal.rules.some((r) => rules[r.period] !== undefined && rules[r.period] !== String(latest(r.targets))))
  const pickType = (type: GoalType) => set({ type, unit: UNIT[type], integer: type === 'limit' || type === 'total' || type === 'milestone', oncePerDay: type === 'limit' })

  // 자기 자신과 자기 하위 목표는 상위로 고를 수 없다
  const isBelow = (id: string | null): boolean => !!id && (id === g.id || isBelow(data.goals.find((x) => x.id === id)?.parentId ?? null))
  const parents = data.goals.filter((x) => !x.archived && !isBelow(x.id))

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const out: Goal = { ...g, name: g.name.trim(), icon: g.icon.trim() || '⭐️', unit: g.unit.trim(), rules: [], habit: null, steps: [], measure: null, calendar: null }
    const at = changed ? from : g.start
    if (!out.name) return setError('이름을 적어 주세요.')
    if (out.end && out.end < out.start) return setError('종료일이 시작일보다 빨라요.')
    if (g.type === 'limit' || g.type === 'total') {
      for (const k of KINDS) {
        const raw = rules[k]
        if (raw === undefined) continue
        const v = Number(raw)
        if (!raw.trim() || !Number.isFinite(v) || v < 0 || (g.type === 'total' && v === 0)) return setError(`${KIND_LABEL[k]} 목표값을 확인해 주세요.`)
        out.rules.push({ period: k, targets: push(goal?.rules.find((r) => r.period === k)?.targets ?? [], v, at, g.start) })
      }
      if (!out.rules.length) return setError('기간을 하나 이상 골라 주세요.')
      if (cal) {
        out.calendar = { include: words(cal.include), exclude: words(cal.exclude), calendars: words(cal.calendars) }
        if (!out.calendar.include.length) return setError('캘린더에서 찾을 단어를 하나 이상 적어 주세요.')
      }
    } else if (g.type === 'habit') {
      const v = Number(min), s = Number(rate)
      if (!(v > 0)) return setError('하루 최소량은 0보다 커야 해요.')
      if (!(s >= 1 && s <= 100)) return setError('성공 기준은 1~100%로 적어 주세요.')
      out.habit = { min: push(goal?.habit?.min ?? [], v, at, g.start), daysPerWeek: perWeek, successRate: s / 100 }
    } else if (g.type === 'milestone') {
      out.steps = steps.map((s) => ({ ...s, title: s.title.trim() })).filter((s) => s.title)
      if (!out.steps.length) return setError('단계를 하나 이상 적어 주세요.')
    } else {
      const a = Number(mFrom), b = Number(mTo)
      if (!mFrom.trim() || !mTo.trim() || !Number.isFinite(a) || !Number.isFinite(b)) return setError('시작값과 목표값을 적어 주세요.')
      if (a === b) return setError('시작값과 목표값이 같으면 진행률을 계산할 수 없어요.')
      out.measure = { from: a, to: b }
    }
    // 연동을 끄면 앞으로의 일정은 빼고, 지나간 기록은 남긴다
    const stopped = !!goal?.calendar && !out.calendar
    update((d) => {
      const next = putGoal(out)(d)
      return stopped ? { ...next, entries: next.entries.filter((x) => !(x.goalId === out.id && x.source === 'calendar' && x.date > today)) } : next
    }, goal ? '수정했어요' : '목표를 추가했어요')
    onClose()
  }

  return (
    <Sheet title={goal ? '목표 수정' : '새 목표'} onClose={onClose}>
      <form className="form" onSubmit={submit} noValidate>
        {!goal && (
          <fieldset className="types"><legend>어떤 목표인가요?</legend>
            {TYPES.map(([t, n, ex]) => <button type="button" key={t} aria-pressed={g.type === t} onClick={() => pickType(t)}><b>{n}</b><small>{ex}</small></button>)}
          </fieldset>
        )}
        <div className="two"><label className="narrow">아이콘<input value={g.icon} maxLength={8} onChange={(e) => set({ icon: e.target.value })} /></label>
          <label>이름<input value={g.name} maxLength={40} onChange={(e) => set({ name: e.target.value })} /></label></div>
        {g.type !== 'milestone' && <label>단위<input value={g.unit} maxLength={8} placeholder="회, 권, 분, 만원" onChange={(e) => set({ unit: e.target.value, integer: g.type !== 'measure' && g.type !== 'habit' && COUNTED.includes(e.target.value.trim()) })} /></label>}

        {(g.type === 'limit' || g.type === 'total') && (
          <fieldset><legend>기간별 {g.type === 'limit' ? '한도' : '목표'} (여러 개 가능)</legend>
            {KINDS.map((k) => {
              const on = rules[k] !== undefined
              return (
                <div key={k} className="rule">
                  <label className="tick"><input type="checkbox" checked={on} onChange={() => setRules((r) => { const c = { ...r }; on ? delete c[k] : (c[k] = ''); return c })} />{KIND_LABEL[k]}</label>
                  {on && <span><input type="number" inputMode="decimal" min="0" step="any" aria-label={`${KIND_LABEL[k]} 목표값`} value={rules[k]} onChange={(e) => setRules((r) => ({ ...r, [k]: e.target.value }))} />{g.unit} {g.type === 'limit' ? '이하' : '이상'}</span>}
                </div>
              )
            })}
            <label className="tick"><input type="checkbox" checked={g.oncePerDay} onChange={(e) => set({ oncePerDay: e.target.checked })} />같은 날 여러 번이어도 1회로 세기</label>
            <label className="tick"><input type="checkbox" checked={!!cal} onChange={() => setCal(cal ? null : { include: g.name.trim(), exclude: '', calendars: '' })} />캘린더 일정을 자동으로 세기</label>
            {cal && <>
              <label>제목에 이 단어가 있으면 세기<textarea rows={2} value={cal.include} placeholder="회식, 술약속" onChange={(e) => setCal({ ...cal, include: e.target.value })} /><small>쉼표로 나눠 적어요. 한 글자 단어는 제목이 똑같을 때만 세요.</small></label>
              <button type="button" className="btn" onClick={() => setCal({ ...cal, include: words(`${cal.include},${DRINK_WORDS.join()}`).join(', ') })}>술자리 단어 넣기</button>
              <label>이 단어가 있으면 빼기 (선택)<input value={cal.exclude} onChange={(e) => setCal({ ...cal, exclude: e.target.value })} /></label>
              <label>캘린더 이름 (선택)<input value={cal.calendars} placeholder="비워 두면 모든 캘린더" onChange={(e) => setCal({ ...cal, calendars: e.target.value })} /></label>
              <small>설정에서 아이폰 위젯을 연결해야 세기 시작해요.</small>
            </>}
          </fieldset>
        )}
        {g.type === 'habit' && (
          <>
            <label>하루 최소량 ({g.unit})<input type="number" inputMode="decimal" step="any" value={min} onChange={(e) => setMin(e.target.value)} /></label>
            <div className="two">
              <label>횟수<select value={perWeek} onChange={(e) => setPerWeek(+e.target.value)}><option value={7}>매일</option>{[6, 5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>주 {n}일</option>)}</select></label>
              <label>성공 기준 (%)<input type="number" inputMode="numeric" value={rate} onChange={(e) => setRate(e.target.value)} /></label>
            </div>
          </>
        )}
        {changed && <label>바뀐 목표값을 적용할 날짜<input type="date" value={from} min={goal!.start} onChange={(e) => e.target.value && setFromDate(e.target.value)} /><small>이 날짜 전에 끝난 기간의 결과는 그대로예요.</small></label>}
        {g.type === 'milestone' && (
          <fieldset><legend>단계</legend>
            {steps.map((s, i) => (
              <div key={s.id} className="step-edit"><input aria-label={`${i + 1}단계`} placeholder={`${i + 1}단계`} value={s.title} onChange={(e) => setSteps(steps.map((x) => (x.id === s.id ? { ...x, title: e.target.value } : x)))} />
                <button type="button" className="btn quiet" aria-label={`${i + 1}단계 빼기`} onClick={() => setSteps(steps.filter((x) => x.id !== s.id))}>빼기</button></div>
            ))}
            <button type="button" className="btn" onClick={() => setSteps([...steps, { id: uid(), title: '', doneOn: null }])}>단계 추가</button>
          </fieldset>
        )}
        {g.type === 'measure' && <div className="two">
          <label>시작값<input type="number" inputMode="decimal" step="any" value={mFrom} onChange={(e) => setFrom(e.target.value)} /></label>
          <label>목표값<input type="number" inputMode="decimal" step="any" value={mTo} onChange={(e) => setTo(e.target.value)} /></label></div>}

        <div className="two">
          <label>시작일<input type="date" required value={g.start} onChange={(e) => e.target.value && set({ start: e.target.value })} /></label>
          <label>종료일 (선택)<input type="date" value={g.end ?? ''} onChange={(e) => set({ end: e.target.value || null })} /></label>
        </div>
        <fieldset><legend>색</legend><div className="colors">{[1, 2, 3, 4, 5, 6, 7, 8].map((c) => <button type="button" key={c} className={`c${c}`} aria-label={`색 ${c}`} aria-pressed={g.color === c} onClick={() => set({ color: c })} />)}</div></fieldset>
        <div className="two">
          <label>분류 (선택)<input value={g.category} maxLength={20} placeholder="건강, 성장" onChange={(e) => set({ category: e.target.value })} /></label>
          <label>상위 목표 (선택)<select value={g.parentId ?? ''} onChange={(e) => set({ parentId: e.target.value || null })}><option value="">없음</option>{parents.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
        </div>
        <label>메모 (선택)<textarea rows={2} value={g.memo} onChange={(e) => set({ memo: e.target.value })} /></label>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="btn primary">{goal ? '저장' : '목표 추가'}</button>
      </form>
    </Sheet>
  )
}
