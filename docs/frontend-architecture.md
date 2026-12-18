# Work Management Frontend 構成ガイド

## 方針

Backendの機能別パッケージと対応させ、Frontendも`auth`、`account`、`project`、`task`、`wbs`、
`attendance`、`inquiry`の機能単位へ段階的に整理する。全画面を同時に移動せず、1機能ごとに型検査、
テスト、ビルドを成功させてから次へ進む。

タイピングゲームのcomposable構成は参考にするが、業務画面では最初から細分化しない。画面の状態と操作を`useXxxPage`へまとめ、検索、ページング、フォーム等が独立して再利用できる場合だけ追加分割する。

## 目標構成

```text
src/
├── app/
│   ├── layouts/
│   ├── router/
│   ├── theme/
│   └── views/
├── features/
│   ├── auth/
│   │   ├── api/
│   │   ├── components/
│   │   ├── composables/
│   │   ├── stores/
│   │   ├── types/
│   │   └── views/
│   ├── account/
│   ├── project/
│   ├── task/
│   ├── wbs/
│   ├── inquiry/
│   └── administration/
└── shared/
    ├── api/
    ├── components/
    ├── composables/
    ├── constants/
    ├── types/
    └── utils/
```

## UI基盤（Nuxt UI）

2026-10にVuetify 3からNuxt UI 4（Vite plugin）とTailwind CSS 4へ移行した。計画と経緯はリポジトリ外の`../検討メモ/nuxt-ui-migration-plan.md`に残している。

- `src/app/theme/nuxtUiTheme.ts`: Nuxt UIの全体テーマ。semantic colorとpaletteの対応（primary＝brand、secondary＝plum、neutral＝stone等）と、button・card・入力欄・modal・tabs・badgeの寸法（参考デザインへ移行済み。buttonとtabは大文字表記・字間・固定の高さなし、cardは影の代わりに枠線、入力欄はラベルを欄の上に出す白背景・枠線表示、badgeは高さを余白で決める）と、移行前のまま残しているalert・tableの寸法を定義する。寸法は参考デザインへ段階的に寄せる。
- `src/app/theme/main.css`: Tailwind・Nuxt UIの読込、独自palette（brand・plum）とヘッダー色、白文字とのコントラストを保つsemantic colorの濃さ、elevation影、breakpoint、`page-surface`／`page-container`／`app-table`等の共通utility。
- `src/shared/components`: `StatusAlert`、`AppAlert`、`AppSnackbar`、`AppDataTable`、`SearchField`、`FieldCounter`。
- `src/shared/composables`: 複数機能で使う画面操作の共通処理（`useDialogForm`、`useSyncedDraft`、`AppDataTable`の並べ替え・ページ・選択状態を持つ`useDataTable`）。
- Nuxt UIのcomponent APIを変更・追加するときは、公式MCP `https://ui.nuxt.com/mcp`を開発時のdocumentation serverとして利用できる。Codexでは`codex mcp add nuxt-ui --url https://ui.nuxt.com/mcp`で登録する。これはsource取得や製品実行に必要なdependencyではなく、Work Managementの業務dataへ接続するMCPでもない。
- 静的な`i-mdi-*`名は`test/ut/architecture/bundledIcons.spec.js`で導入済みcollectionと照合する。存在しない名前を外部取得のfallbackへ残さず、見出し/操作アイコンをclient bundleへ含める。

## 各ディレクトリの責務

- `app`: アプリケーション全体のRouter、認証ガード、ヘッダー・メニュー等のレイアウト、NotFound等を置く。
- `views`: 画面全体を組み立て、画面用composableを呼び出す。
- `composables`: 画面状態、入力、検索、登録、画面遷移等の操作を扱う。
- `components`: PropsとEventを中心とする表示部品とし、Backend APIを直接呼ばない。
- `stores`: 認証利用者など、複数画面や画面遷移をまたいで共有する状態だけを保持する。
- `api`: 共通HTTPクライアントを利用してBackend APIを呼び、Vueのreactiveな画面状態を保持しない。
- `types`: 機能固有のRequest / Responseと画面型を置く。
- `shared`: 複数機能から利用するHTTP、共通エラー、表示部品、画面操作の共通composable、定数、純粋関数を置く。

依存方向は原則として`view -> composable -> store/api -> shared/api`とする。`shared`から個別の`features`へ依存させない。

## SessionとCSRFの通信契約

全Requestは`credentials: "include"`でHttpOnlyの`JSESSIONID`を送る。更新前に共通HTTP clientが
`GET /api/v1/csrf`の`headerName`・`parameterName`・`token`を検証し、masked Response tokenを
`X-XSRF-TOKEN`へ設定する。期待値はBackendのSpring Session JDBCに保存される。
`XSRF-TOKEN` Cookieは参照せず、tokenはメモリーだけに保持する。Web Storage・URL・logへ保存しない。

初回の並行更新は1つのtoken取得を共有する。認証状態の破棄または明示再取得で世代を進め、
古い非同期取得の完了でcacheを復元したり、待機していた業務更新を送信したりしない。
取得失敗・不正Responseでは更新を送らず、次の操作で再取得する。
ログイン開始前にcacheを破棄し、ログイン・ログアウト成功後にもtokenを再取得する。
Session失効時は認証表示情報と進行中のtoken取得をともに破棄する。

Cookie値をHeaderへ返すclientは同時移行が必要である。Backendの決定は
[`ADR 0008`](../../todo-backend/docs/adr/0008-session-bound-masked-csrf-token.md)を参照する。

## 現在の移行状況

最初の作業単位として、次を移行した。

- `src/shared/api/httpClient.ts`: `JSESSIONID`とCSRFに対応する共通HTTPクライアント
- `src/shared/components/AppAlert.vue`: 機能に依存しないアラート表示部品
- `src/shared/components/LoadingIndicator.vue`: 機能に依存しない処理中表示部品
- `src/shared/constants/api.ts`: 環境変数で変更可能なBackend接続先とAPIパス
- `src/shared/constants/displayMessages.ts`: Backend本文なしでも使える型付き表示文言catalog
- `src/shared/constants/ui.ts`: data-tableのページ表示定数
- `src/shared/types/error.ts`: Backend共通エラー型
- `src/shared/utils/apiError.ts`: error code／field判定と安全な表示message抽出
- `src/shared/utils/number.ts`: 文字列・数値配列を数値配列へ変換する純粋関数
- `src/shared/utils/businessDate.ts`: 業務タイムゾーン（Asia/Tokyo）と、業務日の「今日」・業務月の範囲。画面の日付の既定値はすべてここから作り、端末のタイムゾーンを使わない
- `src/shared/utils/latestRequest.ts`: 表示対象を素早く切り替える読込で、最後に始めた読込の結果だけを反映するための判定
- `src/shared/types/accountStatus.ts`、`src/shared/utils/accountStatus.ts`: アカウント状態コード（ACTIVE／LOCKED／DISABLED）と表示名・表示色。管理画面とProject参加者表示で共通に使う
- `src/features/dashboard/api/dashboardApi.ts`: permission別Basic Dashboardと資格境界を持つ高度Dashboard API
- `src/features/dashboard/types/dashboard.ts`: My Tasks、通知、Project進捗、本人勤怠、横断EVM／負荷のDashboard契約型
- `src/features/dashboard/composables/useDashboardPage.ts`: Basic／高度Dashboard取得、資格不足、401、再読込、既存画面遷移
- `src/features/dashboard/views/DashboardPage.vue`: PC／スマートフォン向け基本・高度Dashboard
- `src/features/dashboard/utils/dashboard.ts`: 業務日、進捗率、Project roleの表示変換
- `src/features/time-tracking/api/timeTrackingApi.ts`: 現在Timer、開始・停止・取消、本人履歴、Task工数監査API
- `src/features/time-tracking/types/timeTracking.ts`: Timer Session、日別配賦、工数監査のBackend契約型
- `src/features/time-tracking/stores/taskTimer.ts`: 画面を跨ぐ現在Timer、競合回復、停止結果のPinia状態
- `src/features/time-tracking/composables/useTaskTimerHistory.ts`: 本人Timer履歴の期間・paging・認証エラー
- `src/features/time-tracking/composables/useTaskWorkLogAudits.ts`: Task工数監査Dialogのpaging・認可エラー
- `src/features/time-tracking/components/CurrentTaskTimer.vue`: PC／mobile共通headerの経過表示・停止・取消
- `src/features/time-tracking/components/TaskTimerActionButton.vue`: My TasksとTask詳細が共有する開始・停止操作
- `src/features/time-tracking/components/TaskTimerHistoryDialog.vue`: 本人Timer Session履歴Dialog
- `src/features/time-tracking/components/TaskWorkLogAuditDialog.vue`: 手入力・Timer反映の工数監査Dialog
- `src/features/time-tracking/utils/timeTracking.ts`: 経過秒、JST日時、工数、状態・監査表示の純粋変換
- `src/app/layouts/AppHeader.vue`: アプリケーション共通ヘッダー
- `src/app/layouts/AppSideMenu.vue`: 認証利用者のロールに応じた共通メニュー
- `src/app/router/index.ts`: Router生成とSession認証ガード
- `src/app/router/routes.ts`: ルート定義と画面単位の遅延読み込み
- `src/app/router/router.d.ts`: Routerの認証要否メタデータ型
- `src/app/router/routerViewKey.ts`: `RouterView`のkey。route paramの`projectId`が変わったら画面を作り直し、前のProjectの表示・Dialog・遅れて届くResponseを残さない
- `src/app/views/NotFoundPage.vue`: NotFound画面
- `src/features/auth/api/authApi.ts`: Session確認、ローカルログイン、ログアウト、GitHub OAuth2開始URL
- `src/features/auth/stores/user.ts`: 画面遷移をまたいで共有する認証利用者とロール・権限
- `src/features/auth/composables/useLoginPage.ts`: ログイン画面の状態、Session復元、入力送信、OAuth2エラー表示
- `src/features/auth/views/LoginPage.vue`: composableを利用して表示を組み立てるログイン画面
- `src/features/account/api/accountApi.ts`: アカウントAPI（`/api/v1/accounts`）の一覧・詳細・登録・更新・削除・退会
- `src/features/account/stores/account.ts`: アカウント一覧とAPI実行中状態
- `src/features/account/types/account.ts`: アカウントAPIのRequest / Response型
- `src/features/account/composables/useAccountListPage.ts`: アカウント一覧、選択ID、ページング、削除、設定画面への遷移
- `src/features/account/views/AccountListPage.vue`: composableを利用して表示を組み立てるアカウント一覧画面（`/accounts`）
- `src/features/account/composables/useAccountDetailPage.ts`: アカウント詳細取得、登録・更新フォーム、確認モーダル
- `src/features/account/composables/useAccountCancelPage.ts`: 退会パスワード入力、退会処理、エラー表示
- `src/features/account/components/AccountUpsertConfirm.vue`: アカウント登録・更新の確認部品
- `src/features/account/utils/accountForm.ts`: アカウント詳細Responseからフォーム、フォームから登録・更新Requestへの変換（ロールは送らない）
- `src/features/account/views/AccountDetailPage.vue`: アカウント登録・アカウント設定画面（`/accounts/detail/:id?`）
- `src/features/account/views/AccountCancelPage.vue`: 退会画面（`/accounts/cancel/:id`）
- `src/features/task/api/myTaskApi.ts`: My Tasks（本人担当のProject Task）の一覧・完了API
- `src/features/task/api/taskSearchApi.ts`: Project横断Task検索、候補、本人Saved View CRUD
- `src/features/task/types/myTask.ts`: My Tasks APIのResponse型
- `src/features/task/types/taskSearch.ts`: Task検索・候補・Saved ViewのRequest / Response型
- `src/features/task/composables/useMyTasksPage.ts`: Backend認可済み本人Taskの期限グループ・今週表示、完了、Board詳細遷移
- `src/features/task/composables/useTaskSearchPage.ts`: 横断検索、候補、表示列、本人Saved View、競合回復
- `src/features/task/components/TaskPriorityBadge.vue`: Project Task（My Tasks・Task検索・Dashboard）の優先度badge（Boardと同じ色）
- `src/features/task/utils/taskDisplay.ts`: Project Taskの優先度の表示名・色、残り日数の表示変換
- `src/features/task/views/MyTasksPage.vue`: Project横断の本人担当・未完了Task一覧
- `src/features/task/views/TaskSearchPage.vue`: 認可済みProjectのTask検索とSaved View画面。期限補助表示は`completed`の完了列判定を優先し、中立色の「完了」を表示する。未完了だけを超過/今日/残日数で表示し、進捗率や列コードから完了を推測しない（[検証](task-search-deadline-verification.md)）。
- `src/features/task-list/`: Task一覧（`/api/v1/task-list/*`）の画面。担当者ごとに、利用中の全ProjectのTaskを一覧・カレンダーで見て、登録・更新・完了する。Board・WBS等のProject Task（`src/features/task/`）と混ざらないよう分けて置く
  - `api/taskListApi.ts`（`TaskListApi`・`TaskListApiError`）: 一覧・詳細・カレンダー・完了・登録更新API
  - `stores/taskList.ts`: 画面のAPI呼び出しと通信中状態
  - `types/taskList.ts`: Request / Response型（snake_caseの項目を含む）
  - `composables/useTaskListPage.ts`・`useTaskListDetailPage.ts`・`useTaskCalendarPage.ts`: 一覧（検索・完了）、詳細（登録・更新・確認）、カレンダー
  - `components/TaskListSearchCard.vue`・`TaskListUpsertConfirm.vue`・`TaskListPriorityBadge.vue`: 検索条件、登録更新の確認、重要度badge
  - `utils/taskListForm.ts`・`taskCalendar.ts`・`taskListDisplay.ts`・`apiErrors.ts`: フォーム変換、FullCalendar変換、表示変換、error code
  - `views/TaskListPage.vue`・`TaskListDetailPage.vue`・`TaskCalendarPage.vue`: 一覧・登録更新・カレンダー画面（`/tasks/list`・`/tasks/list/:id`・`/tasks/register`・`/tasks/calendar`）
  - 2026-10-30に、旧Todo画面（`src/features/todo`、`/todo/*`、`/api/v1/todo/*`）を機能を変えずにTask一覧へ改名した。この資料と`browser-regression-checklist.md`の日付付きの記録は、当時の名前のまま残している
