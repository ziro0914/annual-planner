import { defineConfig, loadEnv } from 'vite'

/** 아이폰 Scriptable에 붙여넣을 한 파일짜리 스크립트를 만든다 */
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_')
  const str = (v: string | undefined) => JSON.stringify((v ?? '').trim().replace(/\/+$/, ''))
  return {
    publicDir: false,
    define: {
      __SUPABASE_URL__: str(env.VITE_SUPABASE_URL),
      __SUPABASE_KEY__: str(env.VITE_SUPABASE_KEY),
      __SITE_URL__: JSON.stringify('https://ziro0914.github.io/annual-planner/'),
    },
    build: {
      outDir: process.env.WIDGET_OUT ?? 'public', emptyOutDir: false, minify: false, target: 'es2022', copyPublicDir: false,
      lib: { entry: 'src/widget/main.ts', formats: ['es'], fileName: () => 'widget.js' },
      rollupOptions: { output: { banner: '// Variables used by Scriptable.\n// icon-color: blue; icon-glyph: calendar-check;\n// 연간 계획표 위젯. 웹의 설정 → 아이폰 위젯에서 복사한 스크립트\n' } },
    },
  }
})
