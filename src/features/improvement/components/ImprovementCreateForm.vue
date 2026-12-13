<script setup lang="ts">
import { computed } from "vue";
import type { ProjectProduct } from "@/features/product/types/product";
import { canAssignProduct, UNASSIGNED_PRODUCT } from "@/features/product/utils/product";
import type {
  ImprovementRecordSubmission,
  PreparedImprovementDraft,
} from "@/features/improvement/types/improvement";
import {
  getImprovementKindLabel,
  IMPROVEMENT_KEY_MAX_LENGTH,
  IMPROVEMENT_TITLE_MAX_LENGTH,
  IMPROVEMENT_TEXT_MAX_LENGTH,
  isValidImprovementRecordInput,
} from "@/features/improvement/utils/improvement";
import FieldCounter from "@/shared/components/FieldCounter.vue";
import StatusAlert from "@/shared/components/StatusAlert.vue";
import { useDialogForm } from "@/shared/composables/useDialogForm";

/** 現在の登録先と入力期間に属する課題本文。登録APIと再送は親が所有する。 */
const props = defineProps<{
  projectId: number;
  editorKey: number;
  canWrite: boolean;
  isBusy: boolean;
  errorMessages: string[];
  /** 登録先の現在の製品。未取得なら製品指定なしだけを選べる。 */
  products?: readonly ProjectProduct[];
  initialProductKey?: string;
  /** 現在の入力期間にだけ使う本人の下書き。登録先・種類・製品は引き継がない。 */
  initialDraft?: PreparedImprovementDraft | null;
}>();
const emit = defineEmits<{
  save: [submission: ImprovementRecordSubmission];
  cancel: [];
}>();
const kinds = ["BUG", "FEATURE", "PROCESS"].map((value) => ({
  value,
  label: getImprovementKindLabel(value),
}));
const productOptions = computed(() => [
  { value: UNASSIGNED_PRODUCT, label: "未分類" },
  ...(props.products ?? [])
    .filter((product) => product.active)
    .map((product) => ({ value: product.productKey, label: product.displayName })),
]);
const initialProductKey = computed(() => {
  const requested = props.initialProductKey ?? UNASSIGNED_PRODUCT;
  return canAssignProduct(requested, props.products ?? []) ? requested : UNASSIGNED_PRODUCT;
});
const { form, canSubmit, submitForm, closeDialog } = useDialogForm<ImprovementRecordSubmission>({
  initialForm: {
    projectId: 0,
    editorKey: 0,
    improvementKey: "",
    kind: "BUG",
    title: "",
    detail: "",
    evidence: "",
    productKey: UNASSIGNED_PRODUCT,
  },
  // 製品の再取得では本文や選択を初期化せず、保存可否だけを現在の一覧で再検査する。
  syncSources: [() => props.projectId, () => props.editorKey],
  buildForm: () => ({
    projectId: props.projectId,
    editorKey: props.editorKey,
    improvementKey: `ISSUE-${crypto.randomUUID().toUpperCase()}`,
    kind: "BUG",
    title: props.initialDraft?.title ?? "",
    detail: props.initialDraft?.detail ?? "",
    evidence: props.initialDraft?.evidence ?? "",
    productKey: initialProductKey.value,
  }),
  isBusy: () => props.isBusy,
  canSubmit: (input) =>
    props.canWrite &&
    isValidImprovementRecordInput(input) &&
    canAssignProduct(input.productKey ?? UNASSIGNED_PRODUCT, props.products ?? []),
  onSave: ({ productKey, ...input }) =>
    emit(
      "save",
      productKey && productKey !== UNASSIGNED_PRODUCT ? { ...input, productKey } : input
    ),
  onClose: () => emit("cancel"),
});
const isProductUnavailable = computed(
  () => !canAssignProduct(form.value.productKey ?? UNASSIGNED_PRODUCT, props.products ?? [])
);
</script>

<template>
  <form class="space-y-4" aria-label="改善課題の新規登録" @submit.prevent="submitForm">
    <StatusAlert v-if="initialDraft?.wasTruncated" type="warning">
      長い記録は入力上限に合わせて省略しています。必要な内容を確認してください。
    </StatusAlert>
    <StatusAlert v-if="errorMessages.length" type="error">
      <p v-for="message in errorMessages" :key="message">{{ message }}</p>
    </StatusAlert>
    <StatusAlert v-if="isProductUnavailable" type="warning">
      選択した製品は利用できなくなりました。記録する製品を選び直してください。
    </StatusAlert>
    <UFormField
      label="記録する製品"
      description="対象が決まっていない場合は「未分類」のまま記録できます。"
    >
      <USelect
        v-model="form.productKey"
        :items="productOptions"
        :disabled="isBusy || !canWrite"
        class="w-full"
      />
    </UFormField>
    <UFormField label="課題の種類" required>
      <USelect v-model="form.kind" :items="kinds" :disabled="isBusy || !canWrite" class="w-full" />
    </UFormField>
    <div class="relative">
      <UFormField label="件名" required>
        <UInput
          v-model="form.title"
          autofocus
          required
          :maxlength="IMPROVEMENT_TITLE_MAX_LENGTH"
          :disabled="isBusy || !canWrite"
          class="w-full"
        />
      </UFormField>
      <FieldCounter :value="form.title" :max="IMPROVEMENT_TITLE_MAX_LENGTH" />
    </div>
    <div class="relative">
      <UFormField label="現象・期待する動作" required>
        <UTextarea
          v-model="form.detail"
          required
          :rows="4"
          :maxlength="IMPROVEMENT_TEXT_MAX_LENGTH"
          :disabled="isBusy || !canWrite"
          class="w-full"
        />
      </UFormField>
      <FieldCounter :value="form.detail" :max="IMPROVEMENT_TEXT_MAX_LENGTH" />
    </div>
    <div class="relative">
      <UFormField label="再現条件・根拠" required>
        <UTextarea
          v-model="form.evidence"
          required
          :rows="4"
          :maxlength="IMPROVEMENT_TEXT_MAX_LENGTH"
          :disabled="isBusy || !canWrite"
          class="w-full"
        />
      </UFormField>
      <FieldCounter :value="form.evidence" :max="IMPROVEMENT_TEXT_MAX_LENGTH" />
    </div>
    <UFormField
      label="課題キー"
      description="検索や共有に使います。自動入力されたキーは変更できます。"
      required
    >
      <UInput
        v-model="form.improvementKey"
        required
        :maxlength="IMPROVEMENT_KEY_MAX_LENGTH"
        :disabled="isBusy || !canWrite"
        class="w-full"
      />
    </UFormField>
    <div class="flex flex-wrap justify-end gap-3">
      <UButton
        type="button"
        color="neutral"
        variant="outline"
        :disabled="isBusy"
        @click="closeDialog"
        >登録を取り消す</UButton
      >
      <UButton type="submit" :loading="isBusy" :disabled="!canSubmit">改善課題を保存</UButton>
    </div>
  </form>
</template>