- `src/features/project/api/projectApi.ts`: Project一覧・詳細・Board参照、Project更新・archive、member管理API
- `src/features/project/api/projectTemplateApi.ts`: 本人所有Project Templateのcapture・一覧・詳細・更新・archive・適用API
- `src/features/project/types/project.ts`: Project・Project member・Board・Taskの新API契約型
- `src/features/project/types/projectTemplate.ts`: Project Template snapshot、member slot mapping、適用Request／Response型
- `src/features/project/composables/useProjectListPage.ts`: Project一覧、検索、Board遷移
- `src/features/project/composables/useProjectSettingsDialog.ts`: Project基本情報、archive、member追加・role変更・除外、409再取得
- `src/features/project/composables/useProjectTemplateCapture.ts`: Boardからのcapture Dialog状態、入力検証、認証・機能資格エラー
- `src/features/project/composables/useProjectTemplatePage.ts`: 本人Templateの一覧・詳細・header編集・archive・Project適用・競合回復
- `src/features/project/utils/apiErrors.ts`: Project一覧・設定・member管理が表示契約を持つerror code集合と409回復優先status
- `src/features/project/utils/projectMember.ts`: Project参加者の表示名・状態付きラベル、担当者選択肢（既定はACTIVEだけ）、アカウントIDからの表示名解決
- `src/features/project/components/ProjectSettingsDialog.vue`: Task Boardから開くProject設定・member管理Dialog
- `src/features/project/components/ProjectTemplateCaptureButton.vue`: OWNER／SYSTEM_ADMIN向けProject snapshot保存Dialog
- `src/features/project/views/ProjectListPage.vue`: 参照可能なProjectのカード一覧
- `src/features/project/views/ProjectTemplatePage.vue`: Template snapshot参照、管理、member slot mapping、Project生成画面
- `src/features/project/utils/projectTemplateDate.ts`: Project Template date inputの実在日付検証（日付の既定値は`src/shared/utils/businessDate.ts`の業務日）
- `src/features/task/api/projectTaskApi.ts`: Project配下のTask詳細・登録・更新・移動・archive API
- `src/features/task/composables/useTaskBoardPage.ts`: Board画面の統括。Project詳細・Boardの読込、`?taskId=`のTaskを開く処理、APIエラーの表示（401のSession破棄、403・404で古い画面を破棄）、409後の再取得と、下記の領域別composableの配線
- `src/features/task/composables/taskBoardPageContext.ts`: 領域別composableへ渡す画面共通の状態・操作（Project ID、Project、Board、画面上部message、Board再取得、エラー処理）の型
- `src/features/task/composables/useTaskBoardPermissions.ts`: Project単位の操作の可否（permission・Project role・Projectの状態から決まる作成・更新・移動・archive・コメント投稿・Template保存等）
- `src/features/task/composables/useTaskEditor.ts`: Task作成・編集Dialog（詳細の読込、入力チェック、登録・更新、archive、閉じたときの`?taskId=`の除去、WBSの日別実績への遷移）と、開いたTaskごとの可否
- `src/features/task/composables/useTaskBoardMove.ts`: Taskの移動（dragの楽観表示と失敗時の復元、キーボードでの上下左右移動とフォーカスの復元）
- `src/features/task/views/TaskBoardPage.vue`: 標準列とTaskカードを表示するProject Board画面
- `src/features/wbs/api/wbsApi.ts`: Project単位のWBS参照・Task更新・Task見積もり・Task依存関係・Task日別予定実績・workload・稼働日calendar・baseline・EVM・週次／月次Excel API
- `src/features/wbs/types/wbs.ts`: WBS Response、実績期間を含む更新Request、Task見積もり、Task依存関係、日別予定実績、workload、稼働日calendar、baseline、EVM、Excel帳票、階層表行、Gantt adapterの型
- `src/features/wbs/utils/apiErrors.ts`: WBSが表示契約を持つerror code集合、409回復時に優先するHTTP status、契約済みcodeだけを表示するmessage解決（`resolveWbsErrorMessages`）
- `src/features/wbs/utils/taskDependency.ts`: 依存関係のTask表示名・一覧行・追加Formの検証とFinish-to-Start Request変換
- `src/features/wbs/utils/taskWorkLog.ts`: 日別実績Form、主要制約検証、登録・更新Request、工数表示への変換
- `src/features/wbs/utils/wbsForm.ts`: 実績期間を含む編集Form変換、循環しない親候補、入力検証、更新Request変換
- `src/features/wbs/utils/wbsTree.ts`: flat listの安全な階層化とnullableな実績期間を含む表示変換
- `src/features/wbs/utils/wbsGantt.ts`: 階層行から循環を除いたDHTMLX Gantt data・表示期間・予定実績tooltip・読取り専用依存線への変換
- `src/features/wbs/utils/workingCalendar.ts`: calendar期間・対象変換、例外Form、主要制約検証、登録更新Request、表示名変換
- `src/features/wbs/composables/useWbsPage.ts`: WBS画面の統括。Project・WBS・依存関係・baselineのスナップショット取得、権限判定、401処理、Board遷移と、下記の領域別composableの配線
- `src/features/wbs/composables/wbsPageContext.ts`: 領域別composableへ渡す画面共通の状態・操作（Project ID、Project、WBS、階層行、権限、画面上部message、Session失効処理）の型
- `src/features/wbs/composables/useWbsTaskEditor.ts`: Task編集Dialogと409時のWBS再取得
- `src/features/wbs/composables/useTaskEstimates.ts`: 通常Taskの変更不能なHuman／AI Estimate履歴、Human Estimate追記、一回限りの採否・Final Plan反映、完了Task評価revision、競合回復
- `src/features/wbs/composables/useWbsDependencies.ts`: Task依存関係の追加・削除・競合時の画面全体再取得。操作結果はcard内のmessageへ出し、MEMBERは本人担当Taskだけを端点にできる
- `src/features/wbs/components/WbsDependencyCard.vue`: Task依存関係の一覧・追加ボタン・削除ボタン・操作結果を表示するcard
- `src/features/wbs/composables/useWbsWorkload.ts`: 担当者別workloadの取得
- `src/features/wbs/composables/useWbsWorkingCalendar.ts`: 稼働日calendarの表示対象・編集可否・例外の登録・更新・削除
- `src/features/wbs/composables/useWorkingDayEditForm.ts`: 稼働日例外DialogのForm作り直し、種別切替時の分数補正、対象の表示文言
- `src/features/wbs/composables/useTaskExecutionComparison.ts`: 通常Task・本人・期間の設定別実績比較と停止Timer設定の追記。設定は申告値で、未知のmodel等を補完せず、手入力・後編集差とschemaを分ける。401は共通処理、保存後と409は正本再取得、古い応答は破棄する
- `src/features/wbs/components/TaskExecutionComparisonDialog.vue`: WBS行の「本人の設定別実績」から期間合計・日次設定内訳・現行実績との差・元進捗履歴と申告formを表示する。formの同期・close・submitは`useDialogForm`、APIは専用composableへ委ねる
- `src/features/wbs/components/ProgressMeasurementSource.vue`: 元計測のV1収集値と任意の実宣言診断。未収集を0件へ補完せず、保存時点の値を表示する。
- `src/features/wbs/api/taskExecutionApi.ts`／`types/taskExecution.ts`／`utils/taskExecution.ts`: Backendの本人比較・追記契約と公開入力の上限・null変換。設計正本はBackend `docs/task-execution-comparison-design.md`
- `src/features/wbs/composables/useTaskEffortPlans.ts`／`useTaskWorkLogs.ts`: 通常Taskの日別予定／日別実績Dialog
- `src/features/wbs/composables/useWbsBaselines.ts`: baselineの一覧・比較・作成・有効化
- `src/features/wbs/composables/useWbsEarnedValue.ts`／`useWbsReportExport.ts`: EVMの取得／週次・月次Excel帳票のdownload
- `src/features/wbs/composables/useWbsEstimateAccuracy.ts`: 完了済み通常Taskの予定工数と実績工数、最新完了評価revisionのHuman／Finalを比べた見積もり精度の取得（Backend `GET /wbs/estimate-accuracy`）
- `src/features/wbs/composables/useEstimateAccuracyChart.ts`、`src/features/wbs/utils/estimateAccuracy.ts`: 見積もり精度の散布図の座標・目盛り・tooltip対象、評価revision比較の割合・sample境界・期間の表示文言（APIは呼ばない）
- `src/features/wbs/components/WbsEstimateAccuracyCard.vue`: 絶対誤差の平均・中央値、見積もりどおりの割合・偏りの向き、散布図（予定どおりの対角線と±許容割合の帯）、誤差の大きい順の一覧
- `src/features/wbs/components/WbsEstimateOutcomeComparison.vue`: Human Estimate revisionの採否進捗、Taskごとの最新評価revisionによるHuman Estimate／Final Planの同一Task比較、絶対誤差の平均・中央値、許容範囲内率、偏り、Human欠損、実績期間、実利用支援mode別の観測Actual・精度、誤差理由の分布
- `src/features/wbs/components/WbsEarnedValueCard.vue`: 基準日指定、Project EVM summary、警告、Task明細の表示
- `src/features/wbs/components/WbsReportExportCard.vue`: EVMと共有する基準日、週次／月次Excel download、処理中・error表示
- `src/features/wbs/utils/earnedValue.ts`: Backend確定済みEVM値の入力日検証と表示整形
- `src/features/wbs/components/WbsDependencyCreateDialog.vue`: Finish-to-Start依存関係を追加する入力Dialog
- `src/features/wbs/components/WbsTaskEditDialog.vue`: 階層・Task種別・予定・進捗・実績期間を更新するDialog
- `src/features/wbs/components/WbsGanttChart.vue`: 予定期間・実績期間tooltip・進捗・milestone・Finish-to-Start依存線の読取り専用Gantt
- `src/features/wbs/components/TaskWorkLogDialog.vue`: 通常Taskの日別実績一覧・合計・登録・編集Dialog
- `src/features/wbs/components/TaskEffortPlanDialog.vue`: 通常Taskの日別予定・配賦状況・登録・編集Dialog
- `src/features/wbs/components/TaskEstimateDialog.vue`: 通常Taskの単一点／3点Human Estimate入力、未採否revisionの採否確定、完了Task評価、revision・採否・評価監査履歴Dialog
- `src/features/wbs/components/TaskWorkloadCard.vue`: Projectの期間・担当者別予定実績差分
- `src/features/wbs/components/WorkingCalendarCard.vue`: Project共通・個人例外を切り替える稼働日calendar一覧
- `src/features/wbs/components/WorkingDayEditDialog.vue`: 稼働日例外の登録・version付き更新Dialog
- `src/features/wbs/views/WbsPage.vue`: Boardと同じTaskを表示する階層表・Gantt切替・日別予定実績・workload・稼働日calendar・baseline・EVM・Excel帳票入口画面
- `src/features/notification/api/notificationApi.ts`: 通知一覧・一括既読・管理者お知らせ発行API
- `src/features/notification/types/notification.ts`: イベント型通知、導出型警告、badge、既読、お知らせ入力のAPI契約型
- `src/features/notification/composables/useNotificationCenter.ts`: ベルの取得・既読・画面遷移と非polling更新契機。既読はBackendへ開いた時に保存し、一覧の未読の印は閉じるまで残す
- `src/features/notification/composables/useExpandableNotificationMessages.ts`: 遷移先のない通知（管理者お知らせ）の本文を押して全文表示する開閉状態。ベルとDashboardで共有
- `src/features/notification/components/NotificationBell.vue`: 全認証画面の未読・未解決badgeと通知一覧
- `src/features/notification/composables/useAnnouncementManagementPage.ts`: 管理者お知らせ入力、UTC変換、送信、認証・入力エラー処理
- `src/features/notification/views/AnnouncementManagementPage.vue`: SYSTEM_ADMIN向け全利用者お知らせ配信画面
- `src/features/inquiry/api/inquiryApi.ts`: 問い合わせ送信API
- `src/features/inquiry/types/inquiry.ts`: 問い合わせAPIのRequest / Response型
- `src/features/inquiry/composables/useInquiryFormPage.ts`: 問い合わせ入力、送信、成功・入力エラー・接続エラー表示
- `src/features/inquiry/views/InquiryFormPage.vue`: composableを利用して表示を組み立てる問い合わせ画面

認証・会員・Task・問い合わせ機能、共通表示部品、レイアウト、Router、定数、utility、型宣言の配置整理は完了した。各業務画面は1画面につき1つのcomposableを使用し、複数画面で共有しない問い合わせの処理中状態はStoreではなく画面composableで管理する。全ルートを動的importへ変更したことで、従来約608KBだった単一JavaScriptは初期共通約151KB、最大のカレンダー画面約261KBへ分割され、500KB超の警告を解消した。API接続先は`VITE_API_BASE_URL`で環境別に設定し、未使用utility・テスト・Viteロゴも削除した。

2026-08-11にBackendと同時起動してブラウザ回帰確認を行い、ローカルログイン、再読み込み後のSession復元、会員一覧・詳細、Todo一覧・詳細・カレンダー、問い合わせフォーム、ログアウト後の保護ルート拒否が正常であることを確認した。詳細は[ブラウザ回帰チェックリスト](browser-regression-checklist.md)に記録する。Frontendの構成移行と画面表示回帰は一区切りとし、次は管理者向け権限管理API・画面と監査ログ基盤の設計へ進む。

