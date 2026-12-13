<script setup lang="ts">
import { ROUTE_NAMES } from "@/app/router/routeNames";
import { getAgentWorkChangeTypeLabel } from "@/features/agent-work/utils/agentWork";
import AgentWorkVerificationDetails from "@/features/agent-work/components/AgentWorkVerificationDetails.vue";
import EvidenceText from "@/shared/components/EvidenceText.vue";
import type {
  AgentWorkProductSelection,
  AgentWorkSession,
} from "@/features/agent-work/types/agentWork";
import { useAgentWorkReport } from "@/features/agent-work/composables/useAgentWorkReport";
import { buildAgentWorkActivityRows } from "@/features/agent-work/utils/agentWorkReport";
import {
  formatElapsedSeconds,
  formatJstDateTime,
} from "@/features/time-tracking/utils/timeTracking";
import StatusAlert from "@/shared/components/StatusAlert.vue";
import AgentWorkProgressMeasurements from "@/features/agent-work/components/AgentWorkProgressMeasurements.vue";
import AgentWorkImportComparison from "@/features/agent-work/components/AgentWorkImportComparison.vue";

const emit = defineEmits<{
  openRecords: [session: AgentWorkSession];
  filterProduct: [product: AgentWorkProductSelection];
}>();

const { canRead, dateFrom, dateTo, report, isLoading, errorMessages, load } = useAgentWorkReport();
</script>

