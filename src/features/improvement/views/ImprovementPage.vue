<script setup lang="ts">
import { useImprovementPage } from "@/features/improvement/composables/useImprovementPage";
import {
  getImprovementKindLabel,
  getImprovementStatusLabel,
  IMPROVEMENT_KEY_MAX_LENGTH,
} from "@/features/improvement/utils/improvement";
import TaskDraftPreparationDialog from "@/features/task/components/TaskDraftPreparationDialog.vue";
import { formatJstDateTime } from "@/features/time-tracking/utils/timeTracking";
import StatusAlert from "@/shared/components/StatusAlert.vue";

const {
  canRead,
  projectId,
  projectOptions,
  statusFilter,
  keyFilter,
  page,
  selectedImprovement,
  errorMessages,
  isProjectsLoading,
  hasLoadedProjects,
  isLoading,
  taskDraft,
  canPrevious,
  canNext,
  loadProjects,
  search,
  nextPage,
  previousPage,
  openDetail,
  prepareTask,
} = useImprovementPage();
const statuses = [
  { value: "ALL", label: "すべて" },
  { value: "OPEN", label: getImprovementStatusLabel("OPEN") },
  { value: "IN_PROGRESS", label: getImprovementStatusLabel("IN_PROGRESS") },
  { value: "RESOLVED", label: getImprovementStatusLabel("RESOLVED") },
];
</script>

<template>
  <main class="page-container py-6">
    <div class="mb-4 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 class="text-2xl font-bold">改善課題</h1>
        <p class="mt-2 text-sm text-muted">
          保存した不具合・機能要望・運用改善を確認し、必要なものをTaskの下書きへ引き継げます。
        </p>
      </div>
      <UButton
        v-if="canRead"
        color="neutral"
        variant="outline"
        :loading="isProjectsLoading"
        @click="loadProjects"
        >Projectを再読込</UButton
      >
    </div>
    <StatusAlert v-if="!canRead" type="warning"
      >改善課題の閲覧にはTaskとProjectの参照権限が必要です。</StatusAlert
    >
    <template v-else>
      <StatusAlert v-if="errorMessages.length" type="error" class="mb-4"
        ><p v-for="message in errorMessages" :key="message">{{ message }}</p></StatusAlert
      >
      <UCard class="mb-4">
        <form class="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 items-end" @submit.prevent="search">
          <UFormField label="参照するProject"
            ><USelect
              v-model="projectId"
              :items="projectOptions"
              :loading="isProjectsLoading"
              :disabled="isProjectsLoading"
              placeholder="Projectを選択"
              class="w-full"
          /></UFormField>
          <UFormField label="対応状態"
            ><USelect v-model="statusFilter" :items="statuses" class="w-full"
          /></UFormField>
          <UFormField label="課題キー（完全一致）"
            ><UInput
              v-model="keyFilter"
              :maxlength="IMPROVEMENT_KEY_MAX_LENGTH"
              placeholder="例: WMQ-20261212-009"
              class="w-full"
          /></UFormField>
          <UButton type="submit" :loading="isLoading" :disabled="!projectId || isProjectsLoading"
            >検索</UButton
          >
        </form>
      </UCard>
      <p v-if="!projectId" class="py-6 text-muted" role="status">
        {{
          hasLoadedProjects && !projectOptions.length
            ? "参照できるProjectがありません。"
            : "改善課題を確認するProjectを選択してください。"
        }}
      </p>
      <p v-else-if="isLoading" class="py-4 text-muted" role="status">
        改善課題を読み込んでいます。
      </p>
      <p v-else-if="page && !page.improvements.length" class="py-6 text-muted" role="status">
        条件に一致する改善課題はありません。
      </p>
      <ul v-if="page?.improvements.length" class="space-y-3" aria-label="改善課題一覧">
        <li v-for="improvement in page.improvements" :key="improvement.improvementId">
          <UCard>
            <div class="flex min-w-0 flex-wrap items-start justify-between gap-3">
              <div class="min-w-0 flex-1 break-words">
                <div class="mb-2 flex flex-wrap gap-2">
                  <UBadge color="neutral">{{ getImprovementKindLabel(improvement.kind) }}</UBadge
                  ><UBadge color="neutral">{{
                    getImprovementStatusLabel(improvement.statusCode)
                  }}</UBadge>
                </div>
                <h2 class="font-semibold">{{ improvement.title }}</h2>
                <p class="mt-1 text-sm text-muted">
                  {{ improvement.improvementKey }} / #{{ improvement.improvementId }}
                </p>
                <p class="mt-1 text-sm text-muted">
                  更新: {{ formatJstDateTime(improvement.updatedAt) }}
                </p>
              </div>
              <UButton
                color="neutral"
                variant="outline"
                :aria-label="`改善課題 ${improvement.improvementKey} の詳細`"
                :disabled="isLoading"
                @click="openDetail(improvement)"
                >詳細</UButton
              >
            </div>
          </UCard>
        </li>
      </ul>
      <nav v-if="page" class="mt-4 flex justify-between gap-3" aria-label="改善課題のページ">
        <UButton color="neutral" variant="outline" :disabled="!canPrevious" @click="previousPage"
          >前の課題</UButton
        >
        <UButton color="neutral" variant="outline" :disabled="!canNext" @click="nextPage"
          >次の課題</UButton
        >
      </nav>
    </template>
    <UModal
      :open="selectedImprovement !== null"
      title="改善課題の詳細"
      description="保存された現象・根拠・対応結果を確認できます。"
      @update:open="
        (open) => {
          if (!open) selectedImprovement = null;
        }
      "
    >
      <template #body>
        <div v-if="selectedImprovement" class="space-y-4 break-words">
          <h2 class="font-semibold">{{ selectedImprovement.title }}</h2>
          <p>
            {{ selectedImprovement.improvementKey }} / #{{ selectedImprovement.improvementId }} /
            Project #{{ selectedImprovement.projectId }}
          </p>
          <p>
            {{ getImprovementKindLabel(selectedImprovement.kind) }} /
            {{ getImprovementStatusLabel(selectedImprovement.statusCode) }}
          </p>
          <dl class="space-y-4">
            <div>
              <dt class="font-semibold">現象・期待する動作</dt>
              <dd class="mt-1 whitespace-pre-wrap">{{ selectedImprovement.detail }}</dd>
            </div>
            <div>
              <dt class="font-semibold">再現条件・根拠</dt>
              <dd class="mt-1 whitespace-pre-wrap">{{ selectedImprovement.evidence }}</dd>
            </div>
            <div>
              <dt class="font-semibold">対応結果</dt>
              <dd class="mt-1 whitespace-pre-wrap">
                {{ selectedImprovement.resolution || "未記入" }}
              </dd>
            </div>
          </dl>
          <p class="text-sm text-muted">
            登録: {{ formatJstDateTime(selectedImprovement.createdAt) }} / 更新:
            {{ formatJstDateTime(selectedImprovement.updatedAt) }}
          </p>
        </div>
      </template>
      <template #footer
        ><div class="flex w-full flex-wrap justify-end gap-3">
          <UButton color="neutral" variant="outline" @click="selectedImprovement = null"
            >閉じる</UButton
          ><UButton v-if="taskDraft.canPrepare.value" @click="prepareTask"
            >改善Taskの下書きを作る</UButton
          >
        </div></template
      >
    </UModal>
    <TaskDraftPreparationDialog :draft="taskDraft" />
  </main>
</template>
