# School Meal Bot

대한민국 학교의 급식 정보를 Discord에서 조회하는 봇입니다. 교육부 NEIS Open API를 사용하며 서버와 DM에서 모두 동작합니다.

### 급식봇 소개 페이지: https://bots.serika.duckdns.org/school-meal-bot/

## 기능

- `/학교설정 이름:학교명`: 학교를 검색해 사용자 기본 학교로 저장
- `/학교설정`: 저장된 학교 설정 삭제 확인
- `/급식`: 날짜를 생략하면 오늘 급식을 조회하고, `20260521` 또는 `5월 21일` 같은 날짜 입력도 지원
- 오늘 급식 결과에서 `내일 급식 보기`와 `오늘 급식 보기` 버튼으로 같은 메시지에서 두 날짜를 오갈 수 있음
- `/급식 나만보기:켜짐`: 서버 채널에서 결과를 본인에게만 표시
- `/내정보`: 저장된 학교 설정 확인
- 개인 계정에 앱을 추가하면 Discord Event Webhook으로 감사 DM과 기본 사용법 안내
- 학교 검색 결과 선택 메뉴와 여러 날짜 페이지 이동
- NEIS 요청 캐시, Discord 요청 속도 제한, SQLite WAL 저장
- Podman/Docker 컨테이너 및 rootless Quadlet 예제

## 실행

Node.js 22 이상이 필요합니다.

```bash
cp .env.example .env
npm ci
npm run deploy
npm start
```

`.env`에 다음 값을 설정합니다.

```dotenv
DISCORD_TOKEN=your_discord_bot_token_here
CLIENT_ID=your_discord_client_id_here
NEIS_API_KEY=your_neis_api_key_here
DISCORD_PUBLIC_KEY=your_discord_application_public_key_here
DISCORD_EVENT_WEBHOOK_PORT=
DISCORD_EVENT_WEBHOOK_PATH=/discord/events
```

`NEIS_API_KEY`는 NEIS Open API 키입니다. 키가 없으면 NEIS의 무인증 허용 범위에서 요청합니다.

개인 계정 앱 추가 감사 DM을 쓰려면 Discord Developer Portal에서 Webhook Events URL을 설정하고 `APPLICATION_AUTHORIZED` 이벤트를 구독해야 합니다. 봇은 `DISCORD_EVENT_WEBHOOK_PORT`가 설정된 경우에만 HTTP 수신기를 켭니다. URL 예시는 `https://example.com/discord/events`이고, `DISCORD_PUBLIC_KEY`는 Developer Portal의 General Information에 있는 Public Key입니다. Discord가 보낸 서명을 검증한 뒤, `integration_type: 1`인 사용자 설치 이벤트에만 DM을 보냅니다.

개인 설치 명령어 컨텍스트가 반영되도록 설정 변경 후에는 명령어를 다시 배포하세요.

구문 검사와 선택적 NEIS 스모크 테스트:

```bash
npm run check
npm run smoke:neis -- "검색할 학교명"
```

## 컨테이너

```bash
podman build --format docker -t localhost/school-meal-bot:latest .
podman run --rm \
  --env-file .env \
  -v school-meal-data:/data:Z \
  localhost/school-meal-bot:latest
```

Podman으로 이미지의 `HEALTHCHECK` 메타데이터를 보존하려면 Docker 이미지 형식으로 빌드해야 합니다. `deploy/school-meal-bot.container`는 rootless Podman Quadlet 예제입니다. 환경변수 파일은 `~/.config/school-meal-bot/school-meal-bot.env`, 데이터는 `~/.local/share/school-meal-bot`에 둡니다.

컨테이너 내부의 `127.0.0.1:3032/healthz`는 Discord 연결과 SQLite 연결이 모두 준비된 경우에만 `200`을 반환합니다. 이 포트는 호스트에 공개할 필요가 없습니다.

## 데이터와 개인정보

봇은 기능 제공을 위해 로컬 SQLite DB에 Discord 사용자 ID와 선택한 학교의 교육청 코드, 학교 코드, 학교명을 저장합니다. `/내정보`로 저장된 학교 설정을 확인할 수 있고, `/학교설정`을 이름 없이 실행해 삭제에 동의하면 해당 사용자의 저장 정보가 삭제됩니다. DB 파일은 기본적으로 권한 `0600`으로 제한되며 외부 분석이나 원격 텔레메트리를 사용하지 않습니다.

저장소에는 운영 토큰, 실제 DB, 로그 또는 사용자 데이터가 포함되지 않습니다. `.env`와 DB 파일은 Git 및 컨테이너 빌드 컨텍스트에서 제외됩니다.

## 라이선스

Copyright 2026 우주햄찌.

Apache License 2.0에 따라 배포됩니다. 자세한 내용은 [LICENSE](LICENSE)와 [NOTICE](NOTICE)를 확인하세요.
