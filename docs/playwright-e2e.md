# Playwright E2E実行手順

更新日: 2026-12-14

## 計測V3の表示回帰（2026-12-14）

`chromium-agent-work`のV3専用検査は390/1280pxで保存済み採点・import診断・同じ方式の二計測比較を開き、追加の更新通信がないことを確認する。既存V2の採点keyboard/比較も含む6件が単一runで成功した。APIは合成応答で、実DBのV47前方移行・旧V1/V2再送・V3保存はBackendの新規STDIO検証と区別する。[計測方式の正本](../../todo-backend/docs/progress-measurement-design.md)、[検証結果](../../作業スクリプト/work-management-agent-sessions/results/20261214-progress-import-baseline/verification.json)を参照する。

## 改善課題の狭幅検索回帰（2026-12-14）

`chromium-improvements`の「長いProject名」検査は、APIで許容する長さのProject名を選び、320/390pxで全検索入力と操作buttonがCardの内側に収まること、検索を実行できることを確認する。合成Session/APIを使い、DBやTaskは書き換えない。修正前は320pxの操作右端1,115.25pxが親右端304pxを超えて失敗した。検索gridの狭幅を1列とし、既存sm2列/lg3列は維持する。

課題検索のproduction画面から通常Session/CSRF・実HTTP API・専用local MySQL fixtureまでの通し確認も実施した。検索語の確定/ページ送り、特殊文字、製品/Project切替、参照不可Projectの404と修正後320/390pxを確認し、試験用account/Project/課題を回収した。既存Taskのversion/進捗は不変。本番DB・配備・大量データ性能は未検証。技術記録は[Backendの機能引き継ぎ](../../todo-backend/docs/agent-work-session-handoff.md)、[今回の検証](../../作業スクリプト/work-management-agent-sessions/results/20261214-keyword-http-browser/verification.json)を参照する。

## 目的と範囲

Stage 10Dでは、実ブラウザからFrontend、Backend、MySQLまでの主要導線をPlaywrightで確認する。
入力境界、permission全組合せ、日付計算、SQL制約、rollbackは既存のJUnit、MockMvc、Testcontainers MySQL、Vitestを正本とし、
E2Eへ重複して大量実装しない。

Stage 10D-1のChromium smokeは次を確認する。

- 未認証のログイン画面
- 未認証利用者が保護画面からログインへ戻ること
- 専用accountによるログインと認証状態fixtureの作成
- Dashboard表示とブラウザ再読込後のSession維持
- 専用DB fixtureのprepare／cleanup
- 失敗時のscreenshot、未認証trace、機密値を除いたconsole／network要約

Stage 10D-2の主要journeyは次を確認する。

- My Tasksの期限3グループと専用Task
- My Tasksから同じTask IDのBoard詳細へのdeep link
- Boardでのタイトル・詳細更新と再読込後の保持
- 同じTask IDを指定したWBS日別実績Dialogへの遷移
- WBSでのHuman Estimate追記、採否・Final Plan反映、完了Task評価と再読込後の監査履歴
- WBSでのfake AI送信確認、明示同意、非同期scheduler、3点提案表示、正式計画不変、quota・原価・入力保持のDB照合
- 更新後タイトル、詳細、WBS code、状態、versionのMySQL inspect
- BoardでのTask作成とkeyboardによる未着手から進行中への列移動
- 移動後の再読込と、2 tabから同じversionを更新した場合の409競合回復
- 先行tabの更新内容、状態、位置、versionのMySQL inspect
- Source ProjectのProject Template captureとsnapshot構造の表示
- member slot mappingを指定した別Projectへの適用と生成Board表示
- Template／生成Projectの構造、日付offset、担当、状態、親子、WBS code、進捗初期値、lineageのMySQL inspect
- 管理者によるロール変更、対象者の既存Session失効、再ログイン後の参照専用permission
- 取消・付与の監査ログ、account version、role集合、Session件数のMySQL inspect
- 本人による勤怠月次提出、確認者による理由必須の差戻し、本人再提出、コメント付き承認、締め担当による締め
- 確認者の締め操作非表示、CLOSED・version 5、勤務／休憩集計、監査順とactorのMySQL inspect

