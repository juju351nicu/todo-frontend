/** 登録前に既存Taskフォームへ引き渡す画面用の入力。APIの保存済みTaskではない。 */
export interface TaskDraftContent {
  title: string;
  detail: string;
}
