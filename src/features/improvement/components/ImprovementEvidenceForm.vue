<script setup lang="ts">
import { computed } from "vue";
import type {
  Improvement,
  ImprovementEvidenceInput,
  ImprovementEvidenceSubmission,
} from "@/features/improvement/types/improvement";
import {
  getImprovementEvidenceRemaining,
  isValidImprovementEvidenceInput,
} from "@/features/improvement/utils/improvement";
import FieldCounter from "@/shared/components/FieldCounter.vue";
import StatusAlert from "@/shared/components/StatusAlert.vue";
import { useDialogForm } from "@/shared/composables/useDialogForm";

const props = defineProps<{
  improvement: Improvement;
  editorKey: number;
  canWrite: boolean;
  isBusy: boolean;
  needsRefresh: boolean;
  errorMessages: string[];
  previousDraft: ImprovementEvidenceInput | null;
}>();
const emit = defineEmits<{
  save: [submission: ImprovementEvidenceSubmission];
  cancel: [];
  refresh: [];
  restore: [];
}>();
const remaining = computed(() => getImprovementEvidenceRemaining(props.improvement.evidence));
const { form, canSubmit, submitForm, closeDialog } = useDialogForm<ImprovementEvidenceSubmission>({
  initialForm: { projectId: 0, improvementId: 0, version: 0, editorKey: 0, evidence: "" },
  syncSources: [
    () => props.editorKey,
    () => props.improvement.improvementId,
    () => props.improvement.version,
  ],
  buildForm: () => ({
    projectId: props.improvement.projectId,
    improvementId: props.improvement.improvementId,
    version: props.improvement.version,
    editorKey: props.editorKey,
    evidence: "",
  }),
  isBusy: () => props.isBusy,
  canSubmit: (input) =>
    props.canWrite &&
    !props.needsRefresh &&
    isValidImprovementEvidenceInput(input, props.improvement.evidence),
  onSave: (input) => emit("save", input),
  onClose: () => emit("cancel"),
});
const isInputDisabled = computed(() => props.isBusy || !props.canWrite || props.needsRefresh);
/** 最新の根拠を確認した後に、保存前の追加分だけを明示的に復元する。 */
const restorePreviousDraft = (): void => {
  if (isInputDisabled.value || !props.previousDraft) return;
  form.value = { ...form.value, evidence: props.previousDraft.evidence };
  emit("restore");
};
</script>

<template>
  <form class="space-y-4" aria-label="改善課題の根拠追記" @submit.prevent="submitForm">
    <h3 class="font-semibold">根拠を追記</h3>
    <p class="text-sm text-muted">保存済みの根拠の末尾に、調査や検証で分かったことを追加します。</p>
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
      >最新状態を確認</UButton
    >
    <StatusAlert v-if="previousDraft && !needsRefresh" type="warning">
      <p>最新の根拠を表示しています。保存しようとした追加分を確認してください。</p>
      <p class="whitespace-pre-wrap break-words">{{ previousDraft.evidence }}</p>
      <UButton
        type="button"
        color="neutral"
        variant="outline"
        :disabled="isInputDisabled"
        @click="restorePreviousDraft"
        >保存していた入力を復元</UButton
      >
    </StatusAlert>
    <StatusAlert v-if="remaining === 0" type="warning"
      >根拠が文字数上限に達しています。</StatusAlert
    >
    <UFormField label="追加の根拠" required>
      <UTextarea
        v-model="form.evidence"
        :disabled="isInputDisabled || remaining === 0"
        :maxlength="remaining"
        :rows="5"
        autoresize
        class="w-full"
      />
    </UFormField>
    <FieldCounter :value="form.evidence" :max="remaining" />
    <div class="flex flex-wrap justify-end gap-3">
      <UButton
        type="button"
        color="neutral"
        variant="outline"
        :disabled="isBusy"
        @click="closeDialog"
        >キャンセル</UButton
      >
      <UButton type="submit" :loading="isBusy" :disabled="!canSubmit">根拠を追加</UButton>
    </div>
  </form>
</template>