2026-08-14にTodo画面をBackendのPrincipal認可へ追従させた。Session APIの`permissionCodes`を型付きでStoreへ保持し、Todo一覧・詳細・カレンダーは`TASK_READ_ALL`または`TASK_READ_OWN`、新規登録は`TASK_WRITE_ALL`または`TASK_WRITE_OWN`をRouterメタデータで事前検査する。メニュー、完了ボタン、登録更新ボタンも同じpermissionで表示を制御し、読取専用利用者の詳細フォームはreadonlyにする。旧数値`role`をTodo Requestと画面判定から削除し、新規Todoの所有者初期値は固定会員IDではなく0としてBackendに認証主体の解決を委ねる。Frontendの制御は利用者向け表示のためであり、最終認可はBackendの`@PreAuthorize`と`TaskAuthorizationLogic`が行う。

管理機能は`src/features/administration`へ追加する。最初はアカウント一覧とロール編集を同じ`useAccountAdministrationPage`で扱い、監査ログ一覧だけを`useAuthorizationAuditListPage`へ分ける。Backend APIとOpenAPI定義が安定してから画面を追加し、Routerの表示制御だけに依存せずBackend permissionで認可する。

2026-08-14にBacklog風MVPのFrontend入口として、Project一覧とProject Boardを追加した。Project一覧は`PROJECT_READ`、Boardは`TASK_READ`をRouterの事前案内に使用する。BoardではBackendから返された標準列とTaskカードを表示し、`TASK_CREATE`または`TASK_UPDATE`を持つ利用者だけがTask Dialogを保存できる。編集開始時はTask詳細APIから最新versionを取得し、409競合時はDialogを閉じて最新Boardを再取得する。

同日に`vuedraggable 4`を追加し、`TASK_MOVE`専用APIへ列移動と列内並び替えを接続した。Ghost-PDF5と同系統のライブラリだがCDNでは読み込まず、npmとViteでversionを固定してTypeScriptの検査対象にする。ドラッグ開始時にBoardを複製し、移動後の直前・直後Task IDと移動前versionをBackendへ送信する。成功時はFrontend上の仮順序を使い続けず、Backendが再採番して返したBoardへ置き換える。403・接続失敗ではドラッグ前の順序へ戻し、409競合では仮順序を破棄して最新Boardを再取得する。system permissionに加えてProject roleがOWNERまたはMANAGERの利用者だけに移動ハンドルを表示し、MEMBERには表示しない。既存Todo画面は移行期間中の互換機能として残し、Project Taskへデータ移行するまでは削除しない。

Task archiveはTask詳細Dialogから確認Dialogを経由して実行し、`TASK_ARCHIVE`とProject roleの両方で操作表示を制御する。Task詳細取得時点のversionをDELETE APIへ渡し、成功後はBackendからBoardを再取得して対象Taskが除外されたことを確定する。409競合では古いTask詳細を閉じて最新Boardを表示する。物理削除やFrontend配列だけの削除は行わず、Backendの論理archiveを唯一の確定状態とする。

Task移動はpointer操作だけに限定せず、移動ハンドルへフォーカスした方向キー操作にも対応する。上下キーは同じ列で1件移動し、左右キーは隣接列の末尾へ移動する。列または並び順の端ではAPIを呼ばない。keyboard操作もdragと同じ`TASK_MOVE`、Project role、version、前後Task ID、失敗復元、409再取得処理を使用し、Frontend独自の確定状態を作らない。

Project設定とmember管理はTask Boardから開く1つのDialogと`useProjectSettingsDialog`へまとめる。Project名・説明の更新、ACTIVEからARCHIVEDへの変更、member追加・role変更・除外を扱い、操作ごとの小さなcomposableへは分割しない。Project／memberのversionをBackendへ送り、409では古いフォームを確定せず最新Project詳細を再取得する。最後のOWNERの降格・除外は画面でも抑止して理由を表示するが、同時操作を含む最終判定はBackendのtransactionへ委ねる。自己除外は204 Responseを確定結果として扱い、削除後に取得不能となるProject詳細を要求せずProject一覧へ遷移する。archive成功後は親BoardのProject詳細をResponseで差し替え、Task操作を参照専用へ切り替える。

WBSは`src/features/wbs`へ独立させる。Backendが返すTask flat listを`parentTaskId`でpreorderへ変換し、親欠損や循環があってもTaskを消さず1回だけ表示する。Boardと同じTask IDを正本とし、WBS専用のTask Storeや編集状態は作らない。`useWbsPage`ひとつで読込、階層変換、エラー、Board遷移を扱う。

2026-10-26に、約2,700行へ増えた`useWbsPage`を領域別composableへ分割した。`useWbsPage`は統括として残り、各composableの戻り値を分割前と同じ名前で返すため、`WbsPage.vue`は変更していない（契約は`useWbsPage.spec.js`の戻り値テストで固定）。領域別composableは`WbsPageContext`で画面共通の状態を受け取り、領域をまたぐ処理（日別予定・実績・稼働日例外の変更後のworkload再取得、workloadの401時の日別予定・実績Dialogのclose、baseline変更時のEVM破棄、依存関係の競合時の画面全体再取得）は各composableのoptionsのcallbackで`useWbsPage`から配線する。テストは領域ごとのspecへ分け、共通mock・fixtureは`test/ut/features/wbs/composables/wbsPageTestSupport.js`に置く。

2026-10-29に、約1,000行の`useTaskBoardPage`も同じ形で分割した。`useTaskBoardPage`は統括として残り、Project単位の可否（`useTaskBoardPermissions`）、Task作成・編集Dialog（`useTaskEditor`）、Taskの移動（`useTaskBoardMove`）の戻り値を分割前と同じ名前で返すため、`TaskBoardPage.vue`は変更していない（契約は`useTaskBoardPage.spec.js`で固定）。領域別composableは`TaskBoardPageContext`で画面共通の状態とエラー処理を受け取る。401・403・404で画面を片付けるときは、統括がDialogの破棄（`discardTaskEditor`）とドラッグ前Boardの破棄（`discardDragSnapshot`）を呼ぶ。

2026-08-22にWBS階層表へTask編集Dialogを追加した。親候補はSummaryだけとし、編集中Task自身と全子孫を除いて明らかな循環をFrontendでも抑止する。予定日、整数分の予定工数、0から100まで小数第2位の進捗率、Milestoneの同日・0分制約を送信前に検証するが、Project状態、親Taskの最新状態、子Task有無、同時更新はBackendを最終判定とする。更新は取得時点のversionを含む`PUT /api/v1/projects/{projectId}/wbs/tasks/{taskId}`を使用し、成功時はResponse全体、409時は再取得した最新WBSで画面を差し替える。Ganttのdrag・resize・progress直接変更は引き続き無効とする。

同日にTask依存関係V3へFrontendを接続した。一覧はWBS Taskと並行取得し、`TASK_UPDATE`を持つ利用者だけがFinish-to-Startと0以上の整数分待ち時間を追加・削除できる。未選択、自己参照、同方向重複、待ち時間不正は送信前に案内するが、直接・間接循環、別Project、archive状態、同時操作はBackendを最終判定とする。作成成功時はBackendの一覧Response、削除成功時は204を確定結果とし、削除には取得時点versionを使用する。404・409では古い確認対象を破棄してWBSと依存関係を再取得する。専用fixtureで初期依存、入力拒否、追加、循環拒否、削除、再読込、cleanupまでの実ブラウザ回帰を完了した。

参照専用GanttはDHTMLX Gantt Community 10をcoreから直接組み込む。Vueの有償wrapperやCDNは使用せず、npm lockとMIT Licenseを確認できる状態にする。`WbsGanttChart`は画面切替時だけdynamic importし、通常の階層表へ約622KBのlibrary codeを含めない。Ganttへ渡す親IDは安全なpreorderのdepthから再構成し、循環したBackend dataをlibraryへ伝播させない。予定終了日は画面上で当日を含むため、DHTMLXの排他的終了境界へ1日加算する。

Task依存関係の画面回帰完了後、Backendで確定したFinish-to-StartをDHTMLXのtype `0`へ変換して読取り専用線として表示する。両端Taskのどちらかが現在のWBSにない不整合データは、未解決IDをlibraryへ渡さず除外する。drag、resize、progress変更、link作成は無効のままとし、線の追加・削除は一覧Dialogに限定する。Backendの待ち時間は分単位、DHTMLXの`lag`はGantt duration unitで解釈されるため、単位変換規則が未確定の段階では線へ渡さず一覧へ表示する。自動scheduleは後続工程へ分離する。

2026-08-22に専用fixtureで参照専用Gantt線を実ブラウザ確認した。3件のWBS Taskに対してTask bar 3本、
Finish-to-Start線1本、link作成・編集control 0件を確認し、画面内再読込とブラウザ再読込後も線は1本のままだった。
consoleはwarning 0件、error 0件で、DB cleanup後の再inspectも0件だった。

同日にTask日別実績工数APIへFrontendを接続した。階層表の通常Taskだけに実績Dialog入口を表示し、Dialogを開いたときだけ`GET /api/v1/projects/{projectId}/wbs/tasks/{taskId}/work-logs`を実行する。初期WBS読込ではProject詳細も並行取得し、通常memberには自分、OWNER・MANAGER・SYSTEM_ADMINには全Project memberを作業者候補として提示する。Frontend判定は操作可否の案内であり、Project参加、Task担当、Project role、Task種別の最終認可はBackendが行う。

日別実績Formは存在する業務日、1分以上1440分以下の整数工数、画面へ提示したProject memberを送信前に検証する。新規登録と更新はBackendが返した一覧・合計Responseで差し替え、削除は204確定後だけ対象行を除外して合計を再計算する。更新・削除には一覧取得時点versionを送り、404・409では古い編集・削除対象を破棄して選択中Taskの最新一覧を再取得する。二重送信防止、401 Session破棄、403案内、接続失敗も`useWbsPage`で統一した。実ブラウザ・Docker MySQL回帰は専用fixtureを用意して別作業で実施する。

Task日別予定V5は日別実績と同じ`useWbsPage`へ統合し、通常Taskの予定担当者・予定日・分工数と、Projectの期間・担当者別workloadを扱う。Task全体予定との差は未配賦または過配賦として表示し、予定・実績変更後はworkloadを再取得する。専用fixtureで登録・更新・重複拒否・代理配賦・過配賦・409・再読込・DB inspect・cleanupまで確認済みである。

2026-10-31にHuman Estimate revisionをWBS画面へ接続した。通常Taskの見積もりDialogを開いたときだけ履歴を取得し、単一点または楽観・最頻・悲観の3点見積もり、AI支援方法、取得時点Task versionをBackendへ送る。revision履歴は更新・削除せず、正式予定工数とも分離する。同じResponseで確定した最新Estimate、Final Plan、Actualを並べ、Task versionと正式予定工数も選択Taskへ反映するため、WBS初期取得後にTaskが変わっても古いversionをそのまま再送しない。通常memberは本人担当Task、Project管理者はProject内の通常Taskへ追記できることを画面でも案内するが、Project参加、permission、role、Task種別・archive・version・revisionの最終判定はBackendへ委ねる。404・409ではProject、WBS、依存関係、baselineと選択Taskの見積もり履歴を再取得し、最新Task versionへ置き換える。

同日に、外部AI送信を伴わない見積もり採否を接続した。Dialogは採否監査のないrevisionだけを候補にし、そのまま採用、
調整して採用、却下のいずれかを取得時点Task version付きで送る。成功ResponseのFinal Planとversionを選択TaskとWBS本体へ
同時に反映し、変更前後のFinal Plan、操作前後のversion、確定者、確定日時を監査表へ表示する。保存中はHuman Estimate追加、
採否確定、Dialog closeを相互に抑止し、二重送信を防ぐ。404・409では既存の競合回復を再利用し、確定済みrevisionと最新versionへ
置き換える。採否UIと採否型はprovider名・model名を持たず、将来のAI実行provider変更から採否契約を分離する。

2026-11-14に、同じ見積もりDialogへ外部AIの送信確認、非同期生成受付、状態再取得、構造化提案表示を接続した。
送信確認GETは外部通信を行わず、provider／model、固定allowlistの実際の値、provider側とWork Management側の保持期間、
quota残数を表示する。利用者が送信内容と保持期間へ明示同意した場合だけ、確認時Task version、支援mode、入力SHA-256を
生成受付POSTへ送る。確認後にTask・親子・依存関係が変わった409では古い確認を破棄し、最新WBSと見積もり履歴へ戻す。

状態取得はSpring Sessionの無操作期限を定期Requestで延長しないようpollingせず、利用者の「状態を再取得」操作だけで行う。
成功時は3点値、confidence、根拠、不確定要素を表示し、Backendが保存したAI Estimate revisionを既存履歴へ再取得する。
AI提案は既存の未採否revisionとして扱い、Final Planへ直接反映せず、Human Estimateと同じversion付き採否APIを再利用する。
安定失敗codeは固定案内へ変換し、provider raw payload、API key、内部request key、claim token、原価台帳は型にも画面にも持たない。

実装後はPrettier、ESLint、TypeScript／Vue／E2E型検査、production build、全142 file／1431 Vitestが成功した。
WBS本体へのFinal Plan同期を故意に外すとcomposable testが期待420分に対して480分のまま残る差で失敗し、復元後に成功した。
V32適用済みMySQLとstrict Security構成Backendを使うChromium WBS journeyは認証準備を含む14／14件が成功し、画面操作後の
revision 2の`ADOPTED`、Final Plan 360分、Task version 1をDBで照合した。

続いて、外部AI送信を伴わない完了Task評価を接続した。実績終了日、正のFinal Plan、正のActualがそろった完了済み通常Taskだけに
評価Formを表示し、実際に利用したAI支援方法、集計可能な誤差理由、任意補足、取得時点Task versionを送る。ActualとFinal Planに
差がある場合は理由を必須とし、`OTHER`では空白でない補足も必須にする。画面の検証は早期案内であり、完了状態、認可、最新version、
実績・見積もりsnapshotの最終判定はBackendへ委ねる。評価後は変更不能なrevision履歴を同じDialogへ表示し、Human Estimate、
Final Plan、Actual、実利用支援、誤差理由、実績終了日、評価者、評価時刻を評価時点の組として確認できる。Actual訂正後の再評価は
既存行を更新せず、新しいrevisionとして追記する。UIと型はprovider、model、prompt、送信snapshotを持たない。

