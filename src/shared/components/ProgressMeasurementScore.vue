<script setup lang="ts">
import type { ProgressScoreBreakdown } from "@/shared/types/progressScore";
import { formatProgressPoints, progressCriterionLabel } from "@/shared/utils/progressScore";

/** 保存時の採点だけを展開表示し、更新通信や正式値の再計算は行わない。 */
withDefaults(
  defineProps<{
    measurementId: number;
    schemaId: string;
    score?: ProgressScoreBreakdown | null;
  }>(),
  { score: null }
);
</script>

<template>
  <details
    v-if="
      score && ['OPTIMUS_NUXT_UI_V1', 'OPTIMUS_NUXT_UI_V2', 'OPTIMUS_NUXT_UI_V3'].includes(schemaId)
    "
    class="min-w-64 max-w-md whitespace-normal"
  >
    <summary class="cursor-pointer font-medium">計測#{{ measurementId }}の採点内訳</summary>
    <p class="my-3 text-sm">
      獲得 {{ formatProgressPoints(score.earnedPoints) }} /
      {{ formatProgressPoints(score.availablePoints) }}点・未獲得
      {{ formatProgressPoints(score.remainingPoints) }}点
    </p>
    <dl class="space-y-3">
      <div v-for="part in score.parts" :key="part.criterionCode" class="min-w-0">
        <dt class="break-words text-sm">{{ progressCriterionLabel(part.criterionCode) }}</dt>
        <dd>
          <p class="my-1 text-sm">
            {{ formatProgressPoints(part.earnedPoints) }} /
            {{ formatProgressPoints(part.availablePoints) }}点・未獲得
            {{ formatProgressPoints(part.remainingPoints) }}点
          </p>
          <UProgress
            :model-value="part.earnedPoints"
            :max="part.availablePoints"
            color="neutral"
            size="sm"
            :get-value-label="() => `${progressCriterionLabel(part.criterionCode)}の獲得点`"
          />
        </dd>
      </div>
    </dl>
    <p class="mt-3 text-sm text-muted">
      保存時点の配点と区分点です。0点から作業の未着手は判断できません。正式進捗率とは丸めが異なります。
    </p>
    <p class="mt-2 text-sm text-muted">
      Optimus Main・EDIを合わせたNuxt UI移行の指標です。不具合修正やWork
      Managementの改善件数は、この率へ加算しません。
    </p>
  </details>
  <span v-else class="text-sm text-muted"
    >採点内訳は未記録または未対応です（0点ではありません）。</span
  >
</template>
