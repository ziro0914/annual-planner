# 연간 계획표

습관, 한도, 누적, 프로젝트, 수치 목표를 주·월·분기·반기·연 단위로 함께 보는 개인용 계획표입니다. 전체 계획은 [PLAN.md](PLAN.md)에 있습니다.

## 진행 상황

- [x] 1단계: 계산 규칙과 테스트 (`src/engine`)
- [x] 2단계: 웹 화면 (오늘, 대시보드, 목표 관리, JSON·CSV 백업)
- [x] 3단계: Supabase 동기화, 로그인, 자동 배포 (아래 연결 설정 필요)
- [x] 4단계: 아이폰 위젯, 캘린더 연동
- [ ] 5단계: 회고와 마무리

## 연결 설정 (처음 한 번)

1. **Supabase 프로젝트**: 새 프로젝트를 만들고 SQL Editor에서 [`supabase/migrations/0001_items.sql`](supabase/migrations/0001_items.sql) 전체를 실행하고, 이어서 [`0002_devices.sql`](supabase/migrations/0002_devices.sql)도 실행합니다.
2. **내 계정**: Authentication → Users에서 사용자를 추가하고(자동 확인 켜기), Sign In / Providers에서 `Allow new users to sign up`을 끕니다.
3. **GitHub Pages**: 저장소 Settings → Pages → Source를 `GitHub Actions`로 바꿉니다.
4. **저장소 변수**: Settings → Secrets and variables → Actions → **Variables** 탭에 두 값을 넣습니다.
   - `VITE_SUPABASE_URL`: `https://프로젝트ID.supabase.co`
   - `VITE_SUPABASE_KEY`: `sb_publishable_`로 시작하는 공개용 키. 비밀 키(`sb_secret_`)를 넣으면 빌드가 실패합니다.
5. Actions 탭에서 ‘테스트와 배포’를 다시 실행하면 <https://ziro0914.github.io/annual-planner/>에 열립니다.

설정값이 없으면 기록은 브라우저의 `localStorage`에만 저장됩니다. 개발할 때는 `.env.example`을 `.env.local`로 복사해 채웁니다.

## 동기화 방식

기록은 먼저 기기에 저장되고, 바뀐 항목만 서버와 주고받습니다. 오프라인에서 한 기록은 연결되면 올라갑니다. 같은 항목을 두 기기에서 고치면 나중에 올라간 쪽이 남습니다.

## 아이폰 위젯과 캘린더

웹의 설정 → 아이폰 위젯에서 스크립트와 연결 코드를 받아 [Scriptable](https://scriptable.app)에 넣습니다. 아이맥은 시스템 설정 → 데스크탑 및 Dock → 위젯 → ‘iPhone 위젯 사용’을 켜면 같은 위젯을 띄울 수 있습니다.

- 위젯 스크립트(`src/widget`)에는 웹과 같은 계산 규칙(`src/engine`)이 그대로 들어갑니다. PLAN.md에는 서버 함수가 계산한다고 적었지만, 오프라인에서도 오늘 날짜에 맞게 계산하고 서버를 단순하게 하려고 바꿨습니다. 계산 규칙을 바꾸면 스크립트를 다시 복사해야 합니다.
- 연결 코드로는 위젯용 조회(`device_pull`)와 캘린더 집계(`device_push`)만 할 수 있습니다. 서버에는 코드의 해시만 저장됩니다.
- 일정은 과거 60일부터 앞으로 90일까지 맞춥니다. 캘린더 권한이 없으면 아무것도 지우지 않습니다.

## 실행

```sh
npm install
npm run dev            # 개발 서버
npm test               # 계산 규칙 테스트
npm run build          # dist/
npm run build:preview  # 샘플 데이터로 열리는 한 파일 미리보기, dist-preview/
```
