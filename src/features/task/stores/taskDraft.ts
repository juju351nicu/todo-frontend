import { defineStore } from "pinia";
import { ref, watch } from "vue";
import { useUserStore } from "@/features/auth/stores/user";
import type { TaskDraftContent } from "@/features/task/types/taskDraft";

/** URLへ本文を載せず、メモリー内の下書きだけを指定するquery名。 */
export const TASK_DRAFT_QUERY_KEY = "taskDraft";

/** 作成した利用者と登録先Projectに限定する、一度だけ消費できる下書き。 */
interface TaskDraftTransfer extends TaskDraftContent {
  key: string;
  accountId: number;
  projectId: number;
}

/**
 * AI作業からTaskフォームへの下書きを画面遷移の間だけ保持する。永続化・API書込はしない。
 * 利用者変更と参照/登録権限の喪失で破棄し、URLのkeyだけでは別Projectへ取得できない。
 */
export const useTaskDraftStore = defineStore("task-draft", () => {
  const user = useUserStore();
  const pending = ref<TaskDraftTransfer | null>(null);
  const canUseDraft = () =>
    user.accountId !== null && user.hasPermission("TASK_READ") && user.hasPermission("TASK_CREATE");

  watch(
    [
      () => user.accountId,
      () => user.hasPermission("TASK_READ"),
      () => user.hasPermission("TASK_CREATE"),
    ],
    () => {
      pending.value = null;
    },
    { flush: "sync" }
  );

  /** 指定Project向けの入力を独立copyで保持し、本文を含まない識別子を返す。 */
  const createDraft = (projectId: number, content: TaskDraftContent): string | null => {
    if (!canUseDraft() || !Number.isSafeInteger(projectId) || projectId <= 0) return null;
    const key = crypto.randomUUID();
    pending.value = { ...content, key, accountId: user.accountId as number, projectId };
    return key;
  };

  /** 利用者・Project・keyが一致した下書きだけを一度返す。不一致では別の下書きを消さない。 */
  const takeDraft = (key: string, projectId: number): TaskDraftContent | null => {
    const draft = pending.value;
    if (
      !canUseDraft() ||
      !draft ||
      draft.key !== key ||
      draft.projectId !== projectId ||
      draft.accountId !== user.accountId
    )
      return null;
    pending.value = null;
    return { title: draft.title, detail: draft.detail };
  };

  /** 失敗した画面遷移の下書きだけを破棄し、後から作った別の下書きは残す。 */
  const discardDraft = (key: string): void => {
    if (pending.value?.key === key) pending.value = null;
  };
  return { createDraft, takeDraft, discardDraft };
});