実装後はPrettier、ESLint、TypeScript／Vue／E2E型検査、production build、全142 file／1439 Vitestが成功した。
誤差理由の必須条件を故意に反転すると、差あり・差なしの境界を固定したutility test 2件が意図どおり失敗し、復元後に成功した。
V33適用済みMySQLとstrict Security構成Backendを使うChromium WBS journeyは認証準備を含む14／14件が成功した。完了Taskへ
Human Estimate 120分を追加し、Final Plan 120分、Actual 150分、実利用支援`CODING_AGENT`、誤差理由
`TEST_SCOPE_INCREASED`を評価revision 1として保存した。再読込後の画面表示とDB inspect、global teardownも成功した。

続いて既存見積もり精度cardへ、Taskごとの最新評価revisionを使うHuman Estimate／Final Planの比較を追加した。
Humanがある同一Task集合を両指標の母数とし、Human未入力件数、実績終了日範囲、実利用支援mode、誤差理由、差なし件数を
Backend確定値のまま表示する。最低sample件数未満は参考値と案内し、観測値からAI支援の因果効果を断定しない。
完了評価保存後は精度APIを再取得するため、保存成功時点で最新集計へ更新される。古いBackend Responseで
`outcomeComparison`がない場合は、API境界で件数0・空一覧へ正規化する。

実装後はPrettier、ESLint、TypeScript／Vue／E2E型検査、production build、全143 file／1447 Vitestが成功した。
最低sample件数ちょうどを参考値へ含めるmutationはutility testが意図どおり失敗し、復元後に成功した。Chromium WBS journeyは
認証準備を含む14／14件が成功し、評価保存直後と再読込後にHuman／Finalの絶対誤差30分、許容範囲内0／1件、支援mode、
誤差理由の表示とglobal teardownを確認した。

Stage 12Dの平均・中央値併記に合わせ、既存Final Plan × Actualと最新評価revisionのHuman／Final比較へ絶対誤差の算術平均を
追加した。Backendが1分未満を四捨五入した値を表示し、Frontendでは再計算しない。旧Backend Responseに平均がない場合は
API境界でnullへ正規化し、未計算を0分として表示しない。実装後は全143 file／1448 Vitest、Prettier、ESLint、全型検査、
production buildが成功した。平均欄へ中央値を誤って表示するmutationはcomponent testが値差で失敗し、復元後に成功した。
Chromium WBS journeyも14／14件成功し、評価保存直後と再読込後にHuman／Final双方の平均絶対誤差30分を確認した。

実利用支援mode別の比較表は、評価件数とHuman／Finalを比較できるペア件数を分け、平均・中央値絶対誤差、許容範囲内率、
符号付き誤差の中央値と偏り、実績終了日範囲を同じペア集合で表示する。Human未入力だけのmodeは比較不能、最低sample件数未満は
参考値と明示し、支援modeによる短縮・精度向上の因果効果とは表示しない。許容範囲内率の母数にはHuman未入力を含む評価件数ではなく、
Human／Finalを同じActualへ比較できたペア件数を使用する。観測Actualの平均・中央値はHuman未入力を含むmode内の全評価Taskを
母数とし、精度のペア集合とは区別して案内する。旧Backend Responseで観測Actualがない場合はnullへ正規化し、0分と表示しない。
Human Estimate採否は完了評価と母数を混ぜず、Project内のHuman Estimate revision総数、採否済み、未採否、そのまま採用、
調整採用、却下の件数として表示する。完了前Taskも含むrevision単位の運用状況であり、AI提案の採用率とは表示しない。
旧Backend Responseで採否集計がない場合はAPI境界で全件数0・空配列へ正規化する。

Task実績期間V6では、既存Task編集Formへnullableな実績開始日・終了日を追加した。両方未入力は未着手、開始日だけは作業中、開始日と開始日以降の終了日は完了期間として扱う。終了日だけ、存在しない日付、逆転期間はAPI送信前に拒否し、Backendの同じ検証とDB CHECK制約を最終判定とする。階層表は予定期間と実績期間を別列で表示し、Ganttはbarを予定期間のまま維持してHTML escape済みtooltipへ予定・実績を表示する。実績日による進捗率・Board列・完了flagの自動更新は行わない。

稼働日calendar V7は同じ`useWbsPage`へ統合し、Project共通と個人例外を同じcardで対象切替する。初期値は現在月のProject共通calendarとし、通常memberにはProject共通と本人、OWNER・MANAGER・SYSTEM_ADMINには全Project memberを選択肢として提示する。Project共通は管理者だけ、個人例外は本人または管理者だけに編集操作を表示するが、最終認可はBackendへ委ねる。期間は境界を含む366日以内、休日は0分、稼働日は1〜1440分を送信前に検証する。登録・更新Responseは変更した1日だけなので、成功後と404・409競合後は表示期間全体を再取得し、古い例外ID・versionを残さない。

workload容量統合では、Backendが同じ優先順位で解決した`availableMinutes`と、`availableMinutes - plannedEffortMinutes`の`remainingMinutes`、過配賦flagを既存workload行へ追加する。Frontendは稼働可能時間と残容量を分表示し、残容量が負の場合を過配賦、稼働可能0分へ予定がある場合を休日配賦として区別する。予定または実績が存在しない全member・全日付の行は生成せず、既存workloadの応答件数と検索期間上限を維持する。

容量状態の判定は`src/features/wbs/utils/taskWorkload.ts`へ集約し、表示component内へ条件を重複させない。`配賦内`、`過配賦`、`休日配賦`の境界はVitestで個別に固定する。2026-08-29時点で型検査、44 test file・301 Vitest、production buildが成功している。実ブラウザ回帰はBackend／Frontend反映後に専用fixtureで実施する。

稼働日例外の登録・更新・削除が確定した場合、および404・409から最新状態へ回復する場合は、表示中calendarだけでなく現在の検索期間のworkloadも並行再取得する。workloadの稼働可能時間はcalendarから算出されるため、片方だけを更新して古い残容量・過配賦表示を残してはならない。

2026-08-30にStage 7CのEVM参照画面を同じ`useWbsPage`へ追加した。利用者が基準日を指定した場合だけ
`GET /api/v1/projects/{projectId}/wbs/metrics?statusDate=YYYY-MM-DD`を呼び、BAC、PV、EV、AC、SV、CV、
SPI、CPI、計画・出来高進捗率、警告、Task明細を表示する。active baselineがないProjectへ初期表示から409を
出さないため自動集計は行わない。baselineを作成またはactive切替した場合は旧baselineのEVM結果を破棄する。
EVM式と丸めはBackendを正本とし、Frontend utilityは日付検証と表示整形だけを担当する。

EVM APIは警告・Task配列の欠落をAPI境界で空配列へ正規化する。401はSessionを破棄してLoginへ戻し、403、404、
active baselineなしの409、入力エラー、接続失敗はEVM card内へ表示する。TypeScript／Vue型検査、46 test file・
322 Vitest、production buildが成功している。Stage 7C完了には専用fixtureによる実ブラウザ、DB inspect、cleanup、
0件再inspectが残る。

2026-09-05にStage 7D-5の週次／月次Excel downloadを同じ`useWbsPage`へ追加した。帳票cardはEVMの
`earnedValueStatusDate`を共有し、APIへ`.xlsx`の`Accept`と`credentials: 'include'`を指定する。参照専用GETのため
CSRF headerは付けない。BackendがCORSで公開する`Content-Disposition`は安全なASCII `.xlsx`名だけを採用し、欠落・不正時は
Project・期間・基準日から安定fallback名を作る。

download中は週次・月次buttonを両方無効化する。Blob URLは一時anchorのclick後に必ずrevokeし、Blob、URL、
Session情報をPinia・localStorage・sessionStorageへ保存しない。401はSession破棄とLogin遷移、403、404、409、
入力不正、接続失敗は帳票card内へ表示する。API・composable Vitestでbinary request、file name、二重送信防止、
URL解放、401・409を固定した。全46 test file・332 Vitest、TypeScript／Vue型検査、production buildは
すべて成功した。実browser download、
Apache POI再読込、DB照合、cleanupはStage 7D-6へ分離する。

2026-09-05にProject ID 14の専用fixtureでStage 7D-6を完了した。WBS画面から基準日`2026-09-05`の
週次・月次Excelを各1回downloadし、ページ再読込後もWBSとEVMを表示できた。安定表示後のbrowser consoleは
warning 0件、error 0件だった。2 fileはBackendの手動JUnitでApache POI再読込に成功し、固定5 sheet、
週次・月次の期間差、EVM、workload、警告、cell型、formula不在がDB集計値と一致した。fixture cleanup後の
再inspectも0件である。これによりWBS Stage 7のFrontend実装・自動テスト・実ブラウザ回帰は完了した。

2026-09-06にStage 8A-3として`src/features/attendance`を追加した。本人日・月画面は次の5責務を
`useAttendancePage`ひとつへまとめ、画面限定状態のため勤怠専用Pinia Storeは作成しない。

- 表示月の期間一覧と選択日詳細を並行取得する。
- 未打刻日を含む月内全日を画面表示用rowへ変換する。
- 完了済み勤務・休憩区間だけから分単位集計を作り、未終了区間を明示する。
- 出勤・退勤・休憩開始・休憩終了の二重送信を防止する。
- 401でSession破棄、409で最新一覧・日詳細の再取得を行う。

Backendの期間一覧は勤怠日・勤務区間・休憩区間を一括取得するため、Frontendから日数分の詳細Requestを
送らない。未打刻日はDBやAPIで仮作成せず`buildAttendanceMonthRows`が表示だけを補完する。打刻時刻、actor、
対象accountはRequestへ含めず、Backendの確定Responseを正本にする。Router／side menuの
`ATTENDANCE_READ_OWN`とbuttonの`ATTENDANCE_WRITE_OWN`は案内であり、最終認可はBackendへ委ねる。

API client、東京日付、閏月、複数勤務区間集計、未終了区間、composable、二重送信、401、409、routeを
Vitestで固定した。全49 test file・350件、TypeScript／Vue型検査、production buildは成功した。
実データfixture、実browser、DB inspect、cleanupはStage 8A-4へ分離する。

2026-09-06にStage 8B-2として、本人勤怠の月次提出と管理者向け月次確認画面を追加した。本人画面は既存の
`useAttendancePage`へ月次状態、合計、提出・再提出、差戻し理由を統合し、打刻と月次workflowを別Storeへ
二重保持しない。管理画面は`useAttendanceAdministrationPage`ひとつで月・状態検索、account詳細、承認、
必須理由付き差戻し、締めを扱い、操作ごとの小さなcomposableへ分割しない。

Routerとside menuは管理画面を`ATTENDANCE_READ_ALL`で案内する。承認・差戻しは`ATTENDANCE_REVIEW`、締めは
`ATTENDANCE_CLOSE`の有無で操作を表示するが、最終認可はBackendのMethod Securityへ委ねる。全更新は共通HTTP
clientがSession CookieとCSRFを付け、取得時点versionを送る。成功Responseを確定状態とし、409時は古いversionを
残さず詳細と一覧を再取得する。API path・body、差戻し理由必須、二重送信、401、409、RouterをVitestで固定した。

同日の専用3 accountによる実ブラウザ回帰では、DRAFT version 0から提出、理由付き差戻し、再提出、
コメント付き承認、締めを順に実行してCLOSED version 5まで確認した。確認者には締め操作を表示せず、本人画面へ
差戻し理由を表示できた。DB監査5件は画面操作順・actor・versionと一致し、console warning・errorは0件、
cleanup後の専用6 countもすべて0件だった。これによりStage 8B-2は完了し、次のFrontend作業はStage 8C-2の
締め後修正申請画面である。先にStage 8C-1のBackend契約とAPIを確定する。

2026-09-12にStage 8C-2として、本人勤怠画面へ現在勤怠を初期値にした全置換修正申請、勤務日別履歴、
PENDING取消を追加した。画面再読込後の履歴と取消用versionをFrontendへ保存せず、本人・勤務日限定のGETから
復元する。Asia/Tokyoの`datetime-local`とoffset付きAPI日時の変換、期間相関、重複検査は
`attendanceCorrection.ts`へ集約し、Backendの最終検証と同じ主要境界を送信前にも案内する。

管理者画面は既存`useAttendanceAdministrationPage`ひとつに修正申請を統合した。状態別一覧、申請選択時の
対象account月取得、現在勤怠と申請snapshotの比較、承認、必須理由付き却下を扱う。
`AttendanceCorrectionDialog`と`AttendanceCorrectionAdministration`はProps／Emit中心でAPIを呼ばず、
非同期状態、認証、二重送信、409回復は画面composableへ残す。

画面事前検証はBackend契約と同じく、勤務開始を対象日のAsia/Tokyo日付へ限定し、退勤と勤務内休憩は翌日へ
跨げる。管理画面の修正審査領域は`ATTENDANCE_REVIEW`保持者だけへ表示する。

同日の実ブラウザ回帰では申請、再読込後のPENDING復元、取消、再申請、現在値との比較、承認、理由必須の却下を
確認した。承認後は本人画面へAPPROVED、退勤18:30、承認後メモと審査コメントが反映された。利用者が
`datetime-local`を編集すると秒が省略される実ブラウザ固有の境界を検出したため、offset変換時に秒のない入力へ
`:00`を補完し、秒あり入力を変えないutility testを追加した。最終DBは3申請・6監査、cleanup後0件となり、
Backend・Viteの安定ログに未処理errorはなかった。全51 test file・375 Vitest、TypeScript／Vue型検査、
production buildが成功し、Stage 8C-2は完了した。

2026-09-12にStage 8E-2として、管理者向け月次勤怠CSVのdownloadを既存の
`useAttendanceAdministrationPage`へ統合した。対象月は管理一覧の`selectedMonth`を共有し、CSV専用のStoreや
重複したmonth stateは作らない。`ATTENDANCE_EXPORT`はbutton表示の案内に使用し、最終認可はBackendの
Method Securityを正本とする。

