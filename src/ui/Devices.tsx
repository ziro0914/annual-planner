import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../remote'
import { ConfirmButton } from './Bits'

interface Device { id: string; name: string; created_at: string; seen_at: string | null }
const when = (iso: string) => new Intl.DateTimeFormat('ko-KR', { month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(iso))

function Copy({ text, label }: { text: string; label: string }) {
  const [state, setState] = useState<'' | 'ok' | 'fail'>('')
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); setState('ok') } catch { setState('fail') }
    setTimeout(() => setState(''), 3000)
  }
  return <button className="btn" disabled={!text} onClick={copy}>{state === 'ok' ? '복사했어요' : state === 'fail' ? '복사하지 못했어요' : label}</button>
}

export function Devices() {
  const [list, setList] = useState<Device[] | null>(null)
  const [script, setScript] = useState('')
  const [code, setCode] = useState('')
  const [error, setError] = useState('')
  const load = useCallback(async () => {
    const { data, error } = await supabase!.from('devices').select('id,name,created_at,seen_at').order('created_at')
    if (error) setError('위젯 정보를 불러오지 못했어요.')
    else { setList(data); setError('') }
  }, [])
  useEffect(() => {
    load()
    // 아이폰은 버튼을 누른 순간에만 복사할 수 있어서 미리 받아 둔다
    fetch('./widget.js', { cache: 'no-cache' }).then((r) => (r.ok ? r.text() : Promise.reject())).then(setScript).catch(() => setError('위젯 스크립트를 불러오지 못했어요.'))
  }, [load])
  const create = async () => {
    const { data, error } = await supabase!.rpc('device_create', { p_name: `아이폰 ${(list?.length ?? 0) + 1}` })
    if (error) return setError(error.message.includes('too_many') ? '연결은 10개까지 만들 수 있어요. 안 쓰는 연결을 끊어 주세요.' : '연결 코드를 만들지 못했어요.')
    setCode(data as string)
    load()
  }
  const remove = async (id: string) => {
    const { error } = await supabase!.from('devices').delete().eq('id', id)
    if (error) setError('연결을 끊지 못했어요.')
    else { setCode(''); load() }
  }
  return (
    <section className="card"><h3>아이폰 위젯과 캘린더</h3>
      <ol className="guide">
        <li>아이폰 App Store에서 <b>Scriptable</b>을 설치해요.</li>
        <li><span>아래 버튼으로 스크립트를 복사해요. Scriptable에서 <b>+</b>를 눌러 붙여넣고, 이름을 ‘연간 계획표’로 바꿔요.</span><Copy text={script} label="스크립트 복사" /></li>
        <li><span>연결 코드를 만들어 복사해요. 코드는 지금 한 번만 보여요.</span>
          {code ? <><code>{code}</code><Copy text={code} label="연결 코드 복사" /></> : <button className="btn" onClick={create}>연결 코드 만들기</button>}</li>
        <li>Scriptable에서 스크립트를 실행해 코드를 붙여넣고, 캘린더 접근을 허용해요.</li>
        <li>홈 화면에 Scriptable 위젯을 추가하고, 길게 눌러 <b>위젯 편집 → Script</b>에서 ‘연간 계획표’를 골라요.</li>
      </ol>
      {list && list.length > 0 && <ul className="log">{list.map((d) => (
        <li key={d.id}><span className="dev"><b>{d.name}</b><small>{d.seen_at ? `마지막 연결 ${when(d.seen_at)}` : '아직 연결 안 됨'}</small></span>
          <ConfirmButton label="연결 끊기" ask="한 번 더 눌러 끊기" onConfirm={() => remove(d.id)} /></li>
      ))}</ul>}
      {error && <p className="error" role="alert">{error}</p>}
      <small>캘린더는 읽기만 해요. 목표에 정한 단어가 들어간 일정의 제목과 시각만 서버로 보내요.</small>
    </section>
  )
}
