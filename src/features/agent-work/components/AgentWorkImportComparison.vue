<script setup lang="ts">
import { computed, ref, watch } from "vue";
import type { AgentWorkProgressReference } from "@/features/agent-work/types/agentWorkReport";
import {
  buildImportComparisonGroups,
  compareImportMeasurements,
} from "@/features/agent-work/utils/importComparison";
import { formatJstDateTime } from "@/features/time-tracking/utils/timeTracking";
import StatusAlert from "@/shared/components/StatusAlert.vue";

/** 同じ取得応答の区間内/最新だけを比較する。選択変更で通信・採点・Task保存は行わない。 */
interface Props {
  measurements: readonly AgentWorkProgressReference[];
  latestMeasurements?: readonly AgentWorkProgressReference[] | null;
}
const props = defineProps<Props>();
const groupKey = ref<string>();
const beforeId = ref<number>();
const afterId = ref<number>();
const groups = computed(() =>
  buildImportComparisonGroups(props.measurements, props.latestMeasurements)
);
const group = computed(() => groups.value.find((candidate) => candidate.key === groupKey.value));
const groupItems = computed(() => groups.value.map(({ key, label }) => ({ value: key, label })));
const measurementItems = computed(
  () =>
    group.value?.measurements.map((measurement) => ({
      value: measurement.measurementId,
      label: `計測 #${measurement.measurementId}・${formatJstDateTime(measurement.recordedAt)}`,
    })) ?? []
);
const comparison = computed(() =>
  compareImportMeasurements(
    group.value?.measurements.find((measurement) => measurement.measurementId === beforeId.value),
    group.value?.measurements.find((measurement) => measurement.measurementId === afterId.value)
  )
);

/** 応答/対象変更では先行選択を再利用せず、表示範囲の最古と最新を初期候補にする。 */
const resetMeasurements = () => {
  beforeId.value = group.value?.measurements[0]?.measurementId;
  afterId.value =
    group.value && group.value.measurements.length > 1
      ? group.value.measurements.at(-1)?.measurementId
      : undefined;
};
watch(groupKey, resetMeasurements, { flush: "sync" });
watch(
  [() => props.measurements, () => props.latestMeasurements],
  () => {
    groupKey.value = groups.value[0]?.key;
    resetMeasurements();
  },
  { immediate: true, deep: true }
);
</script>

<template>
  <section aria-label="採点外のimport宣言比較" class="min-w-0 space-y-3">
    <h3 class="text-lg font-semibold">採点外のimport宣言比較</h3>
    <p class="text-sm text-muted">
      表示中の区間内・最新計測から二つを選びます。全履歴の直前計測とは限りません。
      静的宣言先の増減であり、正式進捗・実行時の使用量・工数・改善件数へ換算しません。
    </p>
    <div v-if="groups.length" class="grid min-w-0 gap-3 sm:grid-cols-2">
      <UFormField label="比較するTask・方式" class="min-w-0 sm:col-span-2">
        <USelect v-model="groupKey" :items="groupItems" class="w-full" />
      </UFormField>
      <UFormField label="比較前の計測" class="min-w-0">
        <USelect v-model="beforeId" :items="measurementItems" class="w-full" />
      </UFormField>
      <UFormField label="比較後の計測" class="min-w-0">
        <USelect
          v-model="afterId"
          :items="measurementItems"
          placeholder="計測を選択"
          class="w-full"
        />
      </UFormField>
    </div>
    <StatusAlert v-if="comparison.reason" type="info">{{ comparison.reason }}</StatusAlert>
    <template v-else>
      <p class="font-medium">表示中の計測 #{{ beforeId }} → #{{ afterId }}</p>
      <div class="grid min-w-0 gap-3 md:grid-cols-2">
        <UCard v-for="repository in comparison.repositories" :key="repository.name" class="min-w-0">
          <section :aria-label="`${repository.label}の宣言差分`" class="min-w-0 space-y-3">
            <h4 class="font-semibold">{{ repository.label }}</h4>
            <p class="text-xs text-muted wrap-anywhere">
              HEAD {{ repository.beforeHead }} → {{ repository.afterHead }}
            </p>
            <UCollapsible v-for="mode in repository.modes" :key="mode.field">
              <UButton
                type="button"
                color="neutral"
                variant="ghost"
                trailing-icon="i-mdi-chevron-down"
              >
                {{ mode.label }} {{ mode.beforeCount }}件 → {{ mode.afterCount }}件
              </UButton>
              <template #content>
                <div
                  class="max-h-64 space-y-2 overflow-auto p-2 text-sm wrap-anywhere"
                  tabindex="0"
                  :aria-label="`${repository.label}の${mode.label}の差分`"
                  role="region"
                >
                  <p v-if="!mode.added.length && !mode.removed.length">
                    宣言先の変更はありません。
                  </p>
                  <template
                    v-for="change in [
                      { label: '削除', targets: mode.removed },
                      { label: '追加', targets: mode.added },
                    ]"
                    :key="change.label"
                  >
                    <p>{{ change.label }} {{ change.targets.length }}件</p>
                    <ul
                      v-if="change.targets.length"
                      :aria-label="`${mode.label}の${change.label}`"
                      class="list-disc pl-5"
                    >
                      <li v-for="target in change.targets" :key="target">{{ target }}</li>
                    </ul>
                  </template>
                </div>
              </template>
            </UCollapsible>
          </section>
        </UCard>
      </div>
    </template>
  </section>
</template>
