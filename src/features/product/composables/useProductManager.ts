import { computed, onScopeDispose, ref, watch } from "vue";
import { useUserStore } from "@/features/auth/stores/user";
import { useSessionExpiry } from "@/features/auth/composables/useSessionExpiry";
import {
  createProjectProduct,
  getProjectProducts,
  updateProjectProduct,
  ProductApiError,
} from "@/features/product/api/productApi";
import type {
  ProductCatalog,
  ProjectProduct,
  ProductInput,
  ProductCreateRequest,
  ProductUpdateRequest,
} from "@/features/product/types/product";
import {
  isProductKey,
  PRODUCT_NAME_MAX,
  UNASSIGNED_PRODUCT,
} from "@/features/product/utils/product";
import { isUnauthorizedApiError } from "@/shared/utils/apiError";

/**
 * 製品管理Dialogの取得・入力・保存を所有する。画面/Project/本人変更で古い応答を失効させる。
 * 保存応答を現在値とせず再取得し、通信失敗時の同じ入力だけ同じcommandで再送する。
 */
export const useProductManager = (projectId: () => number | undefined, onChanged: () => void) => {
  const user = useUserStore();
  const { expireSession } = useSessionExpiry();
  const isOpen = ref(false),
    isLoading = ref(false),
    isSaving = ref(false);
  const catalog = ref<ProductCatalog | null>(null);
  const selected = ref<ProjectProduct | null>(null);
  const productKey = ref(""),
    displayName = ref(""),
    active = ref(true);
  const error = ref(""),
    notice = ref("");
  const needsRefresh = ref(false);
  const previousDraft = ref<(ProductInput & { productKey: string }) | null>(null);
  let generation = 0,
    disposed = false;
  let pending: {
    fingerprint: string;
    request: ProductCreateRequest | ProductUpdateRequest;
  } | null = null;
  const isBusy = computed(() => isLoading.value || isSaving.value);
  const canManage = computed(
    () =>
      user.accountId !== null &&
      user.hasPermission("TASK_UPDATE") &&
      catalog.value?.canManage === true
  );
  const canSave = computed(
    () =>
      canManage.value &&
      (selected.value === null ||
        (selected.value.projectId === projectId() &&
          selected.value.productKey === productKey.value &&
          catalog.value?.products.some(
            (product) =>
              product.productKey === selected.value?.productKey &&
              product.version === selected.value?.version
          ))) &&
      !isBusy.value &&
      !needsRefresh.value &&
      isProductKey(productKey.value) &&
      productKey.value !== UNASSIGNED_PRODUCT &&
      displayName.value.trim().length > 0 &&
      displayName.value.length <= PRODUCT_NAME_MAX
  );
  /** 本人やProjectをまたいでマスター・編集対象・再送要求を使い回さない。 */
  const clear = (): void => {
    generation++;
    isOpen.value = false;
    isLoading.value = false;
    isSaving.value = false;
    catalog.value = null;
    selected.value = null;
    pending = null;
    previousDraft.value = null;
    productKey.value = "";
    displayName.value = "";
    active.value = true;
    needsRefresh.value = false;
    error.value = "";
    notice.value = "";
  };
  const contextKey = (): string => `${user.accountId}:${projectId()}`;
  /** 401でSessionを破棄し、403/404では旧マスターと未送信の編集を消す。 */
  const handleAccessFailure = async (cause: unknown): Promise<boolean> => {
    if (isUnauthorizedApiError(cause)) {
      await expireSession(clear);
      return true;
    }
    if (cause instanceof ProductApiError && (cause.status === 403 || cause.status === 404)) {
      clear();
      error.value = "このProjectの製品を管理できません。Projectと権限を確認してください。";
      return true;
    }
    return false;
  };
  /** 現在の参照範囲のマスターだけを反映し、競合前の入力を自動上書きしない。 */
  const load = async (): Promise<void> => {
    const sourceProject = projectId();
    if (disposed || !isOpen.value || isBusy.value || sourceProject === undefined) return;
    const request = ++generation,
      context = contextKey();
    isLoading.value = true;
    error.value = "";
    try {
      const loaded = await getProjectProducts(sourceProject);
      if (request !== generation || context !== contextKey()) return;
      catalog.value = loaded;
      if (needsRefresh.value)
        notice.value =
          "最新一覧を確認し、編集する製品を選び直してください。保存前の入力も保持しています。";
    } catch (cause: unknown) {
      if (request !== generation || context !== contextKey()) return;
      if (!(await handleAccessFailure(cause)))
        error.value = "製品マスターを取得できませんでした。再読込してください。";
    } finally {
      if (request === generation) isLoading.value = false;
    }
  };
  /** 明示的に開いたときだけ取得する。無操作Sessionを延ばすpollingはしない。 */
  const open = async (): Promise<void> => {
    if (disposed || isBusy.value || projectId() === undefined) return;
    clear();
    isOpen.value = true;
    await load();
  };
  /** 一覧の現在値から編集を開始する。以前の入力は同じ製品のときだけ復元候補に残す。 */
  const edit = (product: ProjectProduct | null): void => {
    if (disposed || isBusy.value || !canManage.value) return;
    const current = product
      ? catalog.value?.products.find(
          (item) => item.productKey === product.productKey && item.version === product.version
        )
      : null;
    if (product && !current) return;
    selected.value = current ?? null;
    productKey.value = current?.productKey ?? "";
    displayName.value = current?.displayName ?? "";
    active.value = current?.active ?? true;
    needsRefresh.value = false;
    pending = null;
    error.value = "";
    if (previousDraft.value?.productKey !== productKey.value) previousDraft.value = null;
  };
  /** 最新の識別子・versionを保ち、保存前の表示名・有効状態だけを明示的に戻す。 */
  const restore = (): void => {
    if (
      isBusy.value ||
      needsRefresh.value ||
      !previousDraft.value ||
      previousDraft.value.productKey !== productKey.value
    )
      return;
    displayName.value = previousDraft.value.displayName;
    active.value = previousDraft.value.active;
    previousDraft.value = null;
  };
  /** 二重送信・古い対象を拒否し、同じ本文の明示再試行だけ同じcommandを使う。 */
  const save = async (): Promise<void> => {
    const sourceProject = projectId();
    if (disposed || !isOpen.value || !canSave.value || sourceProject === undefined) return;
    const context = contextKey(),
      requestGeneration = ++generation;
    const key = productKey.value,
      editing = selected.value;
    const input = { displayName: displayName.value, active: active.value };
    const body = editing ? { ...input, version: editing.version } : { ...input, productKey: key };
    const fingerprint = JSON.stringify([context, key, body]);
    if (pending?.fingerprint !== fingerprint)
      pending = { fingerprint, request: { commandKey: crypto.randomUUID(), ...body } };
    isSaving.value = true;
    error.value = "";
    notice.value = "";
    let accepted = false;
    try {
      if (editing)
        await updateProjectProduct(sourceProject, key, pending.request as ProductUpdateRequest);
      else await createProjectProduct(sourceProject, pending.request as ProductCreateRequest);
      if (requestGeneration !== generation || context !== contextKey()) return;
      accepted = true;
      pending = null;
      const current = await getProjectProducts(sourceProject);
      if (requestGeneration !== generation || context !== contextKey()) return;
      catalog.value = current;
      selected.value = null;
      productKey.value = "";
      displayName.value = "";
      active.value = true;
      previousDraft.value = null;
      notice.value = "製品の保存を受け付け、現在の一覧を取得しました。";
      onChanged();
    } catch (cause: unknown) {
      if (requestGeneration !== generation || context !== contextKey()) return;
      if (await handleAccessFailure(cause)) return;
      if (accepted) {
        needsRefresh.value = true;
        error.value =
          "製品の保存は受け付けましたが、現在の一覧を取得できませんでした。再読込して確認してください。";
        onChanged();
      } else if (cause instanceof ProductApiError && cause.status === 409) {
        previousDraft.value = { productKey: key, ...input };
        needsRefresh.value = true;
        pending = null;
        error.value = "製品コードの重複または更新の競合です。最新一覧を確認してください。";
      } else
        error.value =
          "製品を保存できませんでした。入力を保持しています。同じ内容で再試行できます。";
    } finally {
      if (requestGeneration === generation) isSaving.value = false;
    }
  };
  const close = (): void => {
    if (!isBusy.value) clear();
  };
  watch(
    [
      projectId,
      () => user.accountId,
      () => user.hasPermission("TASK_UPDATE"),
      () => user.hasPermission("TASK_READ"),
    ],
    clear,
    { flush: "sync" }
  );
  onScopeDispose(() => {
    disposed = true;
    clear();
  });
  return {
    isOpen,
    isLoading,
    isSaving,
    isBusy,
    canManage,
    canSave,
    catalog,
    selected,
    productKey,
    displayName,
    active,
    error,
    notice,
    needsRefresh,
    previousDraft,
    open,
    load,
    edit,
    restore,
    save,
    close,
  };
};