Stage 10D-3の複数browser smokeは次だけをFirefox／WebKitで確認する。

- 未認証ログイン画面
- 未認証で保護routeへ遷移した場合のログイン復帰
- Chromiumで作成した専用storage stateによるDashboard表示
- 認証済みDashboard再読込後のSession維持

入力、競合、権限変更、勤怠等の主要journeyはChromiumを正本とし、同じ業務assertionをbrowser数だけ複製しない。

## 初回セットアップ

Node.js 24とRancher Desktopを起動し、Frontendで依存とChromiumを導入する。

```bash
cd /home/ken/workspace/todo/todo-frontend
npm ci
npm run test:e2e:install
```

Firefox／WebKitを含むrelease対象browserは次で導入する。Ubuntu dependencyの導入時はsudo passwordが必要になる。

```bash
npm run test:e2e:install:release
```

Playwright MCPの導入有無は、repositoryのE2E実行条件ではない。MCPは対話的な画面調査に利用できるが、
CIと再現可能な回帰は`@playwright/test`と`playwright.config.ts`を正本とする。

## ローカル実行

Backend repositoryでMySQLを起動する。

```bash
cd /home/ken/workspace/todo/todo-backend
docker compose up -d mysql
```

同じrepositoryでBackendを起動する。繰り返しTask schedulerはsmoke対象外の非同期更新を避けるため停止する。
AI見積もりは固定IDの`wbs-browser`だけを許可し、外部通信しないfake gatewayで非同期導線を確認する。

```bash
SPRING_PROFILES_ACTIVE=local,docker \
WORK_MANAGEMENT_TASK_RECURRENCE_SCHEDULER_ENABLED=false \
AI_ESTIMATION_GATEWAY=fake \
AI_ESTIMATION_PROVIDER_CODE=fake \
AI_ESTIMATION_MODEL_IDENTIFIER=fake-effort-v1 \
AI_ESTIMATION_SCHEDULER_ENABLED=true \
AI_ESTIMATION_SCHEDULER_FIXED_DELAY=PT0.2S \
AI_ESTIMATION_SCHEDULER_INITIAL_DELAY=PT0.2S \
WORK_MANAGEMENT_AI_ESTIMATION_DOGFOODING_ACCOUNT_IDS=900000001 \
WORK_MANAGEMENT_AI_ESTIMATION_QUOTA_PERIOD_START=2020-01-01T00:00:00Z \
WORK_MANAGEMENT_AI_ESTIMATION_QUOTA_PERIOD_END=2037-01-01T00:00:00Z \
./mvnw spring-boot:run
```

固定account IDとquota期間は`wbs-journey`のローカル／CI専用fixtureに限る。OpenAI API keyは設定せず、実provider回帰では
使用しない。通常起動ではAI scheduler、gateway、dogfooding allowlistを引き続き既定無効のままにする。

別terminalでFrontendのsmokeを実行する。production buildとVite previewはPlaywrightが自動起動する。

```bash
cd /home/ken/workspace/todo/todo-frontend
npm run test:e2e:smoke
```

Stage 10D-2の主要journeyだけ、またはChromium対象をまとめて実行する場合は次を使用する。

```bash
npm run test:e2e:journeys
npm run test:e2e:chromium
npm run test:e2e:cross-browser-smoke
```

`dashboard-browser`、`my-tasks-browser`、`board-browser`、`project-template-owner`、`recurrence-owner`、
`authorization-admin-browser`、`authorization-target-browser`、`attendance-month-browser`、
`attendance-month-reviewer`、`attendance-month-closer`／`password`は
ローカル回帰専用credentialであり、通常accountや本番credentialを使用しない。E2E開始時に
`scripts/browser-regression/dashboard`、`my-tasks`、`board`、`project-template`、`task-recurrence`、`authorization`、`attendance-month`の
`prepare.sql`を実行し、終了時は
成功・失敗にかかわらず各`cleanup.sql`を実行する。途中でprocessを強制終了してcleanupできなかった場合は、
Backend repositoryで次を実行する。

