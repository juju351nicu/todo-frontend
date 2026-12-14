<script setup lang="ts">
import { useRoute, useRouter } from "vue-router";
import { ROUTE_NAMES } from "@/app/router/routeNames";
import {
  readImprovementLink,
  buildImprovementLink,
} from "@/features/improvement/utils/improvementLink";
import ProjectProductManager from "@/features/product/components/ProjectProductManager.vue";
import { useImprovementPage } from "@/features/improvement/composables/useImprovementPage";
import ImprovementProductForm from "@/features/improvement/components/ImprovementProductForm.vue";
import ImprovementCreateForm from "@/features/improvement/components/ImprovementCreateForm.vue";
import ImprovementEvidenceForm from "@/features/improvement/components/ImprovementEvidenceForm.vue";
import ImprovementStatusForm from "@/features/improvement/components/ImprovementStatusForm.vue";
import {
  getImprovementKindLabel,
  getImprovementStatusLabel,
  IMPROVEMENT_KEY_MAX_LENGTH,
  IMPROVEMENT_KEYWORD_MAX_LENGTH,
} from "@/features/improvement/utils/improvement";
import TaskDraftPreparationDialog from "@/features/task/components/TaskDraftPreparationDialog.vue";
import { formatJstDateTime } from "@/features/time-tracking/utils/timeTracking";
import StatusAlert from "@/shared/components/StatusAlert.vue";
import EvidenceText from "@/shared/components/EvidenceText.vue";
import { IMPROVEMENT_DRAFT_QUERY_KEY } from "@/features/improvement/utils/improvementDraft";

