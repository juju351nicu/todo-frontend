<script setup lang="ts">
import { computed } from "vue";
import type { ProjectProduct } from "@/features/product/types/product";
import { canAssignProduct, UNASSIGNED_PRODUCT } from "@/features/product/utils/product";
import type {
  Improvement,
  ImprovementProductInput,
  ImprovementProductSubmission,
} from "@/features/improvement/types/improvement";
import {
  isImprovementProductKey,
  getImprovementProductLabel,
} from "@/features/improvement/utils/improvement";
import StatusAlert from "@/shared/components/StatusAlert.vue";
import { useDialogForm } from "@/shared/composables/useDialogForm";

/** 課題・version・編集期間に属する製品入力。保存と現在権限の検査は親へ委ねる。 */
const props = defineProps<{
  improvement: Improvement;
  /** 現在のProjectのDB製品マスター。有効・無効を含む。 */
  products: readonly ProjectProduct[];
  productKey: string | undefined;
  editorKey: number;
  canWrite: boolean;
  isBusy: boolean;
  needsRefresh: boolean;
  errorMessages: string[];
  previousDraft: ImprovementProductInput | null;
}>();
const productOptions = computed(() => [
  { value: UNASSIGNED_PRODUCT, label: "未分類" },
  ...props.products
    .filter((product) => product.active || product.productKey === props.productKey)
    .map((product) => ({
      value: product.productKey,
      label: `${product.displayName}${product.active ? "" : "（無効）"}`,
    })),
]);
const emit = defineEmits<{
  save: [submission: ImprovementProductSubmission];
  cancel: [];
  refresh: [];
  restore: [];
}>();
const { form, canSubmit, submitForm, closeDialog } = useDialogForm<ImprovementProductSubmission>({
  initialForm: {
    projectId: 0,
    improvementId: 0,
    version: 0,
    editorKey: 0,
    productKey: UNASSIGNED_PRODUCT,
  },
  syncSources: [
    () => props.editorKey,
    () => props.improvement.improvementId,
    () => props.improvement.version,
    () => props.productKey,
  ],
  buildForm: () =>
    isImprovementProductKey(props.productKey)
      ? {
          projectId: props.improvement.projectId,
          improvementId: props.improvement.improvementId,
          version: props.improvement.version,
          editorKey: props.editorKey,
          productKey: props.productKey,
        }
      : undefined,
  isBusy: () => props.isBusy,
  canSubmit: (input) =>
    props.canWrite &&
    !props.needsRefresh &&
    canAssignProduct(input.productKey, props.products, props.productKey),
  onSave: (input) => emit("save", input),
  onClose: () => emit("cancel"),
});
const isInputDisabled = computed(() => props.isBusy || !props.canWrite || props.needsRefresh);
/** 最新の識別子・versionを保持し、競合前の製品選択だけを明示操作で戻す。 */
const restorePreviousDraft = (): void => {
  if (isInputDisabled.value || !props.previousDraft) return;
  form.value = { ...form.value, productKey: props.previousDraft.productKey };
  emit("restore");
};
</script>
<template>
  <form class="space-y-4" aria-label="改善課題の対象製品変更" @submit.prevent="submitForm">
    <h3 class="font-semibold">対象製品の変更</h3>
    <StatusAlert v-if="errorMessages.length" type="error"
      ><p v-for="message in errorMessages" :key="message">{{ message }}</p></StatusAlert
    >
    <UButton
      v-if="needsRefresh"
      type="button"
      color="neutral"
      variant="outline"
      :loading="isBusy"
      @click="emit('refresh')"
      >最新状態を確認</UButton
    >
    <StatusAlert v-if="previousDraft && !needsRefresh" type="warning">
      <p>
        最新の対象製品を表示しています。保存しようとした選択:
        {{ getImprovementProductLabel(previousDraft.productKey, products) }}
      </p>
      <UButton
        type="button"
        color="neutral"
        variant="outline"
        :disabled="isInputDisabled"
        @click="restorePreviousDraft"
        >保存していた入力を復元</UButton
      >
    </StatusAlert>
    <UFormField label="新しい対象製品" required>
      <USelect
        v-model="form.productKey"
        autofocus
        required
        :items="productOptions"
        :disabled="isInputDisabled"
        class="w-full"
      />
    </UFormField>
    <p class="text-sm text-muted">
      この課題を実装する製品を選択します。未分類を選ぶと分類を解除します。
    </p>
    <div class="flex flex-wrap justify-end gap-3">
      <UButton
        type="button"
        color="neutral"
        variant="outline"
        :disabled="isBusy"
        @click="closeDialog"
        >変更を取り消す</UButton
      >
      <UButton type="submit" :loading="isBusy" :disabled="!canSubmit">対象製品を保存</UButton>
    </div>
  </form>
</template>
