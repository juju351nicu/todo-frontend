<script setup lang="ts">
import type { ImprovementRecordSubmission } from "@/features/improvement/types/improvement";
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
}>();
const emit = defineEmits<{
  save: [submission: ImprovementRecordSubmission];
  cancel: [];
}>();
const kinds = ["BUG", "FEATURE", "PROCESS"].map((value) => ({
  value,
  label: getImprovementKindLabel(value),
}));
const { form, canSubmit, submitForm, closeDialog } = useDialogForm<ImprovementRecordSubmission>({
  initialForm: {
    projectId: 0,
    editorKey: 0,
    improvementKey: "",
    kind: "BUG",
    title: "",
    detail: "",
    evidence: "",
  },
  syncSources: [() => props.projectId, () => props.editorKey],
  buildForm: () => ({
    projectId: props.projectId,
    editorKey: props.editorKey,
    improvementKey: `ISSUE-${crypto.randomUUID().toUpperCase()}`,
    kind: "BUG",
    title: "",
    detail: "",
    evidence: "",
  }),
  isBusy: () => props.isBusy,
  canSubmit: (input) => props.canWrite && isValidImprovementRecordInput(input),
  onSave: (input) => emit("save", input),
  onClose: () => emit("cancel"),
});
</script>

<template>
  <form class="space-y-4" aria-label="改善課題の新規登録" @submit.prevent="submitForm">
    <StatusAlert v-if="errorMessages.length" type="error">
      <p v-for="message in errorMessages" :key="message">{{ message }}</p>
    </StatusAlert>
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
