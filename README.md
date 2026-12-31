# 연간 계획표

습관, 한도, 누적, 프로젝트, 수치 목표를 주·월·분기·반기·연 단위로 함께 보는 개인용 계획표입니다. 전체 계획은 [PLAN.md](PLAN.md)에 있습니다.

## 진행 상황

- [x] 1단계: 계산 규칙과 테스트 (`src/engine`)
- [x] 2단계: 웹 화면 (오늘, 대시보드, 목표 관리, JSON·CSV 백업)
- [ ] 3단계: Supabase 동기화, 로그인, 배포
- [ ] 4단계: 아이폰 위젯, 캘린더 연동
- [ ] 5단계: 회고와 마무리

지금은 기록이 브라우저의 `localStorage`에만 저장됩니다. 기기 간 동기화는 3단계에서 추가합니다.

## 실행

```sh
npm install
npm run dev            # 개발 서버
npm test               # 계산 규칙 테스트
npm run build          # dist/
npm run build:preview  # 샘플 데이터로 열리는 한 파일 미리보기, dist-preview/
```