```bash
docker exec -i -e MYSQL_PWD=work_management_password work-management-mysql \
  mysql --default-character-set=utf8mb4 -u work_management_app todo \
  < scripts/browser-regression/dashboard/cleanup.sql

docker exec -i -e MYSQL_PWD=work_management_password work-management-mysql \
  mysql --default-character-set=utf8mb4 -u work_management_app todo \
  < scripts/browser-regression/my-tasks/cleanup.sql

docker exec -i -e MYSQL_PWD=work_management_password work-management-mysql \
  mysql --default-character-set=utf8mb4 -u work_management_app todo \
  < scripts/browser-regression/board/cleanup.sql

docker exec -i -e MYSQL_PWD=work_management_password work-management-mysql \
  mysql --default-character-set=utf8mb4 -u work_management_app todo \
  < scripts/browser-regression/project-template/cleanup.sql

docker exec -i -e MYSQL_PWD=work_management_password work-management-mysql \
  mysql --default-character-set=utf8mb4 -u work_management_app todo \
  < scripts/browser-regression/task-recurrence/cleanup.sql

docker exec -i -e MYSQL_PWD=work_management_password work-management-mysql \
  mysql --default-character-set=utf8mb4 -u work_management_app todo \
  < scripts/browser-regression/authorization/cleanup.sql

docker exec -i -e MYSQL_PWD=work_management_password work-management-mysql \
  mysql --default-character-set=utf8mb4 -u work_management_app todo \
  < scripts/browser-regression/attendance-month/cleanup.sql
```

## 環境変数

| 変数 | 既定値 | 用途 |
|---|---|---|
| `E2E_BASE_URL` | `http://localhost:8081` | Frontend URL |
| `E2E_BACKEND_PATH` | `../todo-backend` | fixture SQLを持つBackend repository |
| `E2E_MYSQL_CONTAINER` | `work-management-mysql` | Docker MySQL container名 |
| `E2E_DB_NAME` | `todo` | E2E DB名 |
| `E2E_DB_USER` | `work_management_app` | ローカルE2E DB利用者 |
| `E2E_DB_PASSWORD` | `work_management_password` | ローカルE2E DB password |
| `E2E_LOGIN_ID` | `dashboard-browser` | 専用ログインID |
| `E2E_MY_TASKS_LOGIN_ID` | `my-tasks-browser` | My Tasks主要journey専用ログインID |
| `E2E_BOARD_LOGIN_ID` | `board-browser` | Board主要journey専用ログインID |
| `E2E_PROJECT_TEMPLATE_LOGIN_ID` | `project-template-owner` | Project Template主要journey専用ログインID |
| `E2E_PROJECT_TEMPLATE_MEMBER_ACCOUNT_ID` | 未設定 | 外部fixture利用時のMEMBER slot用account ID |
| `E2E_TASK_RECURRENCE_LOGIN_ID` | `recurrence-owner` | 繰り返しTask主要journey専用ログインID |
| `E2E_AUTHORIZATION_ADMIN_LOGIN_ID` | `authorization-admin-browser` | 権限変更journeyの管理者ログインID |
| `E2E_AUTHORIZATION_TARGET_LOGIN_ID` | `authorization-target-browser` | 権限変更journeyの変更対象者ログインID |
| `E2E_ATTENDANCE_MONTH_EMPLOYEE_LOGIN_ID` | `attendance-month-browser` | 勤怠月次journeyの本人ログインID |
| `E2E_ATTENDANCE_MONTH_REVIEWER_LOGIN_ID` | `attendance-month-reviewer` | 勤怠月次journeyの確認者ログインID |
| `E2E_ATTENDANCE_MONTH_CLOSER_LOGIN_ID` | `attendance-month-closer` | 勤怠月次journeyの締め担当ログインID |
| `E2E_PASSWORD` | `password` | 専用account password |
| `E2E_SKIP_DATABASE_FIXTURE` | 未設定 | 外部環境がfixtureを準備済みの場合だけ`true` |

