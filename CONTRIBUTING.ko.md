# Side Viewer에 기여하기

[English](CONTRIBUTING.md) | **한국어**

버그 신고, 아이디어, 풀 리퀘스트를 환영합니다. 이슈와 풀 리퀘스트는 영어나 한국어로
쓰면 됩니다.

- 보안 문제는 공개 이슈에 올리지 마세요. 비공개로 신고하는 방법은
  [SECURITY.ko.md](SECURITY.ko.md) 파일에 있습니다.
- 참여하는 모든 사람은 [행동 강령](CODE_OF_CONDUCT.ko.md)을 따릅니다.

## 시작하기 전에

- **큰 변경은 이슈로 시작합니다.** 새 화면, 새로 보여 줄 파일 종류, 동작 방식의 변경이라면
  먼저 기능 요청을 열어, 코드를 쓰기 전에 생각을 맞춥니다. 작은 수정은 바로 풀 리퀘스트로
  보내도 됩니다.
- **풀 리퀘스트는 작게** 합니다. 변경 하나와 그 테스트, 문서를 담습니다.

## 준비

필요한 것:

- mod를 써 볼 Mac과 0.1.17 이상의 [Herdr](https://herdr.dev) 데스크톱 앱, `PATH`의 `herdr-app`
- `install.mjs`를 돌리는 `node`
- 테스트와 린트를 돌리는 `bun`

그다음 클론에서 `bun install`을 한 번 실행합니다. 저장소의 유일한 의존성(개발용)인
oxlint를 설치합니다.

## 코드 구성

- **mod는 순수 JS입니다.** `mods/side-viewer/` 아래에 있고, 의존성도 빌드 단계도 없습니다.
  mod 파일은 Herdr가 불러오는 형식인 `.js`이고, 스크립트와 테스트는 `.mjs`입니다. Herdr는
  mod를 QuickJS로 돌리는데, QuickJS에는 bun과 node에 있는 것 일부가 없습니다. 그래서 린트가
  mod의 `.js` 파일에서 `setTimeout`, `setInterval`, `Intl`, `navigator`, `process` 전역과
  `Promise.race`를 막습니다. 테스트는 bun이나 node에서 돌아 이 제한 밖입니다.
- **포트와 어댑터 구조입니다.** `core/`(`domain/`, `app/`, `ports/`, `i18n/`)에 판단,
  `adapters/in/`에 화면(`viewer/`, `picker/`, `shared/`, 화면 쪽 순수 계산 `logic/`),
  `adapters/out/`에 파일 접근, 여는 요청, 셸 pane이 있고, `main.js`, `link.js`, `mod.json`,
  `extensions.json`, `icons/`는 mod 루트에 둡니다. import는 `adapters/in` → `core` ←
  `adapters/out` 방향으로만 갑니다. `core/`가 `herdr`, `gpui-*`, `adapters/`를 import하거나,
  루트 파일을 import하거나, import가 순환하면 린트가 실패합니다. 화면은 out 어댑터를 바로
  import해도 됩니다.
- **린트가 보지 못하는 폴더 규칙**은 `tools/mod-folders.test.mjs` 파일이 봅니다. 허용된
  폴더 밖의 모듈, 모듈 옆에 있지 않은 테스트, 파일을 가리키지 않는 상대 import가 있으면
  실패합니다. 새 폴더는 두 곳에 함께 더합니다. `.oxlintrc.json` 파일에 그 폴더의
  override를, 그 테스트의 폴더 목록에 그 폴더를.
- **판단은 순수 모듈**(`core/`, `adapters/in/logic/`)에 둡니다. 화면에는 자동 테스트가 없기
  때문입니다.
- **테스트는 `node:test` API만 씁니다.** 그래서 `bun test`와 `node --test` 둘 다로 돕니다.
  한쪽에만 있는 기능을 쓰면 다른 쪽에서 깨집니다.
- **mod 코드를 쓰기 전에** Herdr 앱 홈(`~/.config/herdr-app`)의 `AGENTS.md`, Herdr의 mod
  작성 안내를 읽으세요.

더 자세한 것은 문서에 있습니다.

- [`RECIPE.md`](RECIPE.md)(영어): 빌드가 하는 일, 폴더 규칙("Built from"), 조심할 것,
  앱에서 할 확인("Done when")
- [`docs/adr/`](docs/adr)(한국어): 되돌리기 어려운 결정
- [`GLOSSARY.md`](GLOSSARY.md)(한국어): 이 프로젝트의 용어. 코드와 문서에서 이 용어를 씁니다.
- [`docs/samples/`](docs/samples): 뷰어를 손으로 확인할 때 쓰는 마크다운과 코드 견본

## 테스트와 검사

- `bun run lint`: `.oxlintrc.json` 규칙으로 도는 oxlint. 경고도 실패로 칩니다.
- `bun tools/check.mjs`: 저장소의 모든 `*.test.mjs`를 돌린 뒤
  `herdr-app check mods/side-viewer`, 그다음 렌더 예산(`tools/render-budget.mjs`)을 돌립니다.
  렌더 예산은 긴 문서를 그리는 데 Herdr가 `render()` 하나에 허용하는 50 ms에 가까워지면
  실패합니다. `herdr-app`이 `PATH`에 없으면 Herdr 단계 둘은 건너뛰었다고 적습니다.
- `bun run check`: 린트 뒤에 `bun tools/check.mjs`. 푸시하기 전에 돌리세요.
- 테스트는 모듈 옆에 있습니다. `x.js` 옆의 `x.test.mjs`입니다. 하나만 돌리려면
  `bun test ./<파일>.test.mjs`나 `node --test <파일>.test.mjs`.
- CI는 푸시마다, 그리고 풀 리퀘스트마다 macOS에서 `bun install --frozen-lockfile`, 린트,
  `bun tools/check.mjs`를 돌린 뒤 `node --test install.test.mjs`를 돌립니다. 사용자는
  `node`로 설치하므로 설치 쪽은 node에서도 통과해야 합니다. CI에는 Herdr 앱이 없어서
  `herdr-app check`와 렌더 예산은 건너뛰었다고 나옵니다. 이 둘은 로컬에서 돌리세요.

## Herdr에서 확인하기

화면에는 자동 테스트가 없으니 바꾼 것을 앱에서 직접 봅니다. 무엇을 볼지는
[RECIPE.md](RECIPE.md)의 "Done when"에 있고, 열어 볼 문서는 [`docs/samples/`](docs/samples)에
있습니다.

1. Herdr가 켜진 채로 클론에서 `node install.mjs`를 실행합니다. Herdr 버전을 확인하고, mod에
   `herdr-app check`를 돌리고, 바뀐 파일을 테스트는 빼고 Herdr 앱 홈에 복사합니다. 앱 홈의
   `mods/side-viewer`에서 클론의 mod에 없는 파일은 지우므로, 고치는 일은 그 폴더가 아니라 클론에서
   하세요. 고칠 때마다 다시
   실행하세요. 앱 홈의 `mods/side-viewer`가 심볼릭 링크이면 아무것도 바꾸지 않고
   멈춥니다. 복사본을 설치하려면 링크를 지우세요.
2. cmd-클릭은 개인 레이아웃에서만 mod에 닿습니다. Herdr가 함께 주는 레이아웃(`main`,
   `terminals`, `win98`)은 먼저 복제해야 합니다. `herdr-app do layout.clone --name <이름>`이
   `<이름>-copy`를 만들고 그 레이아웃으로 바꿉니다.
3. `herdr-app check mods/side-viewer`는 Herdr의 스크립트 엔진으로 mod를 불러, node가 잡지
   못하는 것(`herdr`나 `gpui-*`에 없는 export, 잘못된 `mod.json`)을 알려 줍니다.
   `herdr-app status`는 창의 상태를 `errors`와 함께 보여 줍니다.

## 문서 맞추기

mod가 하는 일이 바뀌면 같은 풀 리퀘스트에서 문서도 바꿉니다.

- **README.md와 README.ko.md 둘 다.** 둘을 맞대는 테스트는 없으니, 두 파일의 절과 그 안의
  숫자를 손으로 같게 맞춥니다.
- **RECIPE.md**: 빌드가 하는 일과 확인할 것이 바뀌었을 때.
- **GLOSSARY.md**: 새 용어가 생겼을 때.
- **docs/adr/**: 되돌리기 어려운 결정을 했을 때.

## 풀 리퀘스트

- 풀 리퀘스트 양식을 채워 주세요. 무엇을 왜 바꿨는지, 어떻게 확인했는지, 화면이 바뀌었다면
  스크린샷.
- 커밋 제목은 기록의 꼴을 따릅니다. 종류, 쌍점, 그 커밋이 하는 일 순서이고, 영어나 한국어로
  씁니다. 예: `fix: …`. 쓰는 종류는 `feat:`, `fix:`, `docs:`, `refactor:`, `test:`,
  `chore:`(도구)입니다.
