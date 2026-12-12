import { computed, ref, shallowRef, type ComputedRef, type Ref } from "vue";
import { ImprovementApiError } from "@/features/improvement/api/improvementApi";
import type {
  Improvement,
  ImprovementEditorIdentity,
} from "@/features/improvement/types/improvement";
import { createLatestRequestTracker } from "@/shared/utils/latestRequest";

/** 状態/製品ごとの入力と保存APIを、共通の要求所有・再送・競合回復へ接続する契約。 */
interface ImprovementEditorOptions<Input extends object> {
  selected: Ref<Improvement | null>;
  canWrite: ComputedRef<boolean>;
  /** account/Project/課題の現在の識別子。nullは参照不可または画面終了。 */
  contextKey: () => string | null;
  readInput: (submission: unknown) => Input | null;
  persist: (
    selected: Improvement,
    request: Input & { version: number; commandKey: string }
  ) => Promise<unknown>;
  reloadPage: () => Promise<unknown>;
  reloadTarget: (selected: Improvement, isCurrent: () => boolean) => Promise<Improvement | null>;
  onAccessFailure: (error: unknown) => Promise<boolean>;
  onMissingTarget: () => void;
  onAccepted: () => void;
  invalidMessage: string;
}

const CONFLICT_MESSAGE =
  "ほかの操作で更新されています。最新状態を確認してから保存してください。入力内容は保持しています。";

/**
 * 改善課題の1種類の編集を所有する。現在権限・対象・編集期間を確認し、同じ入力だけ同じcommandで再試行する。
 * 受理履歴は採用せず一覧を再取得し、409では入力を保持して最新versionの確認を要求する。
 */
export const useImprovementEditor = <Input extends object>(
  options: ImprovementEditorOptions<Input>
) => {
  const isOpen = ref(false);
  const isSaving = ref(false);
  const isRefreshing = ref(false);
  const isBusy = computed(() => isSaving.value || isRefreshing.value);
  const key = ref(0);
  const errorMessages = ref<string[]>([]);
  const needsRefresh = ref(false);
  const previousDraft = shallowRef<Input | null>(null);
  const hasRefreshed = ref(false);
  const requests = createLatestRequestTracker();
  let command: {
    fingerprint: string;
    request: Input & { version: number; commandKey: string };
  } | null = null;

  /** 別の対象・利用者・画面へ編集と再送commandを持ち越さない。 */
  const clear = (): void => {
    requests.begin();
    key.value += 1;
    isOpen.value = false;
    isSaving.value = false;
    isRefreshing.value = false;
    errorMessages.value = [];
    needsRefresh.value = false;
    previousDraft.value = null;
    command = null;
    hasRefreshed.value = false;
  };
  const open = (): void => {
    if (!options.contextKey() || !options.canWrite.value || isBusy.value || isOpen.value) return;
    requests.begin();
    key.value += 1;
    command = null;
    previousDraft.value = null;
    errorMessages.value = needsRefresh.value ? [CONFLICT_MESSAGE] : [];
    isOpen.value = true;
  };
  /** 競合確認の必要性は残し、保存していない入力だけを取り消す。 */
  const cancel = (): void => {
    if (isBusy.value) return;
    requests.begin();
    key.value += 1;
    isOpen.value = false;
    errorMessages.value = [];
    previousDraft.value = null;
    command = null;
  };
  /** 識別子のABAはclearで世代を失効させ、古い完了・finallyで新しい編集を変更しない。 */
  const beginRequest = () => {
    const context = options.contextKey();
    const isLatest = requests.begin();
    return () => context !== null && context === options.contextKey() && isLatest();
  };
  /** 保存結果は履歴であるため採用せず、現在の検索結果を読み直す。 */
  const save = async (submission: ImprovementEditorIdentity & Input): Promise<void> => {
    const selected = options.selected.value;
    if (
      !options.contextKey() ||
      !submission ||
      !selected ||
      !isOpen.value ||
      !options.canWrite.value ||
      isBusy.value ||
      needsRefresh.value ||
      submission.editorKey !== key.value ||
      submission.projectId !== selected.projectId ||
      submission.improvementId !== selected.improvementId ||
      submission.version !== selected.version
    )
      return;
    const input = options.readInput(submission);
    if (!input) {
      errorMessages.value = [options.invalidMessage];
      return;
    }
    const fingerprint = JSON.stringify({
      projectId: selected.projectId,
      improvementId: selected.improvementId,
      version: selected.version,
      ...input,
    });
    if (command?.fingerprint !== fingerprint)
      command = {
        fingerprint,
        request: { ...input, version: selected.version, commandKey: crypto.randomUUID() },
      };
    const request = command.request;
    const isCurrent = beginRequest();
    isSaving.value = true;
    errorMessages.value = [];
    try {
      await options.persist(selected, request);
      if (!isCurrent()) return;
      options.onAccepted();
      await options.reloadPage();
    } catch (error: unknown) {
      if (!isCurrent() || (await options.onAccessFailure(error))) return;
      if (!isCurrent()) return;
      if (error instanceof ImprovementApiError && error.status === 409) {
        needsRefresh.value = true;
        previousDraft.value = input;
        command = null;
        errorMessages.value = [CONFLICT_MESSAGE];
      } else
        errorMessages.value = [
          error instanceof ImprovementApiError && error.status === 400
            ? options.invalidMessage
            : "保存結果を確認できませんでした。同じ内容で再試行するか、閉じて一覧を再検索してください。",
        ];
    } finally {
      if (isCurrent()) isSaving.value = false;
    }
  };
  /** 最新version・現在の操作可否を確認し、競合前の入力は明示的な復元用に保持する。 */
  const refreshLatest = async (): Promise<void> => {
    const selected = options.selected.value;
    if (!options.contextKey() || !selected || !isOpen.value || !needsRefresh.value || isBusy.value)
      return;
    const isCurrent = beginRequest();
    isRefreshing.value = true;
    try {
      const current = await options.reloadTarget(selected, isCurrent);
      if (!isCurrent()) return;
      if (!current) {
        options.onMissingTarget();
        return;
      }
      options.selected.value = current;
      key.value += 1;
      command = null;
      needsRefresh.value = false;
      errorMessages.value = options.canWrite.value
        ? []
        : ["現在の権限またはProject状態では更新できません。"];
      hasRefreshed.value = true;
    } catch (error: unknown) {
      if (!isCurrent() || (await options.onAccessFailure(error))) return;
      if (!isCurrent()) return;
      errorMessages.value = ["最新状態を取得できませんでした。入力内容を保持しています。"];
    } finally {
      if (isCurrent()) isRefreshing.value = false;
    }
  };
  return {
    canOpen: options.canWrite,
    isOpen,
    isSaving,
    isBusy,
    key,
    errorMessages,
    needsRefresh,
    previousDraft,
    needsListRefresh: computed(() => hasRefreshed.value || needsRefresh.value),
    open,
    cancel,
    clear,
    save,
    refreshLatest,
    clearPreviousDraft: () => {
      previousDraft.value = null;
    },
  };
};