API clientは`Accept: text/csv`と既存`JSESSIONID`で参照専用GETを実行し、ResponseをBlobのまま返す。
`Content-Disposition`は英数字、dot、underscore、hyphenからなる`.csv`名だけを採用し、path文字や不正値は
Frontend既定名へ置換する。download中は再操作を無視し、一時anchorを除去してBlob URLを必ずrevokeする。
binary、file名、Session情報はPinia、localStorage、sessionStorageへ保存しない。401はSessionを破棄してLoginへ
戻し、403、入力不正、Backend接続失敗は管理画面へ表示する。APIとcomposableのVitestでmedia type、file名、
二重download防止、URL解放、認可境界を固定する。
全51 test file・382 Vitest、TypeScript／Vue型検査、production buildは成功した。実ブラウザと実file再読込は
専用fixture反映後に行い、それまではStage 8E-2を回帰準備済みとして扱う。

2026-09-12にStage 8E-2の実回帰を完了した。管理画面のCSV操作、成功通知、再読込後のSession維持、
認証済みResponseの実file保存、Apache Commons CSVによる再読込、DB照合、cleanup後`0,0,0,0`を確認した。
これによりStage 8全体は完了した。

同日、Stage 8完了後の本人打刻画面UX改善として`AttendancePunchPanel`を追加した。大きな東京現在時刻、
利用者名、選択日の状態、出勤・退勤・休憩開始・休憩終了を1つの表示componentへ集約する。4つのbuttonは
配置を変えず、親画面composableが返す既存の操作可否で無効化する。componentは`punch` eventだけを通知し、
API、認証、競合回復、非同期状態を持たない。

現在時刻は`formatAttendanceClockTime`でAsia/Tokyoの24時間制秒表示へ変換し、component破棄時にtimerを解除する。
このClient時刻は表示専用であり、Requestへ含めない。打刻値は従来どおりBackend server timestampを正本とする。
利用者名は既存Session Storeのdisplay name、login ID、固定fallbackの順で表示し、新しいStoreやAPIを追加しない。
月次申請、月間一覧、選択日詳細、修正申請はパネル下へ維持する。現在時刻境界とSession利用者名をVitestで固定し、
全51 test file・383 Vitest、TypeScript／Vue型検査、production buildが成功した。

## 通知センター

2026-09-12にStage 9Aとして`src/features/notification`を追加した。`AppHeader`のベルは保存済みイベントと
現在状態から導出した警告を同じカード内の別sectionに表示する。全体件数は未読イベントと未解決警告の合計であり、
ベルを開いて既読にしても警告件数は減らさない。通知の`navigationPath`は`/`で始まるFrontend内pathだけを
Routerへ渡し、外部URLやprotocol-relative pathは拒否する。

Spring Sessionの無操作期限を定期Requestで延長しないため、`setInterval`によるpollingは使用しない。
初期mount、route変更、visibility復帰、window focus、管理者お知らせ発行後の明示event、利用者の再読込操作を
更新契機とする。リアルタイム配信はUbuntu／Nginx移行後にWebSocketまたはSSEとSession期限を同時設計する。

## Taskコメント編集・削除

Backend V15の楽観ロック契約へ合わせ、Task詳細Dialogのコメント欄に投稿者本人向けの編集・削除操作を追加した。
`TaskCommentsPanel`は表示と入力を担当し、API呼出し、所有者判定、競合回復は`useTaskComments`へ集約する。
所有者表示はSessionのaccount IDと`authorAccountId`を照合するが、最終認可はBackendが行う。

編集はPUT bodyへ本文と一覧取得時点のversion、削除はDELETE queryへversionを渡す。各操作中は再操作を無効にし、
二重送信しない。401ではSessionを破棄してLoginへ遷移する。404または409では編集入力・削除確認を破棄して一覧を
再取得し、古いversionを再送しない。編集による再メンション、既存通知本文の更新、削除による通知取消は行わない。

API・composableのVitestを追加し、全56 test file・408件、TypeScript／Vue型検査、production buildが成功した。
専用fixtureによる実ブラウザ回帰では、version 1への編集、別コメントの削除、他者の操作非表示、通知履歴維持、
2 tabの競合による409とversion 2の再取得、DB照合、cleanup後0件を確認した。

## Project単位Taskコメント一覧

Project Board headerの`ProjectCommentsDialog`は、`useProjectComments`を介して
`GET /api/v1/projects/{projectId}/comments`を呼び出す。Dialogを開くたびに最終更新時刻順の最新100件を取得し、
定期pollingやTask別APIのFrontend集約は行わない。取得中は同じRequestを重ねず、401ではSessionを破棄してLoginへ戻す。

各行にはTaskタイトル、archive状態、投稿者、更新日時、本文を表示する。active Taskだけを既存Task詳細Dialogへ渡し、
archive済みTaskは履歴参照だけとして編集入口を表示しない。Project membershipと`TASK_READ`の最終認可、100件制限、
並び順はBackendを正本とする。

API・composable・Board接続を含む全57 test file・414 Vitest、型検査、production buildが成功した。専用fixtureでは
activeコメント、archive済み履歴、更新時刻順、active行からTask詳細への遷移を投稿者と別Project memberで確認した。
両Sessionのbrowser consoleはwarning 0件、error 0件で、DB照合とcleanup後0件まで完了した。

## Task横断検索・Saved View

`/tasks/search`は`useTaskSearchPage`から検索候補、検索結果、本人Saved Viewを取得する。ViewからAPIを直接呼ばず、
Project変更時は担当者・状態候補を再取得して無効な選択値を解除する。Task名は常に表示し、任意表示列と検索条件を
同じSaved Viewへ保存する。検索結果はBackendの最大100件と`truncated`を正本とし、Frontendだけで全Taskを取得・
絞り込みしない。結果行は`/projects/{projectId}/board?taskId={taskId}`へ接続する。

本人Saved Viewは最大20件、名称一意、取得時点versionによる更新・削除をBackendが保証する。Frontendは401でSessionを
破棄し、404／409ではSaved View一覧を再取得して古いversionを残さない。検索期限の逆転と空のSaved View名・表示列は
送信前にも案内するが、最終検証と所有者判定はBackendへ委ねる。My Tasksの「今週」はBackendの`businessDate`と
`remainingDays`から当日〜日曜だけを表示し、期限超過は含めない。
API、composable、route、「今週」の境界を含む全60 test file・437 Vitest、型検査、production buildが成功した。

`BROWSER-TASK-SEARCH`専用fixtureによる実ブラウザ回帰では、初期103件の100件上限、未参加・archive境界、
`100%_DONE!`のliteral検索、複合条件、説明列追加、Saved View作成・別tab適用・更新・削除を確認した。
2 tabの古いversion更新は409となり、競合tabがversion 1の最新名と条件を再取得した。検索結果から既存Boardの
Task詳細Dialogへ遷移し、再読込後も表示を維持した。安定再読込のconsole warning・errorは0件で、
DB inspectと専用fixture cleanup後0件まで完了した。これによりStage 9EのFrontend回帰を完了した。

## Project Template

Stage 10A-4ではProject Boardへ「ProjectをTemplateとして保存」を追加し、ACTIVE ProjectのOWNERまたは
SYSTEM_ADMINかつ`PROJECT_CREATE`保持者だけに操作を案内する。保存対象はProject説明、member role、Board列、
WBS Task階層、checklist、Finish-to-Start依存であり、元account ID、コメント、進捗、実績、calendar、baseline、
EVM、勤怠は含めない。最終認可、規模上限、snapshot整合性、機能資格はBackendを正本とする。

`/project-templates`では本人所有active Templateの軽量一覧とsnapshot詳細を取得し、名称・説明だけのversion付き更新、
論理archive、Project生成を扱う。適用時はProject key、名称、開始日、全member slotのACTIVE account IDを指定する。
`OWNER_1`が未指定ならSessionの本人accountを補完するが、本人をOWNERへ割り当てること、slot不足・重複・account状態は
Backendでも再検査する。生成成功後は既存Project Boardへ遷移し、Board／WBSは生成済みの通常Task IDを正本とする。

Template参照は契約終了後も可能とし、capture・更新・archive・適用で機能資格403を受けた場合はBackendの案内を表示する。
401ではSessionを破棄してLoginへ戻り、更新系の404／409では古いsnapshot、version、member mapping draftを破棄して
一覧・詳細を再取得する。MySQL DATE範囲の実在日付検証は`projectTemplateDate.ts`へ集約した（日付の既定値は業務日の
`shared/utils/businessDate.ts`から作る）。全71 test file・516 Vitest、TypeScript／Vue型検査、production buildが成功している。
専用fixtureによる実ブラウザ、DB inspect／cleanup、通常Project不変確認も完了している。Stage 10D-2では同じfixtureを
Playwrightへ統合し、capture、snapshot表示、member slot mapping、別Project適用、生成Board、DB lineageを自動化した。

## Basic Dashboard

Stage 10B-3では`src/features/dashboard`を追加し、`/dashboard`を全認証利用者の既定画面にした。
`useDashboardPage`は`GET /api/v1/dashboard/basic`を1回だけ呼び、Backendが同一生成時刻で確定したMy Tasks、通知、
ACTIVE Project進捗、当月本人勤怠を保持する。Frontendから各機能APIを集約せず、permission不足のセクションは
Backendの`available=false`、0件、空配列、nullをそのまま情報非公開表示へ変換する。

PCは4セクションのcard grid、スマートフォンはMy Tasks、通知、Project、勤怠の縦積みとする。Taskは既存Board詳細、
ProjectはBoard、summary footerはMy Tasks・Project一覧・本人勤怠へ遷移する。通知の`navigationPath`は既存utilityで
Frontend内の絶対pathだけに制限する。401ではSession表示を破棄してLoginへ戻し、再読込失敗では直前のsnapshotを
維持する。二重Requestを防止し、Session期限を延長する定期pollingは行わない。

Dashboard API、composable、表示utility、Router、ログイン後遷移をVitestで固定した。既存の繰り返しTaskテストが
実行日へ依存していたため、規則作成日をVitestのsystem timeで固定し、将来の日付でも全体回帰が安定するよう修正した。
全74 test file・531 Vitest、TypeScript／Vue型検査、production buildが成功している。追加監査では、403を
Session切れとして扱わないこと、表示名fallback、Backendのpermission AND条件・日曜境界・card上限を
JUnit／Vitestで固定し、Project cardへVuetifyの`link`契約を指定してkeyboard操作を可能にした。次の変更単位は
Stage 10B-4の高度Dashboard Backend／Frontendと`DASHBOARD_ADVANCED`資格境界である。

## Advanced Dashboard

Stage 10B-4ではBasic Dashboardと同じ`/dashboard`へ高度機能を独立sectionとして追加した。初期表示ではBasic APIが
返す業務日をEVM基準日として`GET /api/v1/dashboard/advanced`を呼び、参照可能なACTIVE Projectのうちactive
baselineを持つ最大10件を比較する。FrontendはEVMや本人負荷を再計算せず、Backend確定済みのBAC、PV、EV、AC、
SV、CV、SPI、CPI、進捗率、警告code、月曜〜日曜予定負荷、日別480分超過日数を表示する。

PCはProject横断比較表、スマートフォンはProject summary cardとし、詳細操作は既存WBS／EVM画面へ遷移する。
Task参照permissionがない場合は高度APIを呼ばない。Backendの403は安定codeとfieldを確認し、
`FEATURE_NOT_ENTITLED`／`featureCode`だけをプラン問い合わせ導線へ変換する。一般403はpermissionエラーとして扱い、
以前取得したProject横断値を破棄する。集計中に参照範囲が変わった404でも旧横断値を破棄し、401はSession表示を
破棄してLoginへ戻す。409、通信失敗、入力エラーでは直前snapshotを維持し、定期pollingとWeb Storage保存は行わない。

API query、欠落配列の正規化、初期基準日、二重Request防止、入力不正、資格403、一般403、401、snapshot維持、
WBS／問い合わせ遷移、警告・指標の表示境界をVitestで固定した。全74 test file・544 Vitest、TypeScript／Vue型検査、
production buildが成功している。次の作業単位はStage 10B-5の専用fixture、実ブラウザ、DB inspect／cleanup、性能計測である。

## Time Tracking Frontend

Stage 10C-4では`features/time-tracking`へ画面横断のTask Timerを追加した。現在TimerだけをPiniaで共有し、
本人履歴とTask工数監査の期間・paging・Dialog状態は各Composableへ分離する。初期取得は認証Session復元後の1回だけで、
routeごとにAppHeaderが再生成されてもStoreの`initialized`を正本として重複取得しない。経過表示はBackend Responseの
`elapsedSeconds`と受信時刻から画面内だけで更新し、Spring Sessionを延長する秒次pollingは行わない。

開始・停止・取消は共通HTTP clientのSession CookieとCSRFを使用し、時刻、worker、Session IDをRequestへ含めない。
409ではFrontendの推測状態を確定せず現在Timerを再取得し、24時間・1440分上限は取消後の既存手入力を案内する。
ログアウトと401ではStoreを破棄し、Timer、認証情報、停止結果をWeb Storageへ保存しない。route変更、Dialog終了、
browser tab非表示ではTimerを止めない。

My Tasksは`TASK_UPDATE`を持つ本人担当Task、Board詳細はACTIVE Projectの参加者かつ既存Task操作範囲に開始操作を案内する。
最終認可はBackendへ委ねる。Board詳細からWBSへ`taskId`と`panel=work-logs`を渡し、既存の日別実績Dialogを再利用する。
工数監査はTask詳細から参照し、本人Timer履歴は最大366日の入力境界をFrontendでも検査する。API path・body・query、
0分停止、409再取得、二重送信、401、403、paging端、日時・経過表示をVitestで固定した。全79 test file・574 Vitest、
TypeScript／Vue型検査、production buildが成功している。次はStage 10C-5の実ブラウザ・DB回帰である。

## Stripe Billing Frontend

本人向け`/billing`は、Backendの課金projectionからFree／Pro、Subscription状態、契約期間末、解約予約、
現在利用できる有料機能を取得する。Checkout成功から戻った直後もredirectだけではProと判断せず、
`GET /api/v1/billing/me`がFreeなら反映待ちを表示する。Sessionを延長する定期pollingは行わず、利用者の明示再読込で
最新状態を取得する。

