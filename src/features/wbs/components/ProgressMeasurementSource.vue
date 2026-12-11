<script setup lang="ts">
import type { ExecutionSourceRepository } from "@/features/wbs/types/taskExecution";

/** 保存済み収集値と任意診断を表示する。配点・進捗の再計算やsourceの再取得はしない。 */
defineProps<{
  measurementId: number;
  schemaId: string;
  repositories: ExecutionSourceRepository[];
}>();
</script>

<template>
  <UCollapsible v-if="repositories.length" class="min-w-64">
    <UButton color="neutral" variant="ghost" trailing-icon="i-mdi-chevron-down">
      計測#{{ measurementId }}の収集根拠
    </UButton>
    <template #content>
      <p v-if="schemaId === 'OPTIMUS_NUXT_UI_V1'" class="my-2 whitespace-normal text-sm text-muted">
        V1収集値は文字列の計数で、コメントや属性の引用符で宣言数と差が出ます。診断は進捗計算には使いません。
      </p>
      <ul class="space-y-4 whitespace-normal">
        <li v-for="repository in repositories" :key="repository.name">
          <p class="font-medium">{{ repository.name }}</p>
          <p class="break-all text-xs text-muted">HEAD {{ repository.head }}</p>
          <p>
            V1収集値：BaseButton {{ repository.baseButtonCallSites }} / Nuxt UI属性
            {{ repository.migratedBaseButtonCallSites }} / v-タグ
            {{ repository.vuetifyTemplateTags }}
          </p>
          <template v-if="repository.templateDiagnostics">
            <p>
              テンプレート宣言：BaseButton
              {{ repository.templateDiagnostics.baseButtonCallSites }} / 静的nuxt-ui
              {{ repository.templateDiagnostics.staticNuxtUiCallSites }} / 明示bind
              {{ repository.templateDiagnostics.boundNuxtUiCallSites }} / v-タグ
              {{ repository.templateDiagnostics.vuetifyTemplateTags }}
            </p>
            <p class="text-xs text-muted">
              {{ repository.templateDiagnostics.parser }} / Vue
              {{
                repository.templateDiagnostics.compilerVersion
              }}。bindの真偽は未評価です。v-forの実行回数やPascalCaseの宣言は含めません。
            </p>
          </template>
          <p v-else class="text-sm text-muted">
            テンプレート宣言の診断は未収集です（0件ではありません）。
          </p>
        </li>
      </ul>
    </template>
  </UCollapsible>
  <span v-else class="text-muted">収集根拠未記録</span>
</template>
