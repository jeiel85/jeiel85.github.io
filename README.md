# EL Studio — 퇴근 후에 켜지는 창문들

EL Studio(jeiel85)의 개발 포트폴리오입니다. 설명만 적는 대신, 레포와 스토어에서 가져온 실제 데이터(스크린샷, 언어 구성, 커밋·릴리스, CI, 배포 채널)를 한 페이지에 보여 줍니다.

- **사이트:** https://jeiel85.github.io (영어, 기본) · https://jeiel85.github.io/ko/ (한국어)
- **Google Play 개발자 페이지:** https://play.google.com/store/apps/dev?id=6375329746023339599

## 페이지 구성

| 영역 | 보여 주는 것 | 데이터 출처 |
| --- | --- | --- |
| 히어로 스카이라인 | 지난 1년 기여 기록. 창문 하나가 하루, 건물 하나가 한 달이고 건물 높이는 그 달의 기여량 | GitHub 기여 캘린더 |
| 대표작 | `featured: true` 프로젝트의 스크린샷, 설치 수, ★, 커밋, 릴리스, 언어 구성 | GitHub + Google Play |
| Play 스토어에서 받기 | 출시 앱(바로 설치)과 비공개 테스트 앱(테스터 그룹 가입 → 테스트 참여 → Play 설치 3단계 안내) | `apps.json` |
| 운영 | 배포 채널별 개수(Play 출시/비공개 테스트, Releases, 웹, CI), 월별 새 레포, 최근 활동 | GitHub + `apps.json` |
| 기술 | 언어별 코드 비중(바이트), 레포 토픽. 누르면 아래 목록이 그 기술로 필터링됨 | GitHub |
| 전체 프로젝트 | 공개 레포 전체 + `apps.json` 큐레이션. 검색·분류·채널·정렬, 카드를 누르면 상세(README 스크린샷 갤러리, 지표, 링크) | 전부 |

상세 창은 `#project/<레포이름>` 주소로 바로 열 수 있습니다(예: `https://jeiel85.github.io/#project/markleaf-android`).

## 언어

기본 페이지(`/`)는 영어이고, 한국어 페이지는 `/ko/`에 따로 만듭니다. 두 페이지는 같은 데이터로 한 번에 빌드되며, 내비게이션 오른쪽과 푸터의 링크(`한국어` / `English`)로 서로 오갑니다. 방문자 브라우저 언어로 자동 이동하지는 않습니다.

- 화면 문구는 전부 `scripts/i18n.js`의 언어별 표에 있습니다. 문구를 고치거나 언어를 더할 때는 이 파일만 바꾸면 되고, 모든 언어가 같은 키를 갖는지 테스트가 확인합니다.
- 프로젝트 이름·설명·README 발췌·Play 요약처럼 레포와 스토어에서 가져오는 내용은 번역하지 않고 원문 그대로 두 페이지에 같이 나옵니다.
- 히어로 소개 문구는 `apps.json`의 `developer.taglineEn`(영어)과 `developer.tagline`(한국어)을 씁니다. `taglineEn`이 없으면 영어 페이지에도 `tagline`이 나옵니다.

## 데이터 파이프라인

```text
apps.json ──────────────┐                         ┌─▶ index.html     (영어)
GitHub GraphQL ─────────┼─▶ scripts/build.js ─────┤
Google Play 스토어 페이지 ┘        │                 └─▶ ko/index.html  (한국어)
                                   ├─ scripts/github-cache.json  (GitHub 스냅샷)
                                   └─ scripts/cache.json         (Play 스토어 데이터)
```

