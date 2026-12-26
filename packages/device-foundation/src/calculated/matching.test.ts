import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { availableOperations, candidates, formulaLibrary, match, type Field, type Mapping } from './matching'

function point(name: string, unit: string, description = ''): Field {
  return { identifier: randomUUID(), name, unit, description, kind: 'TELEMETRY', valueType: 'FLOAT' }
}

test('按可计算性筛选通用公式，不从相同单位推断方向或行业', () => {
  const weights = [point('净重', 'kg'), point('皮重', 'kg')]
  assert(availableOperations(weights).includes('difference'))
  assert.deepEqual(match('difference', weights).inputs, [null, null])
  assert(!availableOperations([weights[0], point('时间', 's')]).includes('difference'))
  assert(!availableOperations([weights[0], { ...weights[1], valueType: 'STRING' }]).includes('ratio'))
  const indoor = [point('环境温度', '℃'), point('箱温', '℃')]
  assert(!availableOperations(indoor).includes('temperature_delta'))
  assert(!formulaLibrary([point('交流电压', 'V'), point('交流电流', 'A')]).includes('dc_power'))
  const opaque = [point('甲', 'V'), point('乙', 'A')]
  assert(!availableOperations(opaque).includes('dc_power'))
  assert(formulaLibrary(opaque).includes('dc_power'))
  assert(availableOperations(opaque, [{ operation: 'dc_power', inputs: opaque }]).includes('dc_power'))
})

test('语义与单位都必须一致，位置、通道、同单位竞争项不能被过滤成唯一', () => {
  const voltage = point('直流电压', 'V')
  const current = point('直流电流', 'A')
  for (const fields of [
    [point('东侧直流电压', 'V'), point('西侧直流电流', 'A')],
    [voltage, point('直流电压2', 'V'), current],
    [voltage, current, point('未知', 'V')],
    [point('直流电压', 'A'), point('直流电流', 'V')]
  ]) {
    for (const order of [fields, fields.slice().reverse()])
      assert.deepEqual(match('dc_power', order).inputs, [null, null])
  }
  assert.deepEqual(match('dc_power', [current, point('交流电压', 'V'), voltage]).inputs, [voltage, current])
  assert.deepEqual(match('temperature_delta', [point('东回水温度', '℃'), point('西供水温度', '℃')]).inputs, [
    null,
    null
  ])
  const supply = point('供水温度', '°C')
  const back = point('回水温度', '°C')
  assert.deepEqual(match('temperature_delta', [supply, back]).inputs, [back, supply])
})

test('确认后按来源和标识复用，单位变动和方向冲突需重新确认', () => {
  const a = point('重复', 'Pa')
  const b: Field = { ...a, kind: 'ATTRIBUTE' }
  const prior: Mapping = { operation: 'difference', inputs: [b, a] }
  assert.deepEqual(match('difference', [a, b], [prior]).inputs, [b, a])
  assert.deepEqual(match('difference', [b, a], [prior]).inputs, [b, a])
  assert.deepEqual(match('difference', [a, { ...b, unit: 'kPa' }], [prior]).inputs, [null, null])
  assert.deepEqual(match('difference', [a, b], [prior, { ...prior, inputs: [a, b] }]).inputs, [null, null])
  assert.deepEqual(candidates('difference', [a, b, point('其它', 'L')], 1, a), [b])
})
