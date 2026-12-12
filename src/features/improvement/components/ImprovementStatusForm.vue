<script setup lang="ts">
import { computed } from "vue";
import type {
  Improvement,
  ImprovementStatusInput,
  ImprovementStatusSubmission,
} from "@/features/improvement/types/improvement";
import {
  getImprovementStatusLabel,
  IMPROVEMENT_RESOLUTION_MAX_LENGTH,
  isImprovementStatus,
  isValidImprovementStatusInput,
} from "@/features/improvement/utils/improvement";
import FieldCounter from "@/shared/components/FieldCounter.vue";
import StatusAlert from "@/shared/components/StatusAlert.vue";
import { useDialogForm } from "@/shared/composables/useDialogForm";

/** 現在の編集期間と対象に結び付いた、対応状態・検証内容の入力。APIは親が実行する。 */
const props = defineProps<{
  improvement: Improvement;
  editorKey: number;
  canWrite: boolean;
  isBusy: boolean;
  needsRefresh: boolean;
  errorMessages: string[];
  previousDraft: ImprovementStatusInput | null;
}>();
const emit = defineEmits<{
  save: [submission: ImprovementStatusSubmission];
  cancel: [];
  refresh: [];
  restore: [];
}>();
const statuses = ["OPEN", "IN_PROGRESS", "RESOLVED"].map((value) => ({
  value,
  label: getImprovementStatusLabel(value),
}));
const { form, canSubmit, submitForm, closeDialog } = useDialogForm<ImprovementStatusSubmission>({
  initialForm: {
    projectId: 0,
    improvementId: 0,
    version: 0,
    editorKey: 0,
    statusCode: "OPEN",
    resolution: "",
  },
  syncSources: [
    () => props.editorKey,
    () => props.improvement.improvementId,
    () => props.improvement.version,
  ],
  buildForm: () => {
    if (!isImprovementStatus(props.improvement.statusCode)) return undefined;
    return {
      projectId: props.improvement.projectId,
      improvementId: props.improvement.improvementId,
      version: props.improvement.version,
      editorKey: props.editorKey,
      statusCode: props.improvement.statusCode,
      resolution: props.improvement.resolution,
    };
  },
  isBusy: () => props.isBusy,
  canSubmit: (input) =>
    props.canWrite && !props.needsRefresh && isValidImprovementStatusInput(input),
  onSave: (input) => emit("save", input),
  onClose: () => emit("cancel"),
});
const isInputDisabled = computed(() => props.isBusy || !props.canWrite || props.needsRefresh);

/** 最新対象の識別子とversionを保ち、競合前の入力を明示操作で復元する。 */
const restorePreviousDraft = (): void => {
  if (isInputDisabled.value || !props.previousDraft) return;
  form.value = {
    ...form.value,
    statusCode: props.previousDraft.statusCode,
    resolution: props.previousDraft.resolution,
  };
  emit("restore");
};
</script>

<template>
  <form class="space-y-4" aria-label="改善課題の対応状況変更" @submit.prevent="submitForm">
    <h3 class="font-semibold">対応状況の変更</h3>
    <StatusAlert v-if="errorMessages.length" type="error">
      <p v-for="message in errorMessages" :key="message">{{ message }}</p>
    </StatusAlert>
    <UButton
      v-if="needsRefresh"
      type="button"
      color="neutral"
      variant="outline"
      :loading="isBusy"
      @click="emit('refresh')"
    >
      最新状態を確認
    </UButton>
    <StatusAlert v-if="previousDraft && !needsRefresh" type="warning">
      <p>最新の状態を表示しています。保存しようとした入力は次のとおりです。</p>
      <p>{{ getImprovementStatusLabel(previousDraft.statusCode) }}</p>
      <p class="whitespace-pre-wrap break-words">
        {{ previousDraft.resolution || "対応結果は未記入" }}
      </p>
      <UButton
        type="button"
        color="neutral"
        variant="outline"
        :disabled="isInputDisabled"
        @click="restorePreviousDraft"
      >
        保存していた入力を復元
      </UButton>
    </StatusAlert>
    <UFormField label="新しい対応状態" required>
      <USelect
        v-model="form.statusCode"
        autofocus
        required
        :items="statuses"
        :disabled="isInputDisabled"
        class="w-full"
      />
    </UFormField>
    <div class="relative">
      <UFormField label="対応結果・検証内容" :required="form.statusCode === 'RESOLVED'">
        <UTextarea
          v-model="form.resolution"
          :required="form.statusCode === 'RESOLVED'"
          :maxlength="IMPROVEMENT_RESOLUTION_MAX_LENGTH"
          :disabled="isInputDisabled"
          :rows="6"
          class="w-full"
        />
      </UFormField>
      <FieldCounter :value="form.resolution" :max="IMPROVEMENT_RESOLUTION_MAX_LENGTH" />
    </div>
    <p class="text-sm text-muted">
      解決済みにする場合は、対応内容と確認した結果を入力してください。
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
      <UButton type="submit" :loading="isBusy" :disabled="!canSubmit">対応状況を保存</UButton>
    </div>
  </form>
</template>
