<script setup lang="ts">
import { computed } from "vue";
import { splitEvidenceLinks } from "@/shared/utils/evidenceLinks";

const props = defineProps<{ text: string }>();
const parts = computed(() => splitEvidenceLinks(props.text));
</script>

<template>
  <p class="evidence-text whitespace-pre-wrap wrap-anywhere">
    <template v-for="(part, index) in parts" :key="index"
      ><ULink
        v-if="part.href"
        :to="part.href"
        external
        target="_blank"
        rel="noopener noreferrer"
        :prefetch="false"
        class="underline underline-offset-2"
        >{{ part.text }}</ULink
      ><template v-else>{{ part.text }}</template></template
    >
  </p>
</template>
