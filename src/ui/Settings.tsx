import { useState, type ChangeEvent } from 'react'
import type { Data } from '../engine/types'
import { PREVIEW, parseBackup, useStore } from '../store'

function save(name: string, text: string, type: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([text], { type }))
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
// 엑셀이 수식으로 실행하지 않도록 앞에 '를 붙인다
const cell = (v: unknown) => {
  const s = typeof v === 'number' ? String(v) : String(v ?? '').replace(/^[=+\-@\t\r]/, "'$&")
  return `"${s.replaceAll('"', '""')}"`
}

export function Settings() {
  const { data, today, sample, update, openSample } = useStore()
  const [incoming, setIncoming] = useState<Data | null>(null)
  const [msg, setMsg] = useState('')
  const read = async (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0]
    e.target.value = ''
    if (!f) return
    try { setIncoming(parseBackup(await f.text())); setMsg('') } catch { setIncoming(null); setMsg('이 파일은 연간 계획표 백업이 아니거나 손상됐어요. 기존 기록은 그대로예요.') }
  }
  const csv = () => {
    const names = new Map(data.goals.map((g) => [g.id, g]))
    const rows = data.entries.map((e) => [e.date, names.get(e.goalId)?.name, e.value, names.get(e.goalId)?.unit, e.note, e.source === 'calendar' ? '캘린더' : '직접', e.excluded ? '제외' : ''])
    save(`연간계획표-기록-${today}.csv`, '\ufeff' + [['날짜', '목표', '값', '단위', '메모', '출처', '제외'], ...rows].map((r) => r.map(cell).join(',')).join('\r\n'), 'text/csv')
  }
  return (
    <div className="page narrow-page">
      <header className="page-head"><h1>설정</h1></header>
      {PREVIEW && <section className="card"><h3>미리보기</h3><p>샘플 화면이라 백업과 저장은 쓸 수 없어요.</p></section>}
      {!PREVIEW && <section className="card"><h3>백업</h3>
        <p>지금은 이 기기의 브라우저에만 저장돼요. 다른 기기와는 아직 이어지지 않으니 가끔 백업해 두세요.</p>
        <div className="btns"><button className="btn" onClick={() => save(`연간계획표-백업-${today}.json`, JSON.stringify(data, null, 2), 'application/json')}>백업 저장</button>
          <button className="btn" onClick={csv}>기록 CSV 저장</button>
          <label className="btn">백업 불러오기<input type="file" accept=".json,application/json" hidden onChange={read} /></label></div>
        {msg && <p className="error" role="alert">{msg}</p>}
        {incoming && <div className="confirm"><p>목표 {incoming.goals.length}개, 기록 {incoming.entries.length}건이 들어 있어요. 불러오면 지금 내용을 모두 바꿔요.</p>
          <div className="btns"><button className="btn primary" onClick={() => { update(() => incoming, '백업을 불러왔어요'); setIncoming(null) }}>바꾸기</button><button className="btn" onClick={() => setIncoming(null)}>취소</button></div></div>}
      </section>}
      {!sample && <section className="card"><h3>샘플 보기</h3><p>기록이 쌓이면 어떻게 보이는지 확인할 수 있어요. 내 기록은 바뀌지 않아요.</p><button className="btn" onClick={openSample}>샘플 열기</button></section>}
      <section className="card"><h3>준비 중</h3><p>기기 간 동기화, 캘린더 연동, 아이폰 위젯, 회고는 다음 단계에서 추가해요.</p></section>
    </div>
  )
}
