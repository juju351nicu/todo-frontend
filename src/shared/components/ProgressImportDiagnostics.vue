<script setup lang="ts">
import type { ProgressImportDiagnostics } from "@/shared/types/importDiagnostics";

/** 保存された静的宣言だけを展開表示し、source取得・採点・更新通信を行わない。 */
withDefaults(
  defineProps<{
    measurementId: number;
    schemaId: string;
    diagnostics?: ProgressImportDiagnostics[] | null;
  }>(),
  { diagnostics: null }
);
const modes = [
  { field: "valueModules", label: "値形式の宣言先" },
  { field: "typeModules", label: "明示type指定の宣言先" },
  { field: "styleModules", label: "scriptのスタイル宣言先" },
] as const;
</script>

<template>
  <UCollapsible
    v-if="['OPTIMUS_NUXT_UI_V1', 'OPTIMUS_NUXT_UI_V2', 'OPTIMUS_NUXT_UI_V3'].includes(schemaId)"
    class="min-w-64 max-w-lg whitespace-normal"
  >
    <UButton type="button" color="neutral" variant="ghost" trailing-icon="i-mdi-chevron-down">
      計測#{{ measurementId }}のimport宣言診断
    </UButton>
    <template #content>
      <div
        :aria-label="`計測#${measurementId}のimport宣言一覧`"
        role="region"
        tabindex="0"
        class="max-h-96 overflow-auto rounded-md border border-default p-3 wrap-anywhere"
      >
        <p class="mb-2 text-sm">
          静的import/export宣言の補助診断です。採点や実行時の使用状況には変換しません。
        </p>
        <p class="mb-3 text-sm text-muted">
          固定HEADのsrcを対象にします。型使用の推論・動的参照・Sass全体・bundleの使用判定は含みません。
        </p>
        <p v-if="!diagnostics" class="text-sm text-muted">
          この計測の診断は未記録、またはこの接続先では未対応です。0件とは区別します。
        </p>
        <section
          v-for="diagnostic in diagnostics ?? []"
          :key="diagnostic.name"
          :aria-label="`${diagnostic.name}のimport宣言診断`"
          class="mt-4 space-y-2"
        >
          <h3 class="font-medium">{{ diagnostic.name }}</h3>
          <p class="text-xs text-muted">HEAD {{ diagnostic.head }}</p>
          <div v-for="mode in modes" :key="mode.field">
            <p class="text-sm font-medium">
              {{ mode.label }} {{ diagnostic[mode.field].length }}件
            </p>
            <ul
              v-if="diagnostic[mode.field].length"
              :aria-label="`${diagnostic.name}の${mode.label}`"
              class="list-disc pl-5 text-xs"
            >
              <li v-for="target in diagnostic[mode.field]" :key="target">{{ target }}</li>
            </ul>
            <p v-else class="text-xs text-muted">該当する宣言先はありません。</p>
          </div>
          <p class="text-xs text-muted">
            {{ diagnostic.parser }} / Vue {{ diagnostic.compilerVersion }}
          </p>
        </section>
      </div>
    </template>
  </UCollapsible>
</template>
