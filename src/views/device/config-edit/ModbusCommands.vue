<script setup lang="ts">
import { ref } from 'vue'
import { NButton, NInput, NInputNumber, NSelect } from 'naive-ui'
import { codes, orders, types, command, type Command } from './modbus-commands'
const props = defineProps<{ rows: Command[]; readonly?: boolean; allowedCodes?: number[] }>()
const extended = ref(props.readonly || props.rows.some(row => row.EquationListStr || row.DecimalPlacesListStr))
const options = (values: string[]) => values.map(value => ({ value, label: value }))
function changeCode(row: Command, code: number) {
  row.FunctionCode = code
  if (code <= 2) row.DataType = 'coil'
  else if (row.DataType === 'coil') row.DataType = 'uint16'
}
</script>
<template>
  <section class="commands">
    <header>
      <strong>采集指令</strong>
      <NButton
        v-if="!readonly"
        text
        type="primary"
        style="margin-left: auto; margin-right: 16px"
        @click="extended = !extended"
      >
        {{ extended ? '收起公式和小数位' : '公式和小数位' }}
      </NButton>
      <NButton
        v-if="!readonly"
        type="primary"
        secondary
        size="small"
        :disabled="rows.length >= 64"
        @click="rows.push(command())"
      >
        添加一行
      </NButton>
    </header>
    <p v-if="!readonly">连续地址可在一行读取，属性标识用英文逗号分隔。地址不连续或采集周期不同，请另加一行。</p>
    <div class="scroll">
      <table>
        <thead>
          <tr>
            <th>功能码</th>
            <th>起始地址</th>
            <th>读取数量</th>
            <th>数据类型</th>
            <th>属性标识</th>
            <th>周期（秒）</th>
            <th>字节序</th>
            <th v-if="extended">转换公式（选填）</th>
            <th v-if="extended">小数位数（选填）</th>
            <th v-if="!readonly">操作</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="(row, i) in rows" :key="i">
            <template v-if="readonly">
              <td
                v-for="(value, j) in [
                  codes[row.FunctionCode - 1]?.label,
                  row.StartingAddress,
                  row.Quantity,
                  row.DataType,
                  row.DataIdentifierListStr,
                  row.Interval,
                  row.Endianess,
                  row.EquationListStr || '—',
                  row.DecimalPlacesListStr || '—'
                ]"
                :key="j"
              >
                {{ value }}
              </td>
            </template>
            <template v-else>
              <td>
                <NSelect
                  v-model:value="row.FunctionCode"
                  :options="allowedCodes ? codes.filter(c => allowedCodes?.includes(c.value)) : codes"
                  style="width: 155px"
                  @update:value="changeCode(row, $event)"
                />
              </td>
              <td>
                <NInputNumber
                  v-model:value="row.StartingAddress"
                  :min="0"
                  :max="65535"
                  :precision="0"
                  :show-button="false"
                />
              </td>
              <td>
                <NInputNumber v-model:value="row.Quantity" :min="1" :max="125" :precision="0" :show-button="false" />
              </td>
              <td>
                <NSelect
                  v-model:value="row.DataType"
                  :options="options(row.FunctionCode <= 2 ? ['coil'] : types)"
                  style="width: 112px"
                />
              </td>
              <td>
                <NInput v-model:value="row.DataIdentifierListStr" placeholder="如 temp,humidity" style="width: 185px" />
              </td>
              <td>
                <NInputNumber v-model:value="row.Interval" :min="1" :max="86400" :precision="0" :show-button="false" />
              </td>
              <td><NSelect v-model:value="row.Endianess" :options="options(orders)" style="width: 110px" /></td>
              <td v-if="extended"><NInput v-model:value="row.EquationListStr" placeholder="如 temp*0.1" /></td>
              <td v-if="extended"><NInput v-model:value="row.DecimalPlacesListStr" placeholder="如 2" /></td>
              <td>
                <NButton text type="error" :disabled="rows.length === 1" @click="rows.splice(i, 1)">删除</NButton>
              </td>
            </template>
          </tr>
        </tbody>
      </table>
    </div>
  </section>
</template>
<style scoped>
.commands {
  min-width: 0;
  max-width: 100%;
  margin-bottom: 24px;
}
header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 8px;
}
p {
  font-size: 13px;
  opacity: 0.75;
  margin-bottom: 12px;
}
.scroll {
  overflow-x: auto;
}
table {
  width: 100%;
  white-space: nowrap;
  text-align: left;
  border-collapse: collapse;
}
th,
td {
  padding: 9px 6px;
  border-bottom: 1px solid #8883;
}
th {
  background: #8881;
  font-weight: 500;
}
.n-input-number {
  width: 88px;
}
</style>