Pro月額CheckoutとCustomer Portalは、FrontendからPrice ID、Customer ID、success／cancel／return URLを送らない。
Backendが返した短命URLはHTTPSかつ用途別のStripe公式hostnameであることを確認して外部遷移にだけ使用し、Router、Store、
Web Storage、ログへ保存しない。401は契約snapshotとSession表示を破棄し、403、409、503はstatusと契約済みerror codeで
案内を分ける。カード情報はStripe-hosted画面だけが扱う。

運用担当者向け`/administration/billing`は`BILLING_ADMIN_READ`でrouteを案内し、Customer未作成のFree利用者を含む
ページング済み一覧を表示する。`BILLING_RECONCILE`保持者だけに手動再照合を許可し、処理中の二重実行を防ぐ。
Stripe Customer／Subscription／Price ID、請求先email、照合lease tokenは型にも画面にも保持しない。

高度Dashboardの`FEATURE_NOT_ENTITLED`導線は問い合わせ画面ではなく本人の料金・契約画面へ接続する。
繰り返しTask、Task／Project Template、高度Dashboardの最終資格判定は引き続きBackendを正本とする。

## Playwright E2E

Stage 10D-1では`test/e2e`へPlaywrightの認証setup、未認証smoke、認証済みsmoke、診断fixtureを追加した。
業務計算、HTTP契約、SQL制約はJUnit／Vitestを正本とし、PlaywrightはFrontend、Backend、Session、DBが接続された
主要導線だけを確認する。Vitestは`test/e2e/**`を除外し、Playwrightのsuiteを別runnerで実行する。

E2EはBackendのDashboard／My Tasks／Board／Project Template／繰り返しTask専用SQLをglobal setupでprepareし、global teardownでcleanupする。Vite開発時の遅延dependency
最適化によるreloadを混在させないため、production build＋Vite previewを使用する。認証状態はGit管理外の
`playwright/.auth`へ一時保存し、終了時に削除する。未認証testだけが失敗時traceを残し、認証済みtestはtraceを無効化して
screenshotと機密値を含まないconsole／network要約を使用する。Stage 10D-1は4件成功、fixture cleanup後`0,0,0`、
全79 file／575 Vitest、型検査、production build成功で完了した。詳細は[Playwright E2E実行手順](playwright-e2e.md)を正本とする。

Stage 10D-2の最初の主要journeyでは、既存`my-tasks`専用fixtureとaccount別認証状態を追加した。My Tasksの
`Browser My Tasks Today`からBoard詳細へ遷移し、タイトル・詳細を更新して再読込後も保持されること、同じTask IDの
WBS日別実績Dialogへ反映されることを確認する。DBはBackendの専用inspect SQLで更新値、WBS code、状態、versionを
照合し、固定採番IDには依存しない。認証済みjourneyのtraceは引き続き無効とする。

Stage 10D-2の次の主要journeyでは、`board-browser`専用fixtureを追加した。空のTodo／進行中／完了列からTaskを作成し、
移動buttonのkeyboard操作で進行中へ移して再読込後も保持されることを確認する。続けて2 tabが同じversionの編集Dialogを
開き、先行tabの保存後に後続tabが受け取る409を確認する。後続tabは古いDialogを閉じてBoardを再取得し、先行更新を
表示する。最終状態は専用inspect SQLでタイトル、詳細、進行中status、position、versionを照合する。
認証setup 3件を含むChromium全8件は1 worker・retryなしで成功した。全79 file／575 Vitest、型検査、production buildも
成功し、global teardown後のBoard専用Task件数は`0,0`である。

続くProject Template journeyでは、Source Projectをcaptureし、2 member slot、3列、4 Task、3 checklist、2依存を
snapshot画面で確認する。採番されたMEMBER account IDは専用inspect SQLから取得し、開始日を指定して別Projectへ
適用する。生成Boardの4 Taskを確認した後、日付offset、担当、状態、親子、WBS code、進捗初期値、Template／Task
lineageをDBで照合する。認証setup 4件とjourneyの計5件は1 worker・retryなしで成功した。通常実行は採番IDへ
依存せず、外部fixture利用時だけ環境変数でMEMBER account IDを指定する。追加後のChromium全10件も
1 worker・retryなしで成功し、global teardown後のProject Template専用データは再inspectですべて0件だった。

続く繰り返しTask journeyでは、`recurrence-owner`で規則snapshotを更新して一時停止し、Board再読込後にも更新値と
PAUSEDが保持されることを確認してACTIVEへ戻す。FAILED／`RETRY_EXHAUSTED`の生成履歴を画面から再試行し、
規則のBLOCKED解除、generationのPENDING化、attempt countとclaim／error情報の初期化を専用inspect SQLで照合する。
E2E中はschedulerを無効化し、非同期workerがfixtureを先取りしないようにする。認証setup 5件とjourneyの計6件、
追加後のChromium全12件は1 worker・retryなしで成功した。

Stage 10D-3では、公開ログイン、保護route、認証済みDashboard、Session再読込だけをFirefox／WebKit smokeへ追加した。
業務journeyはChromiumを正本とし、browser差異を確認する土台へ限定する。Firefoxは共通認証setupを含む13件が成功した。
Firefox／WebKit同時実行も共通setupを含む16件が成功した。毎週日曜02:00（Asia/Tokyo）または手動起動するBackend CIで
同じsmokeを継続する。認証済みprojectはbrowserにかかわらずtraceを無効化し、Session Cookieをartifactへ保存しない。

2026-10-26にWBS主要journeyを追加した。Backendの`wbs-journey`専用fixture（`wbs-browser`をOWNERとする
`BROWSER-WBS-E2E`、未完了Task 1件と予定120分・実績150分の完了Task 1件）をglobal setupでprepareする。
Boardの「WBSを開く」導線からWBSを開き、見積もり精度cardに完了Taskが参考値として表示されること、日別予定（90分）の
登録後にworkloadが再集計されること、baselineの作成とactive baseline基準のEVM集計を確認する。日別予定保存後の
workload再取得を外した変異buildではworkloadの確認で失敗することを確かめた。追加後のChromium全journeyは成功した。
完了Task評価を保存するjourneyでは、最新評価revisionのHuman／Final比較が保存直後に更新され、再読込後も同じ値であること、
平均・中央値、Human Estimateの採否済み・未採否、支援mode別の観測Actual・許容範囲内率・偏り、誤差理由の分布が
表示されることも同じ専用fixtureで確認する。

## APIエラー表示契約

Stage 10E-3では、Frontend固有の固定案内を`DISPLAY_MESSAGES`へ集約し、Backend共通エラーから表示文言を取り出す
`resolveApiErrorMessages`と、code／fieldだけで分岐する`hasApiFieldError`を追加した。Backendの`message`は表示だけに使用し、
資格、認可、競合回復等の判断にはHTTP status、`errorCode`、`field`を使用する。入力値漏えいを前提にしないため、
Frontendの`FieldError`から`rejectedValue`を削除した。

各featureは、その画面でBackendと契約済みのerror code集合を明示する。本文なし、非JSON、空message、nullまたは未知code、
構造不正ではBackend本文を部分表示せず、catalogの安全なfallbackを表示する。複数field errorは全codeが既知でmessageが
空でない場合だけBackend順で表示する。401は従来どおりSessionを破棄してLoginへ戻し、bodyなし403はSession切れへ
誤変換しない。`readErrorResponse`／`ensureSuccess`の統合は204とfile downloadを壊さない形でStage 10E-4に分離する。

最初の移行対象はBasic／高度Dashboardとした。`FEATURE_NOT_ENTITLED`かつ`featureCode`だけをupgrade導線へ変換し、
未知codeまたは本文なし403は資格不足にせず高度Dashboardの固定fallbackを表示する。404では旧横断snapshotを破棄し、
409と通信失敗では従来どおり直前snapshotを維持する。純粋utility、Dashboard API、composableのVitestで複数field、
未知／null code、空本文、非JSON、401／403、資格判定を固定した。未知code判定を外すmutationは対象3件が失敗し、
復元後の対象35件と全80 test file・587 Vitest、TypeScript／Vue／E2E型検査、production buildが成功した。

次の移行対象はTime Trackingとした。Timer操作、本人履歴、Task工数監査で契約済みerror code集合と固定fallbackを共有し、
未知codeのBackend本文は表示しない。409はcodeとfieldの組み合わせだけで案内を選び、先に現在Timerを再取得してから
表示する。409回復中に401となった場合は、競合案内を残さずTimerとSession表示を破棄してLoginへ戻す。本文なし／非JSON、
複数message、401／403／404、pagingとDialog状態をVitestで固定した。再取得失敗時は成功済みと案内せず、通信またはAPIの
再取得エラーを保持する。409のfield対応を誤らせるmutationは期待文言との差で失敗し、復元後の対象50件と
全80 test file・606 Vitest、型検査、production buildが成功した。

続いてAttendanceの本人画面、管理画面、月次CSV出力を移行した。feature内で契約済み36 error codeを明示し、契約済みの
複数messageだけをBackend順で表示する。本文なし／非JSONの403はSession失効へ誤変換せず、本人操作、管理操作、CSV出力の
固定案内へ分けた。404もBackend本文へ依存せず、本人対象なしと管理対象なしを画面契約として固定した。409後は最新状態を
再取得するが、回復中の401／403／404は古い競合案内より優先し、通信失敗等では最初の競合理由を維持する。CSVのbinary
Response解析は通常JSON APIと統合せず、downloadと一時URL解放の既存契約を維持した。409回復の401優先判定を外すmutationは
本人打刻、月次更新、修正審査の3件が古い競合文言を検出して失敗し、復元後の関連4 file・63件と全80 test file・623 Vitest、
型検査、production buildが成功した。

続いてWBSの読込、Task更新、依存関係、日別予定・実績、workload、稼働日calendar、baseline、EVM、Excel帳票を移行した。
feature内で共通Bean Validationを含む契約済み38 error codeを明示し、未知／null code、空message、構造不正、本文なし、非JSONは
操作別fallbackへ閉じる。409後の再取得中に401／403／404となった場合は古い競合案内より現在の認証・認可・公開範囲を優先する。
calendarとworkloadの並列再取得では、workload側の401後にcalendar成功Responseが遅れても競合案内を復元しない。
Excelのbinary Response解析は通常JSON APIと統合せず、download契約を維持した。並列再取得のSession失効保護を外すmutationは
古い競合文言の復活を対象testが検出して失敗し、復元後のWBS関連2 file・115件と全80 test file・634 Vitest、
TypeScript／Vue／E2E型検査、production buildが成功した。

続いてProject一覧・設定・member管理を移行した。共通Bean Validationを含む契約済み11 error codeをfeature内へ明示し、
既知codeの複数messageだけをBackend順で表示する。未知code、空message、本文なし、非JSONは一覧・更新・archive・member操作別の
固定fallbackへ閉じ、本文なし403ではSessionを維持する。409後の詳細再取得中に401／403／404となった場合は古い競合案内より
現在の認証・認可・公開範囲を優先する。member除外の204確定後に詳細再取得が401となる経路もSessionを破棄してLoginへ戻す。
409回復の401優先statusを外すmutationは古い競合文言と再取得失敗の残存を検出して失敗し、復元後のProject core関連3 file・
34件と全80 test file・645 Vitest、TypeScript／Vue／E2E型検査、production buildが成功した。

続いてProject Templateのcapture、一覧、詳細、header更新、archive、Project適用を移行した。共通Bean Validationを含む
契約済み11 error codeを明示し、複数messageはBackend順で表示する。未知code、空message、構造不正、本文なし、非JSONは
操作別fallbackへ閉じる。403は`FEATURE_NOT_ENTITLED`／`featureCode`だけを機能資格案内として扱い、bodyなしまたは
field不一致の403はpermission不足としてSessionを維持する。404／409後は古いsnapshot、version、member mapping draftを
破棄して一覧・詳細を再取得し、回復中の401／403／404は元の競合案内より優先する。通信失敗では競合理由と再取得失敗を
併記し、archiveの204確定後に次Templateの取得が401となった場合は成功案内を残さずLoginへ戻す。401優先statusを外す
mutationは意図した回帰1件が失敗し、復元後のProject Template関連3 file・32件と全80 test file・658 Vitest、
TypeScript／Vue／E2E型検査、production buildが成功した。次はBoard／Task coreを同じ契約へ移行する。

続いてBoard／Task coreの一覧、詳細、作成、更新、移動、archiveを移行した。共通Bean Validationを含む契約済み11
error codeだけから複数messageをBackend順で表示し、未知／null code、空message、構造不正、本文なし、非JSONは
操作別fallbackへ閉じる。本文なし403はSessionを維持し、参照と更新の固定案内を分離した。保存またはarchiveが
確定した後のBoard再取得失敗は操作失敗と区別し、二重実行を促さない。409回復中の401／403／404は古い競合案内より
現在の認証・認可・公開範囲を優先し、古いBoard、Project、Dialogを破棄する。通信失敗では競合理由と再取得失敗を
併記する。401優先statusを一時的に外したmutationでは、確定済み保存後と409回復中の2件が意図どおり失敗した。
復元後の対象2 test file・46件と全80 test file・670 Vitest、TypeScript／Vue／E2E型検査、
production buildが成功した。次はTaskコメント／checklistを同じ契約へ移行する。

続いてTaskコメント、Project内コメント一覧、Task checklistを移行した。コメント用6 code、checklist用10 codeを明示し、
契約済みの複数messageだけをBackend順で表示する。未知code、本文なし、非JSONは操作別fallbackへ閉じ、403ではSessionを
維持したまま参照と更新の固定案内を分離する。404／409後の再取得中に401／403／404となった場合は古い競合理由より
現在の認証・認可・公開範囲を優先し、古い一覧と編集・削除draftを破棄する。通信失敗では競合理由と再取得失敗を併記する。
既存Vitestが実在しない`TASK_CHECKLIST_VERSION_CONFLICT`を正としていた箇所もBackend契約の
`CHECKLIST_VERSION_CONFLICT`へ修正した。401回復分岐を一時的に誤らせるmutationは意図した1件が失敗し、復元後の
対象5 test file・46件と全80 test file・683 Vitest、TypeScript／Vue／E2E型検査、production buildが成功した。
次はTask検索／Saved Viewを同じ契約へ移行する。

