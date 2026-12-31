<script setup lang="tsx">
import { NButton, NEmpty, NSpace } from 'naive-ui'
import { dataClearSettingEnabledTypeOptions } from '@/constants/business'
import { $t } from '@/locales'
import { useRetentionSettings } from '~/packages/platform-management-ui/src/retention'
import { tableThemeOverrides } from '@/utils/table-theme'
const { loading, visible, tableData, columns, formRef, editData, handleSubmit } = useRetentionSettings()
</script>

<template>
  <div class="h-full flex-col">
    <NDataTable
      size="medium"
      :theme-overrides="tableThemeOverrides"
      :bordered="true"
      :bottom-bordered="true"
      :single-column="false"
      :single-line="true"
      :striped="false"
      :scroll-x="980"
      :row-key="row => row.id"
      flex-height
      min-height="150px"
      :columns="columns"
      :data="tableData"
      :loading="loading"
      class="standard-table flex-1-hidden"
    >
      <template #empty>
        <NEmpty size="small" :description="$t('common.nodata')" />
      </template>
    </NDataTable>

    <NModal v-model:show="visible" preset="card" :title="$t('common.edit')" class="w-700px">
      <NForm ref="formRef" label-placement="left" :label-width="120" :model="editData">
        <NGrid :cols="24" :x-gap="18">
          <NFormItemGridItem :span="24" :label="$t('page.manage.setting.dataClearSetting.form.retentionDays')">
            <NInputNumber v-model:value="editData.retention_days" class="flex-1" />
          </NFormItemGridItem>
          <NFormItemGridItem :span="24" :label="$t('page.manage.setting.dataClearSetting.form.enabled')" path="enabled">
            <NRadioGroup v-model:value="editData.enabled">
              <NRadio v-for="item in dataClearSettingEnabledTypeOptions" :key="item.value" :value="item.value">
                {{ item.label }}
              </NRadio>
            </NRadioGroup>
          </NFormItemGridItem>
          <NFormItemGridItem :span="24" :label="$t('common.remark')">
            <NInput v-model:value="editData.remark" type="textarea" placeholder="" />
          </NFormItemGridItem>
        </NGrid>
        <NSpace class="w-full pt-16px" :size="24" justify="center">
          <NButton class="w-72px" type="primary" @click="handleSubmit">{{ $t('common.edit') }}</NButton>
        </NSpace>
      </NForm>
    </NModal>
  </div>
</template>

<style scoped lang="scss">
.standard-table {
  min-width: 100%;
  overflow: hidden;
  border: 1px solid var(--tp-edge);
  border-radius: var(--tp-panel-radius);
  background: var(--tp-surface);
  box-shadow: var(--tp-shadow);

  :deep(.n-data-table-th),
  :deep(.n-data-table-td) {
    padding-left: 12px;
    padding-right: 12px;
  }

  :deep(.n-data-table-th) {
    height: 44px;
    font-size: 14px;
    font-weight: 500;
    line-height: 1.5;
    border-bottom: 1px solid var(--tp-divider) !important;
  }

  :deep(.n-data-table-td) {
    font-size: 14px;
    font-weight: 400;
    line-height: 1.5;
    border-bottom: 1px solid var(--tp-divider) !important;
    transition:
      background-color 180ms ease,
      box-shadow 180ms ease;
  }

  :deep(.n-data-table-tr:not(.n-data-table-tr--summary):hover > .n-data-table-td) {
    background: var(--tp-tint) !important;
    box-shadow:
      inset 0 1px 0 var(--tp-edge),
      inset 0 -1px 0 var(--tp-edge) !important;
  }

  :deep(.n-data-table-td--last-col),
  :deep(.n-data-table-th--last-col) {
    padding-right: 20px;
  }
}
</style>
