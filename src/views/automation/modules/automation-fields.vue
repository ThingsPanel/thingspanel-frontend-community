<script setup lang="ts">
import { NFlex, NFormItem, NInput, NDivider } from 'naive-ui'
import { $t } from '@/locales'
const name = defineModel<string>('name')
const description = defineModel<string>('description')
defineProps<{ placeholder: string; hideConditions?: boolean }>()
</script>
<template>
  <NFlex>
    <NFormItem :label="$t('generate.labelName')" path="name" required class="w-150">
      <NInput v-model:value="name" :placeholder="placeholder" />
    </NFormItem>
    <NFormItem :label="$t('generate.description')" path="description" class="w-150">
      <NInput v-model:value="description" type="textarea" :placeholder="$t('generate.enter-description')" rows="1" />
    </NFormItem>
  </NFlex>
  <template v-if="!hideConditions">
    <NFormItem
      :label="$t('generate.if')"
      class="w-100%"
      path="trigger_condition_groups"
      required
      :show-feedback="false"
    >
      <slot name="conditions" />
    </NFormItem>
    <NDivider dashed class="divider-class" />
  </template>
  <NFormItem :label="$t('generate.then')" class="w-100%" path="actions" required :show-feedback="false">
    <slot />
  </NFormItem>
</template>