続いてTask検索／Saved Viewを移行した。検索用6 codeと、検索条件を含むSaved View用12 codeを契約として明示し、
既知codeの複数messageだけをBackend順で表示する。未知code、本文なし、非JSONは検索、候補取得、保存操作ごとの
固定fallbackへ閉じ、本文なし403ではSessionを維持する。検索開始時は現在条件と一致しない古い結果を破棄し、
Saved View適用中の候補取得が失敗した場合は後続検索を送らない。404／409後は一覧、選択、取得時点versionを破棄して
再取得し、存在する対象の検索条件・表示列も最新値へ置き換える。回復中の401／403／404は元の競合理由より現在の
認証・認可・公開範囲を優先する。通信失敗では競合理由と
再取得失敗を併記する。保存操作確定後の一覧再取得失敗も操作失敗と区別し、二重登録・更新・削除を促さない。
401回復分岐を一時的に無効化したmutationは意図した1件が失敗し、復元後の対象2 test file・22件と
全80 test file・694 Vitest、TypeScript／Vue／E2E型検査、production buildが成功した。
次はTask Template／繰り返しTaskを同じ契約へ移行する。

続いてTask Templateのcapture・一覧・更新・archive・Project適用と、繰り返しTaskの規則CRUD・生成履歴・retryを
移行した。それぞれのBackend契約に対応するerror code集合を明示し、契約済みの複数messageだけをBackend順で表示する。
未知code、本文なし、非JSONは操作別fallbackへ閉じ、403は`FEATURE_NOT_ENTITLED`かつ`featureCode`だけを機能資格不足と
判定する。通常permission 403はSessionを維持し、404はresourceの存在や所有者をBackend本文から漏らさない固定案内とした。
404／409後は選択、編集draft、取得時点version、生成履歴を先に破棄して最新状態を再取得し、回復中の401／403／404を
元の競合理由より優先する。通信失敗では競合理由と再取得失敗を併記する。繰り返し規則のarchive／retry確定後の再取得失敗は
操作失敗と分離し、古いversionの再送と二重実行を防ぐ。機能資格のfield判定を一時的に誤らせるmutationは、機能資格を
permissionへ誤変換する回帰と通常permissionでBackend本文を表示する回帰の2件を検出した。復元後の対象5 test file・55件と
全80 test file・714 Vitest、TypeScript／Vue／E2E型検査、production buildが成功した。
次はMy Tasks／旧Todo画面を同じ契約へ移行する。

続いてMy Tasksと旧Todoの一覧・Calendar・詳細・登録・更新・完了を移行した。feature内の`taskApi`は全操作で
非2xxを`TaskApiError`へ変換し、画面が生の`Response`や非JSON本文を直接解析しない。共通Bean Validationの
`INVALID_REQUEST_BODY`だけを契約済みcodeとし、codeなしの旧日付前後関係エラー、未知code、本文なし、非JSONは
操作別fallbackへ閉じる。401は一覧、Calendar event、編集フォームとSession表示を破棄してLoginへ戻し、本文なし403は
Sessionを維持したまま参照・更新permissionの固定案内へ変換する。404はresource情報をBackend本文から表示しない。
完了確定後はMy Tasksまたは現在のTodo検索条件で一覧を再取得し、再取得失敗を完了操作失敗と区別する。旧Todo更新確定後は
詳細を再取得して新しいversionへ置き換え、本文なし409では古いdraftを破棄して最新詳細へ回復する。回復中の401／403／404は
元の競合理由より優先する。更新後に古いversionを戻すmutationは新しい回帰testが`4`と`5`の差を検出して失敗し、復元後の
対象6 test file・60件と全80 test file・736 Vitest、TypeScript／Vue／E2E型検査、production buildが成功した。
次はAccount管理／認可監査／お知らせ管理を同じ表示境界へ移行し、その後にLogin／問い合わせを移行する。

続いてAccount管理、認可監査、お知らせ管理を移行した。feature別の契約済みcodeだけから
複数messageをBackend順で表示し、未知code、本文なし、非JSONは操作別fallbackへ閉じる。本文なし403は
Sessionを維持する。Account更新の404／409後は古いdraftとversionを破棄し、回復中の401／403／404を
元の操作理由より優先する。お知らせの未契約`VALIDATION_ERROR`はBackend正本の`INVALID_REQUEST_BODY`へ修正した。
401優先statusを外すmutationは保護されたrole一覧の残存を検知し、復元後の対象5 test file・51件と
全80 test file・751 Vitest、TypeScript／Vue／E2E型検査、production buildが成功した。

Stage 10E-3の最後にLogin／問い合わせを移行した。`authApi`と`inquiryApi`は非2xxをstatusと安全に解析した
JSONを持つ型付きerrorへ変換し、画面は契約済みcode以外のBackend文言を表示しない。Login 401は
account存在有無を区別しない固定文言とし、Login成功後のSession復元が成功した場合だけDashboardへ遷移する。
問い合わせは`INVALID_REQUEST_BODY`と`INQUIRY_DELIVERY_FAILED`だけを契約済みcodeとし、未認証でも
CSRF保護付きで送信する。両画面は送信中の二重Requestを防止する。

未知codeを許可するmutationはSMTP内部文言の露出を、Session復元失敗後に遷移するmutationは誤遷移を
それぞれVitestで検知した。復元後の対象5 test file・31件、全80 test file・765 Vitest、
TypeScript／Vue／E2E型検査、production build、未認証Login／問い合わせを含むPlaywright smoke 15件が成功した。
これによりStage 10E-3を完了し、cross-featureの`readErrorResponse`／`ensureSuccess`統合はStage 10E-4で
204、binary download、Session、競合回復の契約が同一な範囲に限定して検討する。

Stage 10E-4では、17個のfeature APIに重複していた失敗ResponseのJSON解析を
`src/shared/utils/apiError.ts`の`readErrorResponse`へ統合し、空本文・非JSONを`null`へ正規化した。
同じ17経路の非2xx判定は`ensureApiSuccess`へ統合したが、画面の`instanceof`判定を維持するため
feature固有のApiError型は残した。成功Responseでは本文を消費しないため、204とCSV／Excel等のbinary downloadは
従来どおり各APIが処理する。競合回復時に旧409より優先する`401／403／404`も1つの共有集合へ統合し、
Task、Project、Attendance、Administration、WBSのexport名は各画面の契約を読み取れるaliasとして維持した。

composableのSession破棄、古いsnapshotの破棄、Router遷移、並列再取得、成功確定後の再取得失敗は
画面ごとに副作用と優先順が異なるため共通化しなかった。JSON解析の例外再送出とHTTP成功判定の反転を一時適用した
mutationでは、それぞれ対象2件と3件が意図した理由で失敗し、復元後の全80 test file・772 Vitest、
TypeScript／Vue／E2E型検査、production build、Playwright smoke 15件が成功した。これによりStage 10E-4と
Stage 10E全体を完了し、次はStage 11AのAccount単位課金主体・DB・plan／feature・Stripe adapter境界へ進む。

## 変更時の確認

```bash
npm run typecheck
npm run test
npm run build
npm run test:e2e:chromium
```

APIのRequest / Responseを変更する場合は、Backendの`/v3/api-docs`またはSwagger UIと照合する。Session ID、OAuth2情報、パスワード等をFrontendのログやWeb Storageへ保存しない。

## AI作業一覧

`features/agent-work`と`/agent-work`を追加した。TASK_READを持つ本人だけにメニューを表示し、最終認可と公開範囲はBackendへ委ねる。状態filter・ページ、最終応答・応答待ち、成果ページを`useAgentWorkPage`ひとつで管理する。所有tokenを画面やWeb Storageへ持ち込まず、開始・終了は作業を所有するCodexがMCPで行う。

明示再読込と画面復帰時だけ更新し、定期pollingしない。表示の経過秒と応答待ちはBackendのsnapshotを使い、人の工数へ加算しない。別作業への切替、Dialog close、account変更、401・403・404、画面破棄では先行応答を失効させる。通信失敗は同じ検索の直前表示を保持する。成果本文はtextとして描画し、自動実行・外部取得・HTML描画しない。

作業記録と製品別レポートの資料、改善課題の現象・根拠・対応結果は`shared/components/EvidenceText`を共有する。`splitEvidenceLinks`は原文・改行を保持して明記されたHTTP(S) URLだけを標準ULinkへ渡し、文末記号と対応する括弧を区別する。不正URL・資格情報・制御文字や他schemeはtextのまま表示する。Linkはprefetchを無効にし、利用者の選択で別タブへ開く（noopener/noreferrer）。Git HEADやworkspaceからURLを推測せず、MCPの成果資料には実装commitや検証資料のURLを明記する。Task下書きは保存された原文を使い、文字数上限と省略案内を保持する。Backend/MCP/DBの契約は変更しない。

AI作業のbrowser契約は`npm run test:e2e:agent-work`で実行する。合成SessionとAPI応答を使う6ケースで、案件・応答待ち・成果text・状態filter・空一覧・mobile幅・401・権限なしを確認する。既存の`E2E_SKIP_DATABASE_FIXTURE=true`を指定するため実DBへfixtureを追加せず、認証情報を保存しない。実ServiceとSQL・再送・並行処理はBackendのHTTP／MySQL／実STDIOを正本とする。

### AI作業から改善Taskを登録する

各記録の「改善Taskの下書きを作る」は、TASK_READ/TASK_CREATE/PROJECT_READを持つ本人に表示する。`useAgentWorkTaskDraft`が参照可能なACTIVE Projectを取得し、登録先とタイトル/詳細を利用者が確認する。要約・検証・資料はtextとして扱い、元Task/Project・記録ID・保存された元作業製品・記録時Git HEADを先頭へ残す。変更内容が明示された記録はその先頭行をタイトルに使い、変更種別と本文も引き継ぐ。元の作業製品は改善対象や登録先と区別し、製品/記録時HEADの欠落をpathや開始時HEADから推測しない。Taskの45/1000文字上限を超える記録は省略を案内し、登録前に編集できる。

`features/task/stores/taskDraft.ts`は登録前の入力を一度だけメモリーで渡し、URLには識別子だけを使う。本文をWeb Storageへ保存せず、利用者変更・権限喪失で破棄する。Boardは取得済みProject/参加権限を確認して既存のTask登録Dialogへ入力を渡す。担当・日付は未入力から利用者が決め、保存操作までTaskを作らない。既存Task APIで登録した後は通常のBoard/Taskの状態として追跡する。BackendのAI記録やTask契約、MCP tool、DB構造は変更しない。

ブラウザ契約は従来6ケースと、改善Task登録から再読込・詳細の元記録確認、mobileのキャンセル、作成権限なしの3ケース。APIを合成したUI検証であり、実DBへの登録検証とは区別する。共通Modal/Selectは公式Nuxt UI MCPの使用例と導入済み4.12を照合し、標準部品のまま使う。


### 製品別の変更と作業配分

AI作業の任意workProfileを対象製品・開始時の方針・分類別経過として表示する。未分類をProject名やpathから推測しない。製品別レポートはuseAgentWorkReportで独立して取得し、開始日（日本時間、最大31日）を入力して対象区間の全経過を表示する。方針は区間ごとの配分と並べ、根拠付き変更の内容と正式計測を確認する。作業記録数を改善件数・進捗率へ変換しない。

期間・本人変更・権限喪失・破棄で古い応答を失効させ、初期表示・明示更新・画面復帰だけで取得する。省略flagと製品別変更記録数を使って、表示上限と未記録を区別する。区間の全記録は親の既存Dialog・pagingへ接続する。割合バーの読み上げ名はNuxt UI ProgressのgetValueLabelを使う。

正式計測表は共通の`AgentWorkProgressMeasurements`で表示し、従来の区間内`progressMeasurements`と、対象Taskごとの取得時点の最新`latestTaskMeasurements`を別の領域に置く。最新は区間の外で受理された計測も含み、製品の変更や区間内の進捗差へ帰属させない。API境界で200件上限、識別子・正式率・日時・同Task重複を検証し、欠落・不正・未対応を空listへ補完しない。保存された0%と100%は保持する。参照時刻は応答の`serverTime`を使い、Task現在値・進捗・人実績を取得し直したり更新したりしない。

正式計測の「採点内訳」は、AI作業レポートとTask実行比較で共通の`ProgressMeasurementScore`を使う。API境界で任意の保存点を検証し、配点・獲得点・未獲得点を標準Progressで表示する。0点から未着手は推測せず、旧Response・欠落・未対応を0点で補わない。正式進捗はraw合計から再計算しない。展開は通信や更新を行わず、Optimus Main/EDI共通の移行指標とWork Managementの改善を区別する。

