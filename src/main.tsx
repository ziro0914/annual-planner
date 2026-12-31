import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import type { Goal } from './engine/types'
import { defaultStart, emptyData, exampleGoals } from './sample'
import { PREVIEW, StoreProvider, useStore } from './store'
import { Dashboard } from './ui/Dashboard'
import { Detail, Plan } from './ui/Plan'
import { LoginForm, LoginPage } from './ui/Login'
import { Settings } from './ui/Settings'
import { Sheet } from './ui/Bits'
import { Today } from './ui/Today'
import './style.css'

const NAV = [['today', '오늘'], ['dash', '대시보드'], ['plan', '계획'], ['set', '설정']] as const
type Tab = (typeof NAV)[number][0]
const PATHS: Record<Tab, string> = {
  today: 'M4 12l5 5L20 6', dash: 'M5 20V11M12 20V4M19 20v-6', plan: 'M4 6h16M8 12h12M12 18h8', set: 'M4 8h10M18 8h2M4 16h2M10 16h10M16 6v4M8 14v4',
}

function Welcome() {
  const { ctx, begin, openSample } = useStore()
  const start = defaultStart(ctx.now)
  return (
    <main className="welcome">
      <h1>연간 계획표</h1>
      <p>한 번 기록하면 주, 월, 분기, 반기, 연간 결과가 함께 채워져요.</p>
      <button className="btn primary" onClick={() => begin({ ...emptyData(), goals: exampleGoals(start) })}>예시 목표 3개로 시작</button>
      <button className="btn" onClick={() => begin(emptyData())}>빈 계획표로 시작</button>
      <button className="btn quiet" onClick={openSample}>샘플 먼저 둘러보기</button>
      <small>예시: 운동 매일 10분, 술약속 주 1·월 4·연 40회 이하, 책 월 2·연 24권. {+start.slice(5, 7)}월 {+start.slice(8)}일에 시작하고, 나중에 모두 바꾸거나 지울 수 있어요.</small>
    </main>
  )
}

function App() {
  const { started, sample, closeSample, toast, data, saveFailed, sync } = useStore()
  const [login, setLogin] = useState(false)
  const [tab, setTab] = useState<Tab>(() => (location.hash === '#dash' || PREVIEW ? 'dash' : 'today'))
  const [goalId, setGoalId] = useState<string | null>(null)
  const goal = data.goals.find((g) => g.id === goalId)
  useEffect(() => { window.scrollTo(0, 0) }, [tab, goalId])
  if (!started) {
    if (sync.state === 'signedOut' && sync.ready) return <LoginPage />
    if (!sync.ready) {
      return (
        <main className="welcome"><h1>연간 계획표</h1>
          {sync.state === 'error' || sync.state === 'offline'
            ? <><p>기록을 불러오지 못했어요. {sync.state === 'offline' ? '인터넷 연결을 확인해 주세요.' : '잠시 뒤 다시 시도해 주세요.'}</p><button className="btn primary" onClick={sync.now}>다시 시도</button></>
            : <p role="status">기록을 불러오는 중이에요.</p>}
        </main>
      )
    }
    return <Welcome />
  }
  const open = (g: Goal) => setGoalId(g.id)
  return (
    <div className="app">
      <nav aria-label="메뉴">{NAV.map(([k, t]) => (
        <button key={k} aria-current={tab === k && !goal ? 'page' : undefined} onClick={() => { setTab(k); setGoalId(null) }}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d={PATHS[k]} /></svg>{t}</button>
      ))}</nav>
      <main key={sample ? 's' : 'r'}>
        {sample && <div className="notice"><span>샘플 화면이에요. 오늘을 2027년 7월 20일로 가정했고, 여기서 바꾼 내용은 저장되지 않아요.</span>{!PREVIEW && <button className="btn" onClick={() => { closeSample(); setGoalId(null) }}>샘플 닫기</button>}</div>}
        {!sample && sync.state === 'signedOut' && sync.ready && <div className="notice"><span>로그인하면 다른 기기와 기록이 이어져요.</span><button className="btn" onClick={() => setLogin(true)}>로그인</button></div>}
        {!sample && sync.state === 'error' && <div className="notice" role="alert"><span>동기화하지 못했어요. 기록은 이 기기에 안전하게 있어요.</span><button className="btn" onClick={sync.now}>다시 시도</button></div>}
        {saveFailed && <div className="notice" role="alert">이 브라우저에 저장하지 못했어요. 설정에서 백업 파일을 저장해 주세요.</div>}
        {goal ? <Detail goal={goal} back={() => setGoalId(null)} /> : tab === 'today' ? <Today open={open} /> : tab === 'dash' ? <Dashboard open={open} /> : tab === 'plan' ? <Plan open={open} /> : <Settings />}
      </main>
      {login && sync.state === 'signedOut' && <Sheet title="로그인" onClose={() => setLogin(false)}><LoginForm onDone={() => setLogin(false)} /></Sheet>}
      <div className="toast-area" role="status">{toast && <div className="toast">{toast.text}<button onClick={toast.undo}>되돌리기</button></div>}</div>
    </div>
  )
}

createRoot(document.getElementById('root')!).render(<StoreProvider><App /></StoreProvider>)