const route = useRoute();
const router = useRouter();
/** 完了した入力の識別子だけを取り除き、保存済みの本文を再読込で失った下書きとして案内しない。 */
const clearDraftLink = (key: string): void => {
  if (route.query[IMPROVEMENT_DRAFT_QUERY_KEY] !== key) return;
  const { [IMPROVEMENT_DRAFT_QUERY_KEY]: _improvementDraft, ...query } = route.query;
  void router.replace({ query });
};
const {
  canRead,
  creation,
  projectId,
  projectOptions,
  statusFilter,
  productFilter,
  canFilterProducts,
  productFilters,
  productCatalog,
  reloadProducts,
  productEditor,
  isEditorBusy,
  getProductLabel,
  keyFilter,
  keywordFilter,
  page,
  selectedImprovement,
  errorMessages,
  noticeMessage,
  isProjectsLoading,
  hasLoadedProjects,
  isLoading,
  taskDraft,
  statusEditor,
  evidenceEditor,
  isAnyEditorOpen,
  canPrevious,
  canNext,
  loadProjects,
  search,
  nextPage,
  previousPage,
  openDetail,
  closeDetail,
  handleDetailVisibility,
  prepareTask,
} = useImprovementPage(
  () =>
    route.name === ROUTE_NAMES.improvements ? readImprovementLink(route.query) : { kind: "none" },
  () =>
    route.name === ROUTE_NAMES.improvements ? route.query[IMPROVEMENT_DRAFT_QUERY_KEY] : undefined,
  clearDraftLink
);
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
      <div class="flex flex-wrap gap-3">
        <UButton
          v-if="creation.canOpen.value"
          :disabled="isEditorBusy || isLoading"
          @click="creation.open"
          >{{ creation.sourceDraft.value ? "AI記録の下書きを開く" : "改善課題を記録" }}</UButton
        >
        <UButton
          v-if="canRead"
          color="neutral"
          variant="outline"
          :loading="isProjectsLoading"
          @click="loadProjects"
          >Projectを再読込</UButton
        >
      </div>
    </div>
    <StatusAlert v-if="!canRead" type="warning"
      >改善課題の閲覧にはTaskとProjectの参照権限が必要です。</StatusAlert
    >
    <template v-else>
      <StatusAlert v-if="creation.sourceDraft.value" type="info" class="mb-4">
        AI記録の下書きがあります。登録先Projectを選んで入力を開き、課題の種類と記録する製品を確認してください。元の作業製品は出所として引き継ぎます。
      </StatusAlert>
      <StatusAlert v-else-if="creation.draftUnavailable.value" type="warning" class="mb-4">
        下書きが見つかりません。AI作業からもう一度開いてください。
      </StatusAlert>
      <StatusAlert v-if="errorMessages.length" type="error" class="mb-4"
        ><p v-for="message in errorMessages" :key="message">{{ message }}</p></StatusAlert
      >
      <StatusAlert v-if="noticeMessage" type="success" class="mb-4">{{
        noticeMessage
      }}</StatusAlert>
      <UCard class="mb-4">
        <form
          class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 items-end"
          @submit.prevent="search"
        >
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
          <UFormField
            label="対象製品"
            :description="
              page && !canFilterProducts
                ? 'この接続先では対象製品の分類を利用できません。'
                : undefined
            "
            ><USelect
              v-model="productFilter"
              :items="productFilters"
              :disabled="!canFilterProducts || isLoading"
              class="w-full"
          /></UFormField>
          <UFormField label="課題キー（完全一致）"
            ><UInput
              v-model="keyFilter"
              :maxlength="IMPROVEMENT_KEY_MAX_LENGTH"
              placeholder="例: WMQ-20261212-009"
              class="w-full"
          /></UFormField>
          <UFormField
            label="キーワード"
            description="件名・現象・根拠・対応結果・課題キーを部分一致で検索"
            ><UInput
              v-model="keywordFilter"
              :maxlength="IMPROVEMENT_KEYWORD_MAX_LENGTH"
              placeholder="例: 非同期検証"
              class="w-full"
          /></UFormField>
          <UButton type="submit" :loading="isLoading" :disabled="!projectId || isProjectsLoading"
            >検索</UButton
          >
        </form>
        <p v-if="page?.keywordFilter" class="mt-3 text-sm text-muted">
          適用中の検索語: {{ page.keywordFilter }}
        </p>
      </UCard>
      <div v-if="projectId && productCatalog?.canManage" class="mb-4">
        <ProjectProductManager
          :key="projectId"
          :project-id="projectId"
          :can-open="productCatalog.canManage && !isEditorBusy"
          @changed="reloadProducts"
        />
      </div>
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
                <p class="mb-2 text-sm">
                  対象製品: {{ getProductLabel(improvement.improvementId) }}
                </p>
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
      :open="creation.isOpen.value"
      :dismissible="!creation.isBusy.value"
      :close="creation.isBusy.value ? false : undefined"
      title="改善課題を記録"
      description="担当や予定を決める前の不具合・要望を保存します。"
      @update:open="
        (open) => {
          if (!open) creation.cancel();
        }
      "
    >
      <template #body>
        <div v-if="creation.project.value" class="space-y-4">
          <p>登録先: {{ creation.project.value.name }}</p>
          <UButton
            v-if="!creation.accepted.value"
            color="neutral"
            variant="outline"
            :loading="isLoading"
            :disabled="creation.isBusy.value"
            @click="reloadProducts"
            >製品一覧を更新</UButton
          >
          <template v-if="creation.accepted.value">
            <StatusAlert :type="creation.isBusy.value ? 'info' : 'warning'">
              <p v-if="creation.isBusy.value">登録した課題の現在の内容を確認しています。</p>
              <template v-else
                ><p v-for="message in creation.errorMessages.value" :key="message">
                  {{ message }}
                </p></template
              >
            </StatusAlert>
            <p class="break-words">課題キー: {{ creation.accepted.value.improvementKey }}</p>
            <div class="flex flex-wrap justify-end gap-3">
              <UButton
                color="neutral"
                variant="outline"
                :disabled="creation.isBusy.value"
                @click="creation.cancel"
                >閉じる</UButton
              >
              <UButton :loading="creation.isBusy.value" @click="creation.reload"
                >登録した課題を再読込</UButton
              >
            </div>
          </template>
          <ImprovementCreateForm
            v-else
            :key="creation.key.value"
            :project-id="creation.project.value.projectId"
            :editor-key="creation.key.value"
            :can-write="creation.canOpen.value && !isLoading"
            :is-busy="creation.isBusy.value"
            :products="productCatalog?.products"
            :initial-product-key="creation.initialProductKey.value"
            :initial-draft="creation.initialDraft.value"
            :error-messages="creation.errorMessages.value"
            @save="creation.save"
            @cancel="creation.cancel"
          />
        </div>
      </template>
    </UModal>
    <UModal
      :open="selectedImprovement !== null"
      :dismissible="!isEditorBusy"
      :close="isEditorBusy ? false : undefined"
      title="改善課題の詳細"
      description="保存された現象・根拠・対応結果を確認できます。"
      @update:open="handleDetailVisibility"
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
          <p>対象製品: {{ getProductLabel(selectedImprovement.improvementId) }}</p>
          <dl class="space-y-4">
            <div>
              <dt class="font-semibold">現象・期待する動作</dt>
              <dd class="mt-1"><EvidenceText :text="selectedImprovement.detail" /></dd>
            </div>
            <div>
              <dt class="font-semibold">再現条件・根拠</dt>
              <dd class="mt-1"><EvidenceText :text="selectedImprovement.evidence" /></dd>
            </div>
            <div>
              <dt class="font-semibold">対応結果</dt>
              <dd class="mt-1">
                <EvidenceText :text="selectedImprovement.resolution || '未記入'" />
              </dd>
            </div>
          </dl>
          <p class="text-sm text-muted">
            登録: {{ formatJstDateTime(selectedImprovement.createdAt) }} / 更新:
            {{ formatJstDateTime(selectedImprovement.updatedAt) }}
          </p>
          <ImprovementEvidenceForm
            v-if="evidenceEditor.isOpen.value"
            :key="evidenceEditor.key.value"
            :improvement="selectedImprovement"
            :editor-key="evidenceEditor.key.value"
            :can-write="evidenceEditor.canOpen.value"
            :is-busy="evidenceEditor.isBusy.value"
            :needs-refresh="evidenceEditor.needsRefresh.value"
            :error-messages="evidenceEditor.errorMessages.value"
            :previous-draft="evidenceEditor.previousDraft.value"
            @save="evidenceEditor.save"
            @cancel="evidenceEditor.cancel"
            @refresh="evidenceEditor.refreshLatest"
            @restore="evidenceEditor.clearPreviousDraft"
          />
          <ImprovementStatusForm
            v-if="statusEditor.isOpen.value"
            :key="statusEditor.key.value"
            :improvement="selectedImprovement"
            :editor-key="statusEditor.key.value"
            :can-write="statusEditor.canOpen.value"
            :is-busy="statusEditor.isBusy.value"
            :needs-refresh="statusEditor.needsRefresh.value"
            :error-messages="statusEditor.errorMessages.value"
            :previous-draft="statusEditor.previousDraft.value"
            @save="statusEditor.save"
            @cancel="statusEditor.cancel"
            @refresh="statusEditor.refreshLatest"
            @restore="statusEditor.clearPreviousDraft"
          />
          <ImprovementProductForm
            v-if="productEditor.isOpen.value"
            :key="productEditor.key.value"
            :improvement="selectedImprovement"
            :product-key="page?.productKeysByImprovementId?.[selectedImprovement.improvementId]"
            :products="productCatalog?.products ?? []"
            :editor-key="productEditor.key.value"
            :can-write="productEditor.canOpen.value"
            :is-busy="productEditor.isBusy.value"
            :needs-refresh="productEditor.needsRefresh.value"
            :error-messages="productEditor.errorMessages.value"
            :previous-draft="productEditor.previousDraft.value"
            @save="productEditor.save"
            @cancel="productEditor.cancel"
            @refresh="productEditor.refreshLatest"
            @restore="productEditor.clearPreviousDraft"
          />
        </div>
      </template>
      <template v-if="!isAnyEditorOpen" #footer
        ><div class="flex w-full flex-wrap justify-end gap-3">
          <UButton color="neutral" variant="outline" @click="closeDetail">閉じる</UButton
          ><UButton
            v-if="selectedImprovement"
            :to="buildImprovementLink(selectedImprovement)"
            target="_blank"
            icon="i-mdi-link-variant"
            color="neutral"
            variant="outline"
            >この課題へのリンク</UButton
          ><UButton
            v-if="evidenceEditor.canOpen.value"
            color="neutral"
            variant="outline"
            @click="evidenceEditor.open"
            >根拠を追記</UButton
          ><UButton
            v-if="statusEditor.canOpen.value"
            color="neutral"
            variant="outline"
            @click="statusEditor.open"
            >対応状況を変更</UButton
          ><UButton
            v-if="productEditor.canOpen.value"
            color="neutral"
            variant="outline"
            @click="productEditor.open"
            >対象製品を変更</UButton
          ><UButton v-if="taskDraft.canPrepare.value" @click="prepareTask"
            >改善Taskの下書きを作る</UButton
          >
        </div></template
      >
    </UModal>
    <TaskDraftPreparationDialog :draft="taskDraft" />
  </main>
</template>