正式計測の任意`importDiagnostics`は、API境界の`normalizeImportDiagnostics`で二repository・完全HEAD・分類・上限を検証する。Task実行比較とAI作業レポートは共通の`ProgressImportDiagnostics`を使い、固定HEADの値形式・明示type指定・scriptのstyle宣言先を折り畳みで参照する。静的宣言を実行時使用や得点へ変換しない。診断省略・不正・未対応は未記録、明示された空listだけを0件とする。展開で通信・Task保存を行わず、採点値と旧Responseの欠落を保持する。保存契約は[静的import宣言診断](../../todo-backend/docs/progress-measurement-design.md#任意の静的import宣言診断)を参照する。


`AgentWorkImportComparison`は同じ応答内の区間内/最新collectionを同Project/Task/schemaでまとめ、明示した二計測の値・type・style宣言先の追加/削除と固定HEADを比較する。表示範囲の最古/最新を初期候補にし、全履歴の直前計測とは呼ばない。診断欠落/不整合・解析版相違・同ID矛盾を0件へ補完せず、異なるTaskや受理IDの逆順を比較しない。応答差替えでは選択を初期化し、本文はtextで表示する。展開や選択による追加通信・Task更新・永続化は行わず、静的宣言数を正式率・実行時利用・工数・改善件数へ換算しない。


### 製品ごとの区間一覧

製品別レポートの「この製品の区間一覧を見る」は、下の区間一覧へ保存codeの完全一致条件を設定し、結果見出しへfocusを移す。未分類はnullのcode、全製品は選択なしとして区別する。状態filterは維持し、レポートの開始日範囲は一覧へ適用しない。対象製品・期間の違いと解除を一覧へ表示する。

`getAgentWorkSessions`はHTTPのproductKey/unclassifiedと適用されたproductFilterを照合し、旧接続や不一致を絞り込み済みとして返さない。`useAgentWorkPage`は製品変更でページ/成果と古い応答を失効させ、認証・参照範囲変更では製品名も破棄する。通信失敗は同じ条件の直前表示を維持する。レポートの集計、正式計測、Taskや人実績を書き換えず、pollingを追加しない。Backendの契約は[AI作業設計](../../todo-backend/docs/agent-work-session-design.md)を参照する。

### 検証条件の表示

任意の`verificationContext`を記録の詳細と製品別レポートで共通の`AgentWorkVerificationDetails`へ渡す。`verificationContext` utilityは範囲の表示名と条件・制限の行を共用し、改善Taskの下書きにも同じ文字列を引き継ぐ。未記録を本文から分類せず、将来の未知codeは「不明な検証範囲」と表示する。本文をHTMLとして実行しない。下書きの既存文字上限・省略案内・元記録IDを維持する。情報表示は共通themeのneutral Badgeを使用し、検証成功の判定色は付けない。browserは合成APIの表示・下書き導線を確認し、実DBの保存・再送はBackend/MySQL/実MCPで別に検証する。


AI記録の出所整形は`buildAgentWorkDraftParts`を共用し、Taskと改善課題の各入力上限へ渡す。変更種別・検証条件を同じ表示名で引き継ぎ、本文を省略しても元Task/Project・記録ID・保存された元作業製品/HEADを先頭に保つ。

### AI作業区間の直接リンク

`/agent-work?projectId=1&taskId=1150&sessionId=<UUID>`は一覧の製品・状態・ページに関係なく、現在の本人区間を単一区間GETで確認してから成果を開く。`agentWorkLink`は単一の正の整数とUUIDだけを受け取り、部分指定・重複query・範囲外のIDをAPIへ渡さない。Dialogの「この区間へのリンク」は標準Nuxt UI Buttonの`to`/`target`で識別子だけのURLを別タブへ開く。所有token・本文・作業場所をURLやWeb Storageへ保存しない。

`useAgentWorkPage`はURL変更、close、手動選択、製品/状態条件、本人/権限変更、破棄で古い区間・成果の応答を失効させる。closeは区間のqueryだけを除き、再読込で閉じた区間を再表示しない。失敗は固定案内と明示再試行、401は共通Session破棄へ接続する。参照だけでTask・区間・進捗・人実績を更新せず、pollingも追加しない。Backendの所有とarchive履歴の契約は[AI作業設計](../../todo-backend/docs/agent-work-session-design.md#単一区間の参照と直接リンク)を正本とする。

## 保存された改善課題

`features/improvement`と`/improvements`でMCP/HTTPによりDBへ登録した改善課題を参照する。TaskとProjectの参照permissionがある利用者へメニューとProject選択を表示し、archive済みProjectも参照候補に含める。最終認可はBackendの既存改善課題APIへ委ねる。状態と完全一致の課題キーで絞り込み、ID降順の排他的cursorで前後へ移動する。Project/利用者/権限/条件変更と画面終了で古い応答を失効させる。通信失敗は同じ検索の直前ページを保ち、401は共通Session破棄、403/404は表示を破棄する。本文・根拠・対応結果はtextとして表示し、参照先やHTMLを実行しない。

AI記録の「改善課題の下書きを作る」は、本人とTASK_READ/TASK_CREATE/PROJECT_READへ結び付けた`useImprovementDraftStore`を使い、URLへ本文を含めない識別子だけを渡す。改善課題画面ではProjectを選んで既存の確認フォームを開き、種類と記録する製品を確認する。元作業製品を改善対象へ自動設定しない。Project変更では出所を再確認でき、明示取消・保存受理・遷移失敗では対象keyだけを破棄する。取消・保存結果の確認後はURLの一時識別子も除き、再読込時に不要な欠落案内を残さない。認証/権限変更で入力を消し、別key・再読込で失った本文を推測しない。閲覧・移動だけでは課題やTaskをPOSTしない。長い記録は120/4000/4000文字へ省略し、フォームで確認を案内する。

詳細の「改善Taskの下書きを作る」は`features/task/composables/useTaskDraftPreparation`と`TaskDraftPreparationDialog`へ接続する。AI作業記録の既存導線も同じProject候補取得・入力確認・認証/要求世代・一回限りの下書き転送を共有する。出所別のutilityだけで本文を組み立て、改善課題は元Project・課題キー・IDを先頭に保持する。通常Taskの入力上限と省略案内、明示的な登録先選択、担当・日付を未入力から決める契約を保つ。画面のキャンセルや下書き転送ではTaskも改善課題も更新しない。課題の状態更新は既存MCP/HTTPを使い、画面から報告者/管理者の権限を推測しない。

対応状況の変更は、TASK_UPDATE・ACTIVE Projectと一覧の`statusUpdatableImprovementIds`が揃う場合に表示する。報告者や管理者を画面で推測せず、Backendが保存時にも再認可する。入力は`useDialogForm`で同期し、編集期間・対象・versionの古い保存を拒否する。保存中は二重送信と詳細の取消を防ぐ。同じ入力の明示再試行ではcommandKeyと本文を維持し、受理Responseを現在値とみなさず一覧を再取得する。409では入力を別に保持し、最新状態の確認と入力の復元を経て明示的に保存する。権限を失った場合は保存できない。401は共通Session破棄、403/404は旧表示を消す。課題の状態変更からTask・予定・担当・人実績を変更しない。

改善課題のbrowserは`npx playwright test --project=chromium-improvements --workers=1 --no-deps`で実行する。合成Session/APIによる画面・Task登録の契約検証であり、実DBの保存とは区別する。実DBの課題保存/参照/状態更新は既存のBackend/MySQL/MCPの契約を使う。操作候補の一覧metadata追加にDB schema変更は不要。

DB fixtureは各実DB journeyが依存する`auth-setup-<fixture>`だけが準備する。認証testのtagとprojectのmetadataを対応させ、改善課題・AI作業・公開画面のprojectはDB setupへ依存させない。global setupは認証fileとrun専用の非公開準備記録だけを初期化する。SQL実行前に対象を記録し、global teardownは部分失敗した対象を含め、今回準備を開始したfixtureだけを回収する。回収失敗でも残りとCookie fileを処理し、失敗対象の記録を残す。合成APIのprojectは除外環境変数なしでもDBを呼ばず、`E2E_SKIP_DATABASE_FIXTURE=true`によるSQL非実行の指定も引き続き使える。fixtureのSQLと通常Task・人実績の処理は変更しない。

### キーワードで改善課題を探す

`keywordFilter`の入力は検索時に確定し、200 UTF-16文字以内のtrim済み検索語を既存の状態・完全一致キー・製品と併用する。件名・現象・根拠・対応結果・課題キーをliteralな部分一致で検索する。typing中の語をpagingへ送らず、条件変更では旧一覧・cursor・遅い応答を失効させる。登録成功時や識別子の直接リンクは検索語を解除し、本人/参照権限変更では入力も消す。検索語をWeb Storageや画面routeへ保存しない。

`getImprovements`はHTTPのqueryをencodeし、応答の`keywordFilter`と要求語を照合する。旧Backendの欠落、null、別の語を確認済みの検索結果へ変換しない。`ImprovementKeywordFilterError`では一覧を除去し、接続先の更新または語の解除を固定案内にする。HTTP 401/403/404は既存契約を維持する。入力と結果は標準Nuxt UIと共通themeを使い、検索の表示・解除だけでPOSTやTask登録を行わない。SQLとMCPの正本は[改善課題設計](../../todo-backend/docs/improvement-recording-design.md#キーワードでの重複確認)。画面browserは合成APIの契約であり、実MySQL/STDIOの検証とは区別する。

### 画面から改善課題を記録する

参照するProjectを選ぶと、TASK_CREATEとProject操作権限を持つ利用者へ「改善課題を記録」を表示する。ACTIVEのProjectだけに記録し、担当・日程・通常Taskは作成しない。`ImprovementCreateForm`は`useDialogForm`で分類・件名・現象・根拠・課題キーを入力する。キーは一意な値を自動入力し、利用者も変更できる。既存POSTとSession/CSRFを使い、Backendの上限・必須条件を親の通知受理時にも検査する。

`useImprovementPage`が登録期間・Project・利用者・現在権限を照合し、二重保存と処理中の取消を防ぐ。同じ本文の通信再試行は同じcommandを再送し、変更本文には新しいcommandを使う。401は共通Session破棄、403/404は旧表示を破棄、409は入力を保持してキー確認を案内する。登録後は全状態・全製品の完全一致GETで現在の課題を開き、受理履歴を最新状態として採用しない。

受理後のGET失敗は登録済みとして区別し、再POSTなしの再読込へ切り替える。参照範囲・認証・Project変更と画面破棄で遅い受理/失敗を失効させ、本文をURLやWeb Storageへ保存しない。新規登録では現在の有効な製品を本文と同じPOSTへ含められる。有効な製品フィルターを初期候補にし、未分類では製品項目を送らず既存本文を維持する。製品一覧の更新は入力を消さず、更新中や無効な選択の保存を拒否する。400では一覧更新と選び直しを案内し、同じ製品の再送は元command、製品変更は新commandで送る。UIの合成API検証と、MCPによる実DBの改善課題記録は別の検証範囲として扱う。

### 改善課題の直接リンク

`/improvements?projectId=1&improvementKey=WMQ-ONE`のように、Projectと完全一致の課題キーだけで詳細を開ける。詳細の「この課題へのリンク」は同じアプリ内の識別子付きURLを別タブで開く。本文・根拠・権限はURLへ含めない。リンク指定のない通常入口はProjectを自動選択しない。

URLを`improvementLink`で検証し、`useImprovementPage`が参照可能Projectを確認した後だけ全状態・全製品の完全一致検索を行う。キー不在・不正/重複query・参照不可Project・対象なしは固定案内へ変換する。URL変更/解除、手動条件変更、認証変更、画面破棄で旧応答を失効させ、同じ識別子の通知では再取得しない。初期Project取得中のURL変更も古い初期表示へ戻さない。

Task作成、対応状況、製品分類、人実績をリンクの閲覧から変更しない。Nuxt UI MCP Linkの`to`/`target`を照合し、標準Buttonのリンク操作を利用する。実DBの課題記録と、合成APIによる直接リンク・390px・旧応答のbrowser検証は区別する。

### 改善課題の対象製品

一覧・詳細の製品名と選択肢はProjectのDB製品マスターから取得し、対象製品・状態・キー・cursorを検索条件として扱う。分類は現在の一覧metadataを使い、旧Backendの欠落は「未記録」として編集・製品filterを許可しない。接続先が製品条件に未対応になった場合は全製品へ戻し、条件が無視された結果を絞り込み済みとして表示しない。件名やProjectから製品を推測しない。Task下書きには記録された対象製品だけを元の出所に追加し、未記録の既存下書き本文は維持する。

`useImprovementEditor`は状態/製品編集で現在権限、対象/編集期間、再送command、二重保存、409後の最新確認と入力保持を共有する。両方の編集を同時に開かず、保存中は詳細のEsc・外側click・取消を防ぐ。競合後は課題versionと現在の分類・両操作の可否を再取得する。遅い再取得はmetadataを更新する前にも所有世代を検査する。入力復元は製品の選択だけを戻し、最新の識別子・versionを保持する。製品の保存にも共通CSRFと型付きAPI errorを使い、Task・対応状態を同時に変更しない。

### Project製品マスター

`features/product`が型・runtime検証・共通HTTP API・管理composable・Nuxt UI Dialogを所有する。`features/improvement`は一覧metadataの`productCatalog`を使い、固定の製品enumや表示名リストを持たない。コードはProject内で一意で変更不能、表示名・有効状態はデータとして変更する。ALL用UI値とUNASSIGNED用業務値を区別し、通常の製品コードALLも登録できる。

管理者は改善課題の画面から登録・名称変更・無効化できる。無効製品は過去の表示と検索、現在の同じ割当を維持し、新規分類から除外する。catalog欠落・破損・Project不一致では編集を許可しない。保存後のGET失敗は部分成功を示し、保存Responseを最新一覧と扱わない。409では入力を保持し、最新versionを自動採用しない。Project/account/権限/破棄の世代を照合して古い応答を除外する。製品の管理と改善課題の編集は別version・別commandである。

Backendの契約・V46移行は`todo-backend/docs/project-product-master-design.md`を正本とする。UIの合成API browser journeyと、実DB/MySQL/MCPでの保存確認は検証結果を分けて記録する。


### ローカルログイン後に保護画面へ戻る

未認証のguardと共通Session失効は、元の保護画面のfullPathを`returnTo`としてLoginへ渡す。`loginReturn`は単一文字列・同一アプリ内path・4096文字以内を確認し、実Routerで既知の保護routeへ解決する。外部/protocol相対URL、backslash/control文字、重複query、未知/公開route、Loginへの循環を拒否する。ローカル認証後は通常のguardで現在permissionを再確認し、指定がなければDashboardへ進む。

Loginは表示済みのreason/OAuthエラーだけを除き、有効な復帰先をURLへ保持するため、ログイン前の再読込でも区間/改善課題の識別子を失わない。初期化・認証中のquery変更は最新値を使う。401は画面の片付け前にURLを確定し、Loginへ遷移した後の並行401も検証済みの復帰先を維持する。Session・所有token・入力本文を追加したりWeb Storageへ保存したりしない。GitHub OAuthを跨ぐ復帰先転送は追加していない。
