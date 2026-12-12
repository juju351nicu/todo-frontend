/** 登録前に既存Taskフォームへ引き渡す画面用の入力。APIの保存済みTaskではない。 */
export interface TaskDraftContent {
  title: string;
  detail: string;
}

/** Task入力上限へ収めた本文と、確認画面へ知らせる省略の有無。 */
export interface PreparedTaskDraft extends TaskDraftContent {
  wasTruncated: boolean;
}