<template>
  <section v-if="canRead" class="mb-6 space-y-4" aria-labelledby="work-report-heading">
    <div>
      <h2 id="work-report-heading" class="text-xl font-semibold">製品別の変更・作業配分</h2>
      <p class="mt-2 text-sm text-muted">
        開始日で区間を選び、各区間全体の経過を表示します。記録件数は改善件数や進捗率を表しません。
      </p>
    </div>
    <form class="flex flex-wrap items-end gap-3" @submit.prevent="load">
      <UFormField label="作業開始日（から）"><UInput v-model="dateFrom" type="date" /></UFormField>
      <UFormField label="作業開始日（まで）"><UInput v-model="dateTo" type="date" /></UFormField>
      <UButton
        type="submit"
        color="neutral"
        variant="outline"
        :loading="isLoading"
        :disabled="isLoading"
        >レポートを更新</UButton
      >
    </form>
    <StatusAlert v-if="errorMessages.length" type="error"
      ><p v-for="message in errorMessages" :key="message">{{ message }}</p></StatusAlert
    >
    <p v-if="isLoading" role="status">作業レポートを読み込んでいます。</p>
    <template v-if="report">
      <p class="text-sm text-muted">
        表示中 {{ report.dateFrom }}〜{{ report.dateTo }}・作業記録
        {{ report.recordCount }}件（製品未分類 {{ report.unclassifiedRecordCount }}件）
      </p>
      <StatusAlert v-if="report.changesTruncated || report.progressTruncated" type="warning"
        >変更内容・正式計測はそれぞれ先頭200件まで表示しています。変更の続きは区間の作業記録から、正式計測の続きは対象Taskの計測履歴から確認してください。</StatusAlert
      >
      <StatusAlert v-if="!report.products.length" type="info"
        >この開始日範囲のAI作業はありません。</StatusAlert
      >
      <UCard v-for="product in report.products" :key="product.productKey ?? '__unclassified'">
        <template #header
          ><h3 class="text-lg font-semibold">{{ product.productName }}</h3></template
        >
        <UButton
          type="button"
          color="neutral"
          variant="outline"
          class="mb-3"
          :aria-label="`${product.productName}の区間一覧へ絞り込む`"
          @click="
            emit('filterProduct', {
              productKey: product.productKey,
              productName: product.productName,
            })
          "
          >この製品の区間一覧を見る</UButton
        >
        <p class="mb-4 text-sm text-muted">
          作業記録 {{ product.recordCount }}件・{{ product.sessions.length }}区間
        </p>
        <template v-if="product.productKey">
          <h4 class="mb-3 font-semibold">分類別の経過時間</h4>
          <div class="grid gap-3 sm:grid-cols-2">
            <div v-for="activity in buildAgentWorkActivityRows(product)" :key="activity.code">
              <div class="mb-1 flex justify-between gap-3 text-sm">
                <span>{{ activity.label }}</span
                ><span
                  >{{ formatElapsedSeconds(Math.floor(activity.millis / 1000)) }}・{{
                    activity.percent
                  }}%</span
                >
              </div>
              <UProgress
                :model-value="activity.percent"
                :max="100"
                color="info"
                :get-value-label="() => `${product.productName}の${activity.label}の割合`"
              />
            </div>
          </div>
          <p class="mt-3 text-sm text-muted">
            申告した目的で区分したAI区間の延べ経過です。並行処理・処理待ちを含み、人の実績工数やproviderの稼働時間には加算しません。
          </p>
        </template>
        <StatusAlert v-else type="info"
          >製品・作業分類は未記録です。過去の分類は推測せず、未分類の経過
          {{ formatElapsedSeconds(Math.floor(product.unclassifiedMillis / 1000)) }}
          として表示します。</StatusAlert
        >
        <details class="mt-4">
          <summary class="cursor-pointer font-semibold">区間ごとの作業方針</summary>
          <div class="mt-3 space-y-3">
            <div v-for="session in product.sessions" :key="session.sessionId" class="min-w-0">
              <p class="font-medium wrap-anywhere">
                {{ session.threadLabel }}・<RouterLink
                  :to="{
                    name: ROUTE_NAMES.taskBoard,
                    params: { projectId: session.projectId },
                    query: { taskId: session.taskId },
                  }"
                  class="text-primary underline"
                  >Task #{{ session.taskId }}</RouterLink
                >
              </p>
              <p class="mt-1 whitespace-pre-wrap wrap-anywhere">
                {{ session.workProfile?.workGuidance ?? "作業方針は未記録です。" }}
              </p>
              <dl v-if="session.workProfile" class="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
                <div
                  v-for="activity in buildAgentWorkActivityRows(session.workProfile)"
                  :key="activity.code"
                  class="min-w-0"
                >
                  <dt class="text-muted">{{ activity.label }}</dt>
                  <dd>
                    {{ formatElapsedSeconds(Math.floor(activity.millis / 1000)) }}・{{
                      activity.percent
                    }}%
                  </dd>
                </div>
              </dl>
              <UButton
                class="mt-2"
                color="neutral"
                variant="outline"
                :aria-label="`${session.threadLabel}の全記録を見る`"
                @click="emit('openRecords', session)"
                >作業記録を見る</UButton
              >
              <p class="mt-1 text-sm text-muted">
                {{ formatJstDateTime(session.startedAt) }}〜{{
                  session.endedAt ? formatJstDateTime(session.endedAt) : "実行中"
                }}
              </p>
            </div>
          </div>
        </details>
        <h4 class="mt-5 mb-3 font-semibold">実装・修正の内容</h4>
        <div v-if="product.changes.length" class="space-y-4">
          <article
            v-for="change in product.changes"
            :key="change.record.recordId"
            class="min-w-0 rounded border border-default p-3"
          >
            <div class="mb-2 flex flex-wrap items-center gap-2">
              <UBadge color="neutral">{{
                change.record.changeType
                  ? getAgentWorkChangeTypeLabel(change.record.changeType)
                  : "変更"
              }}</UBadge
              ><span class="text-sm text-muted">記録 #{{ change.record.recordId }}</span>
            </div>
            <p class="font-medium whitespace-pre-wrap wrap-anywhere">
              {{ change.record.changeSummary }}
            </p>
            <p class="mt-2 text-sm">
              <RouterLink
                :to="{
                  name: ROUTE_NAMES.taskBoard,
                  params: { projectId: change.projectId },
                  query: { taskId: change.taskId },
                }"
                class="text-primary underline"
                >Task #{{ change.taskId }}</RouterLink
              >・{{ formatJstDateTime(change.record.recordedAt) }}
            </p>
            <h5 class="mt-3 font-semibold">検証・未実施事項</h5>
            <p class="whitespace-pre-wrap wrap-anywhere">{{ change.record.verification }}</p>
            <AgentWorkVerificationDetails :context="change.record.verificationContext" />
            <h5 class="mt-3 font-semibold">根拠</h5>
            <EvidenceText :text="change.record.artifacts" />
            <p class="mt-3 text-sm text-muted wrap-anywhere">
              Git HEAD: {{ change.record.gitHead }}
            </p>
          </article>
        </div>
        <p v-else-if="product.changeRecordCount > 0" class="text-sm text-muted">
          この製品の変更記録は表示上限のため省略されています。区間の作業記録から確認してください。
        </p>
        <p v-else class="text-sm text-muted">
          変更内容と検証根拠を明示した記録はありません。一般メモ・途中確認は作業記録から確認できます。
        </p>
      </UCard>
      <section
        v-if="report.progressMeasurements.length"
        aria-label="対象Task・区間内の正式計測"
        class="space-y-3"
      >
        <h3 class="text-lg font-semibold">対象Task・区間内の正式計測</h3>
        <p class="text-sm text-muted">
          保存済み計測の適用前後です。作業記録数から進捗率を作らず、異なるTask・schemaの率を合算しません。
        </p>
        <AgentWorkProgressMeasurements
          :measurements="report.progressMeasurements"
          label="対象Task・区間内の正式計測"
        />
      </section>
      <p v-else-if="report.products.length" class="text-sm text-muted">
        対象Task・区間内の正式計測はありません。変更記録だけでは正式進捗率を更新しません。
      </p>
      <section aria-label="対象Taskの最新正式計測" class="space-y-3">
        <h3 class="text-lg font-semibold">対象Taskの最新正式計測</h3>
        <p class="text-sm text-muted">
          このレポートの対象Taskごとに、{{
            formatJstDateTime(report.serverTime)
          }}時点の最新の正式計測を表示します。
          選択した区間の外で受理された計測も含みます。製品の変更件数・区間内の進捗差へ加算せず、Taskやschemaの率を合算しません。
        </p>
        <AgentWorkProgressMeasurements
          v-if="report.latestTaskMeasurements?.length"
          :measurements="report.latestTaskMeasurements"
          label="対象Taskの最新正式計測"
        />
        <p v-else-if="report.latestTaskMeasurements == null" class="text-sm text-muted">
          この接続先の最新正式計測は未取得、または未対応です。0件とは区別します。
        </p>
        <p v-else class="text-sm text-muted">対象Taskの最新正式計測はありません。</p>
      </section>
      <AgentWorkImportComparison
        :measurements="report.progressMeasurements"
        :latest-measurements="report.latestTaskMeasurements"
      />
    </template>
  </section>
</template>
