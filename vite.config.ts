import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { viteSingleFile } from 'vite-plugin-singlefile'

const describe = {
  name: 'describe',
  transformIndexHtml: (html: string) => html.replace('</title>', '</title>\n    <meta name="claude:search" content="연간 계획표 웹앱의 샘플 미리보기. 습관, 한도, 누적, 프로젝트, 수치 목표를 주·월·분기·반기·연 단위로 보는 대시보드와 오늘 기록 화면. habit tracker, goal planner dashboard." />'),
}

// preview 모드: 샘플 데이터로 열리는 한 파일짜리 미리보기
export default defineConfig(({ mode }) => ({
  base: './',
  plugins: mode === 'preview' ? [react(), viteSingleFile(), describe] : [react()],
  build: { outDir: mode === 'preview' ? 'dist-preview' : 'dist' },
}))
