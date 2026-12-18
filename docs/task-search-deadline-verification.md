# Task検索の完了済み期限表示

2026-12-18、Work Management本体のBUG343を修正した。Task検索で過去期限の完了済み行まで赤い「n日超過」と表示され、未完了の遅延と混同していた。

完了列のTaskは期限日を保持し、補助表示を中立色の「完了」とする。判定はBackendの`completed`を使い、列コード名や進捗100%から推測しない。未完了は従来の超過/今日/残日数と色を保つ。APIの`dueGroup`/`remainingDays`、DB、Taskの予定・担当・状態、人Timerは変更していない。

## 検証

- 360px/1280pxの実画面回帰を先に作り、修正前は完了済み過去期限行が「2日超過」のため2件とも失敗した。
- 修正後は開発画面2件とproduction配信画面2件が成功。各幅で完了/未完了と超過/今日/将来の6条件を照合し、未完了の進捗100%も完了へ誤分類しないことを確認した。
- 関連のTask検索composable/API・表示utilityのVitest、対象lint/format、production buildとTypeScript/Vue/E2Eの型検査が成功した。
- 合成Session/APIの画面検証。外部fontは取得せず空CSSへ置き換え、fallback fontを使用した。実HTTP/DBの通し確認、配備、全unit/全browserとは区別する。最初のE2E型検査は試験側がアプリのaliasを持つ型を直接importして失敗したため、合成fixtureの型推論へ戻して再確認した。
- CI31は利用者指示に従い調査・再実行なしでskip。CI成功とは扱わない。

証跡は `.local/verification/20261218-deadline/` と `test-results/`。不具合の先行失敗は`before.log`、修正後productionは`production-browser.log`。[共有可能な合成画面キャプチャ](images/task-search-deadline-1280.png)を添付する。

Optimus/Convoyの仕様書・検証成果は当該製品側が正本。本書はWork Management本体の表示改善だけを記録する。
