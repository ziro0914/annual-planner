import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { Result, Status } from '../engine/evaluate'
import type { Goal } from '../engine/types'

export const MARK: Record<Status, string> = { done: '✓', ok: '●', warn: '!', risk: '▲', fail: '✕', none: '–' }

export const Badge = ({ r }: { r: Pick<Result, 'status' | 'label'> }) => (
  <span className={`badge ${r.status}`}><i aria-hidden="true">{MARK[r.status]}</i>{r.label}</span>
)

export const Icon = ({ goal }: { goal: Goal }) => <span className="g-icon" aria-hidden="true">{goal.icon}</span>

export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { ref.current?.showModal() }, [])
  return (
    <dialog ref={ref} className="sheet" aria-label={title} onCancel={(e) => { e.preventDefault(); onClose() }}
      onMouseDown={(e) => { if (e.target === ref.current) onClose() }}>
      <div className="sheet-in">
        <header><h2>{title}</h2><button className="btn quiet" onClick={onClose}>닫기</button></header>
        {children}
      </div>
    </dialog>
  )
}

/** 한 번 더 눌러야 실행되는 버튼 */
export function ConfirmButton({ label, ask, onConfirm }: { label: string; ask: string; onConfirm: () => void }) {
  const [armed, setArmed] = useState(false)
  useEffect(() => { if (armed) { const t = setTimeout(() => setArmed(false), 4000); return () => clearTimeout(t) } }, [armed])
  return <button type="button" className="btn danger" onClick={() => (armed ? onConfirm() : setArmed(true))}>{armed ? ask : label}</button>
}

export function Tabs<T extends string>({ value, options, onChange, label }: {
  value: T; options: [T, string][]; onChange: (v: T) => void; label: string
}) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {options.map(([v, t]) => <button key={v} aria-pressed={v === value} onClick={() => onChange(v)}>{t}</button>)}
    </div>
  )
}
