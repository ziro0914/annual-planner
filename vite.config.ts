import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { viteSingleFile } from 'vite-plugin-singlefile'

const describe = {
  name: 'describe',
  transformIndexHtml: (html: string) => html.replace('</title>', '</title>\n    <meta name="claude:search" content="연간 계획표 웹앱의 샘플 미리보기. 습관, 한도, 누적, 프로젝트, 수치 목표를 주·월·분기·반기·연 단위로 보는 대시보드와 오늘 기록 화면. habit tracker, goal planner dashboard." />'),
}

/** 비밀 키가 공개 페이지에 섞여 들어가지 않게 막는다 */
function checkKeys(mode: string) {
  const env = loadEnv(mode, process.cwd(), 'VITE_')
  const url = env.VITE_SUPABASE_URL?.trim(), key = env.VITE_SUPABASE_KEY?.trim()
  if (!url && !key) return
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(url ?? '')) throw new Error('VITE_SUPABASE_URL은 https://프로젝트ID.supabase.co 형식이어야 합니다.')
  if (!key?.startsWith('sb_publishable_')) throw new Error('VITE_SUPABASE_KEY에는 sb_publishable_ 로 시작하는 공개용 키만 넣을 수 있습니다. 비밀 키(sb_secret_)를 넣었다면 Supabase에서 바로 폐기하세요.')
}

// preview 모드: 샘플 데이터로 열리는 한 파일짜리 미리보기
export default defineConfig(({ mode }) => {
  if (mode === 'preview') return { base: './', publicDir: false, plugins: [react(), viteSingleFile(), describe], build: { outDir: 'dist-preview' } }
  checkKeys(mode)
  return {
    base: './',
    plugins: [react(), VitePWA({
      workbox: { globIgnores: ['**/widget.js'] },
      registerType: 'autoUpdate',
      manifest: {
        name: '연간 계획표', short_name: '계획표', lang: 'ko', display: 'standalone', start_url: './', scope: './',
        background_color: '#f4f6f8', theme_color: '#f4f6f8',
        icons: [{ src: 'icon-192.png', sizes: '192x192', type: 'image/png' }, { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' }],
      },
    })],
  }
})
