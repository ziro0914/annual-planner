import { useState, type FormEvent } from 'react'
import { supabase } from '../remote'
import { useStore } from '../store'

function explain(e: { message: string; status?: number; code?: string }): string {
  if (e.code === 'invalid_credentials') return '이메일이나 비밀번호가 맞지 않아요.'
  if (e.code === 'email_not_confirmed') return '아직 확인되지 않은 계정이에요. Supabase 사용자 목록에서 확인 상태를 봐 주세요.'
  if (e.status === 429) return '시도가 너무 많았어요. 잠시 뒤 다시 해 주세요.'
  return '로그인하지 못했어요. 인터넷 연결을 확인하고 다시 시도해 주세요.'
}

export function LoginForm({ onDone }: { onDone?: () => void }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError('')
    const { error } = await supabase!.auth.signInWithPassword({ email: email.trim(), password })
    setBusy(false)
    if (error) setError(explain(error))
    else { setPassword(''); onDone?.() }
  }
  return (
    <form className="form" onSubmit={submit}>
      <label>이메일<input type="email" name="email" required autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
      <label>비밀번호<input type="password" name="password" required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} /></label>
      {error && <p className="error" role="alert">{error}</p>}
      <button className="btn primary" disabled={busy}>{busy ? '로그인하는 중' : '로그인'}</button>
    </form>
  )
}

export function LoginPage() {
  const { openSample } = useStore()
  return (
    <main className="welcome">
      <h1>연간 계획표</h1>
      <p>로그인하면 휴대폰과 컴퓨터에서 같은 기록을 볼 수 있어요.</p>
      <LoginForm />
      <button className="btn quiet" onClick={openSample}>샘플 둘러보기</button>
    </main>
  )
}
