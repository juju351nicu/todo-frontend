<script setup lang="ts">
import { useProductManager } from "@/features/product/composables/useProductManager";
import { PRODUCT_KEY_MAX, PRODUCT_NAME_MAX } from "@/features/product/utils/product";
import StatusAlert from "@/shared/components/StatusAlert.vue";

/** Projectごとの製品設定。個別の製品名・codeは画面へ固定しない。 */
const props = defineProps<{ projectId: number; canOpen: boolean }>();
const emit = defineEmits<{ changed: [] }>();
const manager = useProductManager(
  () => props.projectId,
  () => emit("changed")
);
</script>
<template>
  <UButton v-if="canOpen" color="neutral" variant="outline" @click="manager.open"
    >製品マスターを管理</UButton
  >
  <StatusAlert v-if="manager.error.value && !manager.isOpen.value" type="error">{{
    manager.error.value
  }}</StatusAlert>
  <UModal
    :open="manager.isOpen.value"
    :dismissible="!manager.isBusy.value"
    :close="manager.isBusy.value ? false : undefined"
    title="製品マスターの管理"
    description="このProjectで使う製品を登録し、表示名と有効状態を変更します。"
    @update:open="
      (value) => {
        if (!value) manager.close();
      }
    "
  >
    <template #body>
      <div class="space-y-4">
        <StatusAlert v-if="manager.error.value" type="error">{{ manager.error.value }}</StatusAlert>
        <StatusAlert v-if="manager.notice.value" type="info">{{
          manager.notice.value
        }}</StatusAlert>
        <div class="flex flex-wrap gap-3">
          <UButton
            color="neutral"
            variant="outline"
            :disabled="manager.isBusy.value"
            @click="manager.load"
            >最新一覧を確認</UButton
          >
          <UButton
            v-if="manager.canManage.value"
            color="neutral"
            variant="outline"
            :disabled="manager.isBusy.value"
            @click="manager.edit(null)"
            >新しい製品を登録</UButton
          >
        </div>
        <p v-if="manager.isLoading.value" role="status">製品を読み込んでいます。</p>
        <ul v-if="manager.catalog.value" class="space-y-2" aria-label="製品マスター一覧">
          <li
            v-for="product in manager.catalog.value.products"
            :key="product.productKey"
            class="flex flex-wrap items-center justify-between gap-2"
          >
            <span class="break-words"
              >{{ product.displayName }} / {{ product.productKey }} /
              {{ product.active ? "有効" : "無効" }}</span
            >
            <UButton
              v-if="manager.canManage.value"
              color="neutral"
              variant="outline"
              :disabled="manager.isBusy.value"
              :aria-label="`製品 ${product.productKey} を編集`"
              @click="manager.edit(product)"
              >編集</UButton
            >
          </li>
        </ul>
        <form
          v-if="manager.canManage.value"
          class="space-y-4"
          aria-label="製品マスターの入力"
          @submit.prevent="manager.save"
        >
          <h3 class="font-semibold">
            {{ manager.selected.value ? "製品を編集" : "新しい製品を登録" }}
          </h3>
          <UFormField
            label="製品コード"
            required
            description="英大文字で始まる英大文字・数字・_・-。登録後は変更できません。"
          >
            <UInput
              v-model="manager.productKey.value"
              :maxlength="PRODUCT_KEY_MAX"
              :disabled="
                manager.isBusy.value ||
                manager.needsRefresh.value ||
                manager.selected.value !== null
              "
              class="w-full"
            />
          </UFormField>
          <UFormField label="製品の表示名" required
            ><UInput
              v-model="manager.displayName.value"
              :maxlength="PRODUCT_NAME_MAX"
              :disabled="manager.isBusy.value || manager.needsRefresh.value"
              class="w-full"
          /></UFormField>
          <UCheckbox
            v-model="manager.active.value"
            label="新しい課題の分類先として有効にする"
            :disabled="manager.isBusy.value || manager.needsRefresh.value"
          />
          <p class="text-sm text-muted">無効にしても、過去の課題の分類と表示は保持します。</p>
          <StatusAlert v-if="manager.previousDraft.value" type="warning">
            <p>
              保存前の入力: {{ manager.previousDraft.value.displayName }} /
              {{ manager.previousDraft.value.active ? "有効" : "無効" }}
            </p>
            <UButton
              color="neutral"
              variant="outline"
              :disabled="
                manager.isBusy.value ||
                manager.needsRefresh.value ||
                manager.previousDraft.value.productKey !== manager.productKey.value
              "
              @click="manager.restore"
              >保存前の入力を戻す</UButton
            >
          </StatusAlert>
          <UButton
            type="submit"
            :loading="manager.isSaving.value"
            :disabled="!manager.canSave.value"
            >製品を保存</UButton
          >
        </form>
      </div>
    </template>
    <template #footer
      ><UButton
        color="neutral"
        variant="outline"
        :disabled="manager.isBusy.value"
        @click="manager.close"
        >製品管理を閉じる</UButton
      ></template
    >
  </UModal>
</template>
