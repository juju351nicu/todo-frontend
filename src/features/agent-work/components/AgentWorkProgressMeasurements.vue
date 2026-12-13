<script setup lang="ts">
import { ROUTE_NAMES } from "@/app/router/routeNames";
import type { AgentWorkProgressReference } from "@/features/agent-work/types/agentWorkReport";
import { formatJstDateTime } from "@/features/time-tracking/utils/timeTracking";
import ProgressMeasurementScore from "@/shared/components/ProgressMeasurementScore.vue";
import ProgressImportDiagnostics from "@/shared/components/ProgressImportDiagnostics.vue";

/** 保存済み正式計測の参照表。区間内と対象Taskの最新を分け、更新通信を行わない。 */
interface Props {
  /** 同じ取得応答に保存されている正式値と根拠。 */
  measurements: readonly AgentWorkProgressReference[];
  /** 表の対象が区間内か最新かを示す読み上げ名。 */
  label: string;
}
defineProps<Props>();
</script>

<template>
  <div class="overflow-x-auto">
    <table class="app-table w-full" :aria-label="label">
      <thead>
        <tr>
          <th>Task・計測</th>
          <th>正式進捗</th>
          <th>受理時刻</th>
          <th>採点内訳</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="measurement in measurements" :key="measurement.measurementId">
          <td>
            <RouterLink
              :to="{
                name: ROUTE_NAMES.taskBoard,
                params: { projectId: measurement.projectId },
                query: { taskId: measurement.taskId },
              }"
              class="text-primary underline"
              >Task #{{ measurement.taskId }}</RouterLink
            >
            <p class="mt-1 text-sm text-muted">
              計測 #{{ measurement.measurementId }}・{{ measurement.schemaId }}
            </p>
          </td>
          <td class="whitespace-nowrap">
            {{ measurement.previousProgressPercent.toFixed(2) }}% →
            {{ measurement.progressPercent.toFixed(2) }}%
          </td>
          <td class="whitespace-nowrap">{{ formatJstDateTime(measurement.recordedAt) }}</td>
          <td>
            <ProgressMeasurementScore
              :measurement-id="measurement.measurementId"
              :schema-id="measurement.schemaId"
              :score="measurement.scoreBreakdown"
            />
            <ProgressImportDiagnostics
              :measurement-id="measurement.measurementId"
              :schema-id="measurement.schemaId"
              :diagnostics="measurement.importDiagnostics"
            />
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</template>
