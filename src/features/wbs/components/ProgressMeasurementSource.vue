<script setup lang="ts">
import type { ExecutionSourceRepository } from "@/features/wbs/types/taskExecution";
import type { ProgressScoreBreakdown } from "@/shared/types/progressScore";
import ProgressMeasurementScore from "@/shared/components/ProgressMeasurementScore.vue";
import ProgressImportDiagnostics from "@/shared/components/ProgressImportDiagnostics.vue";
import type { ProgressImportDiagnostics as ImportDiagnostics } from "@/shared/types/importDiagnostics";

/** 保存済み収集値と任意診断を表示する。配点・進捗の再計算やsourceの再取得はしない。 */
interface Props {
  measurementId: number;
  schemaId: string;
  repositories: ExecutionSourceRepository[];
  scoreBreakdown?: ProgressScoreBreakdown | null;
  importDiagnostics?: ImportDiagnostics[] | null;
}
withDefaults(defineProps<Props>(), { scoreBreakdown: null, importDiagnostics: null });
</script>

<template>
  <ProgressMeasurementScore
    :measurement-id="measurementId"
    :schema-id="schemaId"
    :score="scoreBreakdown"
  />
  <ProgressImportDiagnostics
    :measurement-id="measurementId"
    :schema-id="schemaId"
    :diagnostics="importDiagnostics"
  />
  <UCollapsible v-if="repositories.length" class="min-w-64">
    <UButton color="neutral" variant="ghost" trailing-icon="i-mdi-chevron-down">
      計測#{{ measurementId }}の収集根拠
    </UButton>
    <template #content>
      <p v-if="schemaId === 'OPTIMUS_NUXT_UI_V1'" class="my-2 whitespace-normal text-sm text-muted">
        V1は固定baselineに対する移行済み件数で採点した履歴です。保存時の計算値を保持しています。
      </p>
      <p
        v-else-if="schemaId === 'OPTIMUS_NUXT_UI_V2'"
        class="my-2 whitespace-normal text-sm text-muted"
      >
        V2は固定baselineから未移行の呼び出し残数を引いて採点します。移行済みの呼び出しを整理・追加しても得点は変わりません。
      </p>
      <p
        v-else-if="schemaId === 'OPTIMUS_NUXT_UI_V3'"
        class="my-2 whitespace-normal text-sm text-muted"
      >
        V3はV2と同じ配点で、直接importを含むファイル数の基準超過を受け付けます。import区分の加点は0以上に制限します。移行済みの呼び出しを整理・追加しても得点は変わりません。
      </p>
      <p
        v-if="['OPTIMUS_NUXT_UI_V1', 'OPTIMUS_NUXT_UI_V2', 'OPTIMUS_NUXT_UI_V3'].includes(schemaId)"
        class="my-2 whitespace-normal text-sm text-muted"
      >
        字句収集値は文字列の計数で、コメントや属性の引用符で宣言数と差が出ます。診断は進捗計算には使いません。
      </p>
      <ul class="space-y-4 whitespace-normal">
        <li v-for="repository in repositories" :key="repository.name">
          <p class="font-medium">{{ repository.name }}</p>
          <p class="break-all text-xs text-muted">HEAD {{ repository.head }}</p>
          <p>
            字句収集値：BaseButton {{ repository.baseButtonCallSites }} / Nuxt UI属性
            {{ repository.migratedBaseButtonCallSites }} / v-タグ
            {{ repository.vuetifyTemplateTags }}
          </p>
          <p v-if="['OPTIMUS_NUXT_UI_V2', 'OPTIMUS_NUXT_UI_V3'].includes(schemaId)">
            未移行の呼び出し残数：{{
              repository.baseButtonCallSites - repository.migratedBaseButtonCallSites
            }}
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
