<script setup lang="ts" generic="T">
import { NButton, NCard, NFlex, NTag } from 'naive-ui'
import { $t } from '@/locales'
defineProps<{ groups: T[][]; recovery?: boolean }>()
defineEmits<{
  addGroup: []
  removeGroup: [group: number]
  add: [group: number]
  remove: [group: number, index: number]
}>()
</script>
<template>
  <NFlex vertical class="w-100%">
    <div>
      {{ recovery ? '(满足以下任意一组条件即可恢复)' : $t('generate.condition-trigger') }}
      <NFlex v-for="(group, g) in groups" :key="g" class="w-100%">
        <NCard class="mb-2 w-[calc(100%-78px)]" :content-style="{ padding: '10px 10px 4px' }">
          <NFlex v-for="(item, i) in group" :key="i" class="condition relative mb-2 w-100%">
            <NFlex class="flex-1 min-w-0" align="start">
              <NTag v-if="i" type="success" class="absolute top-5px" size="small">{{ $t('generate.and') }}</NTag>
              <slot :item="item" :group="g" :index="i" />
            </NFlex>
            <NFlex class="w-100px" justify="end">
              <NButton v-if="!i" type="primary" @click="$emit('add', g)">{{ $t('generate.add-condition') }}</NButton>
              <NButton v-else type="error" @click="$emit('remove', g, i)">
                {{ $t('generate.delete-condition') }}
              </NButton>
            </NFlex>
          </NFlex>
        </NCard>
        <NButton v-if="g" type="error" @click="$emit('removeGroup', g)">{{ $t('generate.delete-group') }}</NButton>
      </NFlex>
    </div>
    <NButton type="primary" class="w-30" @click="$emit('addGroup')">{{ $t('generate.add-group') }}</NButton>
  </NFlex>
</template>
