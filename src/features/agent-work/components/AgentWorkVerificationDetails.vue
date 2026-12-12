<script setup lang="ts">
import { computed } from "vue";
import type { AgentWorkVerificationContext } from "@/features/agent-work/types/agentWork";
import {
  buildAgentWorkVerificationContextDetails,
  buildAgentWorkVerificationScopeLabels,
} from "@/features/agent-work/utils/verificationContext";

/** 未記録は範囲を推測せず明示する。本文はHTMLとして実行しない。 */
const props = defineProps<{ context?: AgentWorkVerificationContext | null }>();
const scopeLabels = computed(() => buildAgentWorkVerificationScopeLabels(props.context));
const details = computed(() => buildAgentWorkVerificationContextDetails(props.context));
</script>

<template>
  <section class="mt-3 space-y-2" aria-label="検証条件">
    <template v-if="context">
      <div class="flex flex-wrap items-center gap-2">
        <span class="text-sm font-medium">検証範囲</span>
        <UBadge v-for="(label, index) in scopeLabels" :key="index" color="neutral" variant="soft">
          {{ label }}
        </UBadge>
        <span v-if="!scopeLabels.length" class="text-sm text-muted">検証範囲は未記録です。</span>
      </div>
      <dl class="space-y-2 text-sm">
        <div v-for="detail in details" :key="detail.label" class="min-w-0">
          <dt class="font-medium">{{ detail.label }}</dt>
          <dd class="whitespace-pre-wrap wrap-anywhere">{{ detail.text }}</dd>
        </div>
      </dl>
    </template>
    <p v-else class="text-sm text-muted">検証条件は未記録です。</p>
  </section>
</template>
