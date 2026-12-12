<script setup lang="ts">
import type { TaskDraftPreparation } from "@/features/task/composables/useTaskDraftPreparation";
import {
  TASK_DETAIL_MAX_LENGTH,
  TASK_TITLE_MAX_LENGTH,
} from "@/features/task/constants/taskLimits";
import FieldCounter from "@/shared/components/FieldCounter.vue";
import StatusAlert from "@/shared/components/StatusAlert.vue";
import { useDialogForm } from "@/shared/composables/useDialogForm";

/** 出所別の作成処理から渡された下書きを編集し、通常Taskフォームへ進む確認Dialog。 */
const props = defineProps<{ draft: Omit<TaskDraftPreparation, "open"> }>();
const { form, closeDialog, handleDialogVisibility, submitForm } = useDialogForm({
  initialForm: { projectId: undefined as number | undefined, title: "", detail: "" },
  syncSources: [
    () => props.draft.isOpen.value,
    () => props.draft.title.value,
    () => props.draft.detail.value,
  ],
  buildForm: () => ({
    projectId: props.draft.projectId.value,
    title: props.draft.title.value,
    detail: props.draft.detail.value,
  }),
  isBusy: () => props.draft.isNavigating.value,
  onClose: () => props.draft.close(),
  onSave: (form) => {
    void props.draft.continueToTask(form);
  },
});
</script>

<template>
  <UModal
    :open="draft.isOpen.value"
    :dismissible="!draft.isNavigating.value"
    :close="draft.isNavigating.value ? false : undefined"
    title="改善Taskの下書き"
    description="登録先と内容を確認し、次の画面で担当者・日程を入力して登録します。"
    @update:open="handleDialogVisibility"
  >
    <template #body>
      <div class="space-y-4">
        <StatusAlert v-if="draft.wasTruncated.value" type="warning"
          >元の記録が長いため一部を省略しています。必要な内容を確認して編集してください。</StatusAlert
        >
        <StatusAlert v-if="draft.errorMessages.value.length" type="error"
          ><p v-for="message in draft.errorMessages.value" :key="message">
            {{ message }}
          </p></StatusAlert
        >
        <UFormField label="登録先Project" required
          ><USelect
            v-model="form.projectId"
            :items="draft.projectOptions.value"
            :loading="draft.isLoading.value"
            :disabled="draft.isLoading.value || draft.isNavigating.value"
            placeholder="Projectを選択"
            class="w-full"
        /></UFormField>
        <div class="relative">
          <UFormField label="改善Taskのタイトル" required>
            <UInput
              v-model="form.title"
              :maxlength="TASK_TITLE_MAX_LENGTH"
              :disabled="draft.isNavigating.value"
              class="w-full"
            />
          </UFormField>
          <FieldCounter :value="form.title" :max="TASK_TITLE_MAX_LENGTH" />
        </div>
        <div class="relative">
          <UFormField label="改善Taskの詳細" required>
            <UTextarea
              v-model="form.detail"
              :maxlength="TASK_DETAIL_MAX_LENGTH"
              :disabled="draft.isNavigating.value"
              :rows="10"
              class="w-full"
            />
          </UFormField>
          <FieldCounter :value="form.detail" :max="TASK_DETAIL_MAX_LENGTH" />
        </div>
      </div>
    </template>
    <template #footer
      ><div class="flex w-full justify-end gap-3">
        <UButton
          color="neutral"
          variant="outline"
          :disabled="draft.isNavigating.value"
          @click="closeDialog"
          >キャンセル</UButton
        ><UButton
          :loading="draft.isNavigating.value"
          :disabled="draft.isLoading.value || draft.isNavigating.value || !form.projectId"
          @click="submitForm"
          >Taskの入力へ</UButton
        >
      </div></template
    >
  </UModal>
</template>