`localhost`と`127.0.0.1`を混在させない。Spring Session CookieとBackend CORSは`http://localhost:8081`を前提とする。

## 証跡と機密情報

認証状態は`playwright/.auth`配下のaccount別fileへ一時保存し、directory全体を`.gitignore`対象にする。test終了時に
全fileを削除し、GitHub Actions artifactへ含めない。これらのfileにはSession Cookieが含まれるため、内容を表示、
共有、commitしない。

未認証smokeは失敗時だけtraceを残す。認証済みsmokeはCookieやHeaderの混入を避けるためtraceを無効にし、
screenshotと安全な診断要約を使用する。診断要約へ保存するのは次だけである。

- consoleのwarning／error種別と発生元path
- 失敗RequestのHTTP method、queryを除いたpath、browser error種別
- HTTP 4xx／5xxのstatus、method、queryを除いたpath

console本文、Request／Response body、header、Cookie、password、Session ID、OAuth tokenは保存しない。
認証済みtraceが必要になった場合は、SessionとCSRFを確実にredactできる処理を先に追加する。

## CI

Backend repositoryは非公開、Frontend repositoryは公開のため、追加のrepository tokenを作らずBackend CI側から
Frontend `master`をcheckoutする。Backend `verify`成功後にMySQL、Backend、production preview、Chromiumを起動して
smokeと主要journeyを1 worker・retryなしで実行する。Frontend CIは型検査、Vitest、production buildを従来どおり担当する。
push／Pull RequestではChromiumを実行し、毎週日曜02:00（Asia/Tokyo）のscheduleと`workflow_dispatch`では
Chromiumに加えてFirefox／WebKit smokeを実行する。CIは`playwright install --with-deps`でbrowser実行libraryも導入する。
失敗時だけ安全なtrace、screenshot、診断JSONを7日間保存する。
認証状態file、Backend log、HTML reportはartifactへ含めない。

不安定なtestをretryで隠さない。失敗時はtrace、screenshot、診断JSONとCI内のBackend起動logを照合し、原因を修正してから
回帰testを残す。

## 次の自動化単位

Stage 10D-2のMy Tasks→Board更新→再読込→WBS反映、Board上のTask作成→列移動→再読込→2 tab競合回復、
Project Templateのcapture→snapshot確認→別Project適用→Board・DB lineage照合、繰り返し規則の停止→再読込→再開と
FAILED生成retry、permission変更による既存Session失効と再ログイン後の参照専用表示、勤怠月次の
提出→差戻し→再提出→承認→締めは自動化済みである。勤怠単独は認証setupを含む11件、既存journeyを含む
Chromium全19件が1 worker・retryなしで成功した。global teardownは通知を含む専用SessionとDB fixtureを削除する。
Stage 10D-2は完了し、次はStage 10D-3でFirefox／WebKitの定期回帰、時間制探索、限定property-based／Fuzz testを扱う。
操作ごとに専用fixtureを分け、固定採番IDに依存せず、必要なDB整合だけをinspect SQLで確認する。

Stage 10D-3の最初の変更単位としてFirefox／WebKitの公開・認証済みsmoke projectと定期／手動CIを追加した。
Firefox単独は共通認証setup 10件とsmoke 3件の計13件、Firefox／WebKit同時実行はsetup 10件とsmoke 6件の計16件が
1 worker・retryなしで成功した。production buildも同じ実行内で成功し、cleanup後の専用accountとSessionは`0,0`だった。
これによりローカルの複数browser gateは完了した。定期CIは同じcommandを`--with-deps`で準備した環境で継続確認する。
