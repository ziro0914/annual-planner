import { useState, type FormEvent } from 'react'
import type { Entry, Goal } from '../engine/types'
import { addEntry, dropEntry, newEntry, putEntry, useStore } from '../store'
import { ConfirmButton, Sheet } from './Bits'

export function EntrySheet({ goal, date, entry, onClose }: { goal: Goal; date: string; entry?: Entry; onClose: () => void }) {
  const { update, today } = useStore()
  const isMeasure = goal.type === 'measure'
  const [day, setDay] = useState(entry?.date ?? (date < goal.start ? goal.start : date))
  const [value, setValue] = useState(String(entry?.value ?? (goal.type === 'habit' ? goal.habit!.min.at(-1)!.value : isMeasure ? '' : 1)))
  const [note, setNote] = useState(entry?.note ?? '')
  const maxDay = goal.type === 'limit' ? goal.end ?? undefined : goal.end && goal.end < today ? goal.end : today
  const submit = (e: FormEvent) => {
    e.preventDefault()
    const v = Number(value)
    if (!value.trim() || !Number.isFinite(v) || (!isMeasure && v <= 0)) return
    update(entry ? putEntry({ ...entry, date: day, value: v, note }) : addEntry(newEntry(goal, day, v, note)), '기록했어요')
    onClose()
  }
  return (
    <Sheet title={`${goal.name} ${entry ? '기록 수정' : '기록'}`} onClose={onClose}>
      <form className="form" onSubmit={submit}>
        <label>날짜<input type="date" required value={day} min={goal.start} max={maxDay} onChange={(e) => setDay(e.target.value)} /></label>
        <label>{isMeasure ? '현재 값' : '양'} ({goal.unit})
          <input type="number" inputMode="decimal" required step={goal.integer ? 1 : 'any'} min={isMeasure ? undefined : goal.integer ? 1 : 0.01}
            value={value} onChange={(e) => setValue(e.target.value)} /></label>
        <label>메모 (선택)<input value={note} maxLength={100} onChange={(e) => setNote(e.target.value)} /></label>
        {goal.type === 'limit' && <p className="cap">앞으로의 날짜를 고르면 ‘예정’으로 집계돼요.</p>}
        <button className="btn primary">저장</button>
        {entry && <ConfirmButton label="기록 삭제" ask="한 번 더 누르면 삭제" onConfirm={() => { update(dropEntry(entry.id), '기록을 삭제했어요'); onClose() }} />}
      </form>
    </Sheet>
  )
}
