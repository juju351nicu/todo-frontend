import { defineStore } from "pinia";
import { ref, watch } from "vue";
import { useUserStore } from "@/features/auth/stores/user";
import type { PreparedImprovementDraft } from "@/features/improvement/types/improvement";

/** 登録先を選ぶ前の本文を、作成した本人と識別子へ結び付ける。 */
interface ImprovementDraftTransfer extends PreparedImprovementDraft {
  key: string;
  accountId: number;
}

/** 課題フォームまで本人の下書きをメモリー内で保持し、認証・権限変更で破棄する。永続化・API通信はしない。 */
export const useImprovementDraftStore = defineStore("improvement-draft", () => {
  const user = useUserStore();
  const pending = ref<ImprovementDraftTransfer | null>(null);
  const canUseDraft = () =>
    user.accountId !== null &&
    user.hasPermission("TASK_READ") &&
    user.hasPermission("TASK_CREATE") &&
    user.hasPermission("PROJECT_READ");
  watch(
    [
      () => user.accountId,
      () => user.hasPermission("TASK_READ"),
      () => user.hasPermission("TASK_CREATE"),
      () => user.hasPermission("PROJECT_READ"),
    ],
    () => {
      pending.value = null;
    },
    { flush: "sync" }
  );
  /** 本文を独立copyで保持する。登録先Projectと製品はここでは決めない。 */
  const createDraft = (content: PreparedImprovementDraft): string | null => {
    if (!canUseDraft()) return null;
    const key = crypto.randomUUID();
    pending.value = { ...content, key, accountId: user.accountId as number };
    return key;
  };
  /** 本人の識別子に一致した入力だけを返し、呼出し元の編集で保存済みの下書きを変えない。 */
  const peekDraft = (key: unknown): PreparedImprovementDraft | null => {
    const draft = pending.value;
    if (
      !canUseDraft() ||
      !draft ||
      typeof key !== "string" ||
      draft.key !== key ||
      draft.accountId !== user.accountId
    )
      return null;
    return {
      title: draft.title,
      detail: draft.detail,
      evidence: draft.evidence,
      wasTruncated: draft.wasTruncated,
    };
  };
  /** 明示取消・受理・遷移失敗の対象だけを捨て、後から作成した別の下書きは残す。 */
  const discardDraft = (key: unknown): void => {
    if (pending.value?.key === key) pending.value = null;
  };
  return { createDraft, peekDraft, discardDraft };
});