- **GitHub (`scripts/github.js`)**: GraphQL 한 번의 페이지네이션으로 공개·비포크 레포 전체의 언어, 토픽, ★, 커밋 수, 릴리스, `.github/workflows` 개수, README 이미지(배지·로고·SVG 제외)와 첫 문단을 가져오고, 기여 캘린더를 따로 가져옵니다. **토큰이 필요합니다**(`GITHUB_TOKEN` 또는 `GH_TOKEN`).
- **Google Play**: 출시된 앱은 스토어 페이지에서 아이콘·요약·스크린샷·다운로드 수를 읽습니다. 비공개 테스트 앱은 스토어에 공개 페이지가 생기면 자동으로 `production`으로 승격됩니다.
- **Play 새 앱 발견**: 빌드마다 [개발자 페이지](https://play.google.com/store/apps/dev?id=6375329746023339599)의 출시 앱 목록을 읽습니다. `apps.json`에 없는 앱은 `production`으로 추가하고(이름은 스토어 제목, 아이콘은 `icons/<패키지>.png`로 내려받음), 목록에 있는데 `closed_testing`·`github_only`인 앱은 `production`으로 올립니다. 추가된 앱에는 `githubUrl`이 없으므로 Actions 실행 요약의 경고(`New Play app added`)를 보고 `githubUrl`을 적고 `LOCKED_ANDROID_PACKAGES`에 등록합니다. 비공개 테스트 앱은 공개 목록에 없어 직접 추가해야 합니다. 개발자 페이지를 못 읽으면 경고만 남기고 발견 단계를 건너뜁니다.
- **비공개 테스트 앱은 매일 빌드로 갱신되지 않습니다**: 공개 페이지가 없어서입니다. 새 앱을 비공개 테스트에 올리거나 이름·간단한 설명·아이콘·스크린샷을 바꾸면 PC에서 아래 [Play 정보로 맞추기](#play-정보로-맞추기)를 실행합니다. 출시된 앱은 스토어 아이콘이 바뀌면 빌드가 새로 내려받습니다.
- **비공개 테스트 설치 경로**: 비공개 테스트 앱마다 참여 링크(`https://play.google.com/apps/testing/<패키지>`)와 스토어 링크를 붙입니다. 방문자는 `developer.testerGroup` 그룹에 가입해야 참여할 수 있으므로, Play Console에서 각 비공개 테스트 트랙의 테스터를 **Google 그룹스 → 이 그룹**으로 지정해 두어야 합니다(이메일 목록 방식이면 초대받은 사람만 설치 가능).
- **이미지 확인 (`scripts/images.js`)**: 페이지에 나갈 이미지(README 이미지, 스토어 스크린샷)마다 빌드 때 HEAD 요청을 한 번 보냅니다. 링크가 깨졌거나(4xx, 이미지 대신 HTML) 3MB를 넘는 이미지는 페이지에서 빼고 빌드 로그에 레포와 URL을 남깁니다(Actions 실행 요약에는 경고 한 줄). 확인 자체가 실패하면(네트워크 오류, 시간 초과, 5xx) 이미지를 그대로 둡니다. 캐시에는 걸러지기 전 목록이 남아 있어서, README를 고치면 다음 빌드에 다시 나옵니다.
- **실패 처리**: GitHub 또는 Play 호출이 실패하면 경고를 남기고 직전 캐시로 빌드합니다. 캐시도 없으면 해당 섹션만 빠집니다. GitHub GraphQL은 한 번에 레포 10개씩 가져오고(25개씩이면 GitHub의 10초 제한에 걸려 502/504가 났음), 게이트웨이 시간 초과는 한 번 다시 시도합니다.
- **비공개 레포**: `apps.json`의 `githubUrl`이 공개 레포가 아니면 GitHub 버튼을 숨기고 빌드 로그에 경고를 남깁니다.

## 자동 배포

`.github/workflows/update-portfolio.yml`이 매일 오전 5시 47분(KST, 정각 혼잡을 피한 시각. GitHub 스케줄은 수십 분 이상 늦게 시작될 수 있음)과 `apps.json`·`scripts/**` 변경 시 빌드하고, 갱신된 `index.html`·`ko/index.html`과 캐시를 커밋한 뒤 GitHub Pages로 배포합니다. 빌드 전에 `npm test`(빌드 스크립트 단위 테스트)를 돌리고, 실패하면 빌드와 배포를 하지 않습니다. PR에서는 테스트와 빌드만 확인합니다.

GitHub는 스케줄 실행을 예고 없이 멈추기도 합니다(2026-06-26 이후 몇 달간 실행이 없었던 적이 있음). 그래서 페이지 하단에 마지막 빌드 시각을 보여 주고, 마지막 빌드가 3일보다 오래되면 "자동 갱신이 N일째 멈춰 있습니다" 문구를 띄웁니다(`client.js`의 `STALE_DAYS`). 이 문구가 보이면 Actions 탭에서 워크플로를 수동 실행(`workflow_dispatch`)하거나 스케줄을 다시 켭니다. 외부 감시 도구로 확인하려면 `index.html`의 `#portfolio-data` JSON에 있는 `generatedAt`을 읽으면 됩니다.

## 로컬 빌드

Node.js 22.12 이상이 필요합니다(`google-play-scraper` 10은 ES 모듈이라 `require`로 불러오려면 이 버전부터 됩니다). CI는 Node 24를 씁니다.

```bash
cd scripts
npm install
npm test                                   # 빌드 스크립트 단위 테스트 (네트워크 불필요)
GITHUB_TOKEN=$(gh auth token) node build.js
```

테스트는 Node 내장 `node:test`로 쓰여 있고 `scripts/test/`에 있습니다. README 이미지 추출·발췌, 카테고리 분류, 모델 조립(숨김 프로젝트, 비공개 테스트, 공유 레포), 스토어 HTML 폴백 파싱, 이미지 확인, 렌더 경계 조건(세로 스크린샷 1장, 임베드 JSON 이스케이프), 언어별 페이지(언어 표의 키 일치, 영어 페이지에 한국어 문구 없음, 한국어 페이지의 `../` 경로)를 다룹니다. 이미지 확인 테스트는 `127.0.0.1`에 임시 HTTP 서버를 띄워 확인합니다.

토큰 없이 실행하면 `github-cache.json`의 마지막 스냅샷으로 빌드합니다. 결과물은 루트의 `index.html`(영어)과 `ko/index.html`(한국어)이며, 저장소 루트에서 아무 정적 서버로 열면 됩니다(`python -m http.server`). 한국어 페이지는 아이콘·브랜드 파일을 `../`로 참조하므로 파일을 직접 여는 대신 서버로 엽니다.

| 파일 | 역할 |
| --- | --- |
| `scripts/build.js` | 검증 → GitHub·Play 수집 → 모델 조립 → 렌더 |
| `scripts/github.js` | GitHub GraphQL 수집, README 이미지·발췌 추출, 캐시 |
| `scripts/sync-play.js` | PC에서만 쓰는 Play 동기화(비공개 테스트 앱 포함) |
| `scripts/images.js` | 빌드 시 이미지 확인(깨진 링크, 3MB 초과) |
| `scripts/test/*.test.js` | 단위 테스트(`npm test`) |
| `scripts/render.js` | 정적 HTML 렌더(스카이라인 SVG 포함). 언어마다 한 번씩 호출 |
| `scripts/i18n.js` | 화면 문구의 언어별 표(영어 기본, 한국어). `client.js`에도 페이지에 넣어 전달 |
| `scripts/styles.css`, `scripts/client.js` | 빌드 시 `index.html`에 인라인되는 스타일·스크립트(탐색기, 상세 창, 툴팁) |

## Play 정보로 맞추기

비공개 테스트 앱까지 포함해 `apps.json`과 `icons/`를 Play Console의 지금 내용으로 맞춥니다. Play 서비스 계정 키가 있는 PC에서만 돌아가며, **키는 이 저장소나 GitHub Secrets에 올리지 않습니다**(앱을 출시할 수 있는 키입니다). Play 쪽은 읽기만 합니다.

```bash
cd scripts
node sync-play.js --check   # 무엇이 바뀔지만 보기
node sync-play.js           # 파일만 고치기(커밋하지 않음)
node sync-play.js --push    # 고치고 커밋·푸시까지. 배포는 Actions가 함
```

- 키는 `%USERPROFILE%\.play\play-service-account.json`에서 읽습니다(`PLAY_SERVICE_ACCOUNT_FILE`로 바꿀 수 있음).
- 새 앱은 `play-publish` 스킬의 `store-icons.json`에서 찾습니다. 비공개 테스트 트랙에 올라간 앱만 더하고, 공개 레포가 있을 때만 `githubUrl`을 적습니다. 방금 만든 레포는 다음 매일 빌드 뒤에 잡히므로, 경고가 나오면 직접 적습니다.
- 직접 다듬은 이름과 설명은 그대로 둡니다. 지난번에 본 스토어 글(`scripts/play-sync.json`)에서 **Play 쪽이 바뀌었을 때만** 새 글로 바꿉니다.
- 같은 앱을 Play에 올리는 중에는 돌리지 않습니다. 임시 편집을 새로 열면 진행 중이던 업로드가 무효가 될 수 있습니다.

## `apps.json` 관리

GitHub의 공개 레포는 `apps.json`에 없어도 전체 프로젝트 목록에 자동으로 나옵니다. `apps.json`은 **큐레이션**용입니다. 여기에 있는 프로젝트는 아이콘, 플랫폼, 배포 상태, 추천 순위를 직접 지정합니다.

```json
{
  "developer": {
    "name": "EL Studio",
    "accountId": "6375329746023339599",
    "githubUsername": "jeiel85",
    "testerGroup": "sitdory-tester@googlegroups.com",
    "description": "Android, Web & Desktop Developer",
    "tagline": "낮에는 9 to 6 직장인이자 두 아들의 아빠, 밤에는 ...",
    "taglineEn": "By day, a 9-to-6 office worker and dad of two boys. ..."
  },
  "hiddenRepos": ["숨기고-싶은-레포"],
  "projects": [
    {
      "name": "Markleaf",
      "package": "com.markleaf.notes",
      "platform": "android",
      "status": "production",
      "featured": true,
      "githubUrl": "https://github.com/jeiel85/markleaf-android",
      "iconUrl": "icons/com.markleaf.notes.png"
    }
  ]
}
```

| 필드 | 설명 |
| --- | --- |
| `platform` | `android` · `web` · `desktop` |
| `status` | Android: `production`(Play 출시) · `closed_testing`(비공개 테스트) · `github_only`. 그 외: `production`. Play Console의 실제 트랙과 맞춰 둡니다 |
| `optInUrl` | 비공개 테스트 참여 링크를 바꿀 때만 지정. 없으면 `https://play.google.com/apps/testing/<package>` |
| `githubUrl` | 연결할 레포. 공개 레포면 커밋·릴리스·스크린샷·언어가 자동으로 붙습니다 |
| `url` | 라이브 데모·소개 페이지. 없으면 레포의 homepage를 씁니다 |
| `featured` | 대표작 섹션에 크게 노출 |
| `description` | 직접 쓴 한 줄 설명. 없으면 Play 요약 → 레포 설명 순으로 씁니다 |
| `screenshots` | 비공개 테스트 앱의 스토어 스크린샷 주소 목록. 공개 페이지가 없어 빌드가 읽어 올 수 없으므로 직접 적습니다. 출시되면 스토어에서 읽은 것을 씁니다 |
| `hidden` | 목록에서 숨김 |
| `developer.tagline`, `developer.taglineEn` | 히어로 소개 문구. 한국어 페이지는 `tagline`, 영어 페이지는 `taglineEn`(없으면 `tagline`) |
| `developer.testerGroup` | 비공개 테스트 트랙에 연결한, 누구나 가입할 수 있는 Google 그룹 주소(`@googlegroups.com`). 페이지의 "그룹 가입하기" 링크가 됩니다 |
| `hiddenRepos` (최상위) | `apps.json`에 없는 공개 레포 중 목록에서 뺄 레포 이름 |

Android 패키지명은 `build.js`의 `LOCKED_ANDROID_PACKAGES`로 잠겨 있어, 등록된 패키지를 바꾸거나 지우면 빌드가 실패합니다.

## 브랜드 마크

`brand/`에 EL Studio 마크가 있습니다. 7×5 창문 격자에서 불 켜진 창문이 "EL"을 이룹니다(히어로 스카이라인과 같은 모티프).

| 파일 | 용도 |
| --- | --- |
| `brand/el-studio-mark.svg` | 원본. 파비콘(SVG)과 내비게이션 로고 |
| `brand/el-studio-mark-512.png` | 공유 미리보기(`og:image`)와 일반 용도 |
| `brand/el-studio-avatar-512.png` | GitHub 등 원형으로 잘리는 프로필 사진용(모서리 없는 정사각형, 여백 포함) |
| `brand/apple-touch-icon.png`, `favicon.png` | 180px 홈 화면 아이콘, 64px PNG 파비콘 |
| `brand/el-studio-play-header.png` | Google Play 개발자 페이지 헤더(4096×2304, 투명 없음). 2026-11 기준 기여 기록 스카이라인 |

## 기술

- 정적 HTML 한 장(프레임워크 없음), 바닐라 JS
- 폰트: Hahmlet(제목), IBM Plex Sans KR(본문), IBM Plex Mono(숫자)
- Node.js 빌드 스크립트, GitHub GraphQL API, `google-play-scraper` + 스토어 HTML 폴백
- GitHub Actions + GitHub Pages
