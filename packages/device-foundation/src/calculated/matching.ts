export type Input = { kind: 'TELEMETRY' | 'ATTRIBUTE'; identifier: string; unit: string }
export type Field = Input & { name: string; description: string; valueType: string }
export const operations = {
  difference: '两值之差',
  ratio: '比率',
  conversion: '单位换算',
  custom: '自定义公式',
  temperature_delta: '回水温度 − 供水温度',
  dc_power: '直流功率'
}
export type Operation = keyof typeof operations
export type Mapping = { operation: Operation; inputs: Input[] }
export const fieldID = (f: Input) => JSON.stringify([f.kind, f.identifier])
export function numeric(fields: Field[]) {
  return fields.filter(
    f => ['TELEMETRY', 'ATTRIBUTE'].includes(f.kind) && ['INT', 'FLOAT', 'NUMBER'].includes(f.valueType)
  )
}
export const temperatureUnits = ['℃', '°C', 'K', '°F']
export function candidates(op: Operation, fields: Field[], slot: number, other?: Field | null) {
  return numeric(fields).filter(f => {
    if (op === 'dc_power')
      return (
        f.unit === (slot === 0 ? 'V' : 'A') && !/交流|(?:^|[^a-z])ac(?:$|[^a-z])/i.test(f.name + ' ' + f.description)
      )
    if (
      op === 'temperature_delta' &&
      (slot === 0 ? /供水|\bsupply\b/i : /回水|\breturn\b/i).test(f.name + ' ' + f.description)
    )
      return false
    if (op === 'temperature_delta' && !temperatureUnits.includes(f.unit)) return false
    if (op === 'conversion' || op === 'custom' || !other) return true
    return other.unit === f.unit && fieldID(other) !== fieldID(f)
  })
}

// Names and descriptions can carry meaning. Opaque identifiers never assign a role.
function normalized(value: string) {
  return value
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s_-]/g, '')
}
function semantic(f: Field, op: Operation, index: number) {
  const name = normalized(f.name)
  const description = normalized(f.description || '')
  const text = name + description
  const dc = op === 'dc_power'
  const role = dc ? [/电压|voltage/g, /电流|current/g] : [/回水|returnwater/g, /供水|supplywater/g]
  const quantity = dc ? /直流|dc/g : /温度|水温|temperature|temp/g
  if (!role[index].test(text) || !quantity.test(text) || role[1 - index].test(text)) return false
  // Unexplained qualifiers can be channels, locations or directions. Never discard
  // them and then pair measurements just because only one candidate is left.
  const remaining = (v: string) =>
    v
      .replace(role[index], '')
      .replace(quantity, '')
      .replace(/实时|测量值|测点|实测|采集值/g, '')
  return (!remaining(name) || (/^[a-z]+[0-9]+$/.test(name) && description !== '')) && !remaining(description)
}

export function formulaLibrary(fields: Field[]) {
  const values = numeric(fields)
  return (Object.keys(operations) as Operation[]).filter(op => {
    if (op === 'conversion' || op === 'custom') return values.length > 0
    return candidates(op, values, 0).some(first =>
      candidates(op, values, 1, first).some(second => fieldID(second) !== fieldID(first))
    )
  })
}

export function match(operation: Operation, fields: Field[], confirmed: Mapping[] = []) {
  const size = operation === 'conversion' || operation === 'custom' ? 1 : 2
  const ask = (reason: string) => ({ inputs: Array<Field | null>(size).fill(null), reason })
  const available = numeric(fields)
  // Callers supply only server-validated mappings for this tenant, model and revision.
  const saved = new Map<string, Field[]>()
  for (const entry of confirmed) {
    if (entry.operation !== operation || operation === 'custom' || entry.inputs.length !== size) continue
    const resolved = entry.inputs.map(i => available.find(f => fieldID(f) === fieldID(i) && f.unit === i.unit))
    if (
      resolved.every((f): f is Field => !!f) &&
      resolved.every((f, i) => candidates(operation, available, i, resolved[1 - i]).includes(f))
    ) {
      saved.set(JSON.stringify(resolved.map(fieldID)), resolved)
    }
  }
  if (saved.size > 1) return ask('本模型确认过多种输入顺序，请重新选择。')
  if (saved.size === 1)
    return { inputs: [...saved.values()][0], reason: '沿用本模型当前版本已确认的输入，可改选或清除。' }
  if (operation !== 'dc_power' && operation !== 'temperature_delta') {
    return ask(size === 1 ? '请选择要计算的数据。' : '单位不能确定方向，请按公式顺序选择。')
  }
  const roles = [0, 1].map(i => available.filter(f => semantic(f, operation, i)))
  if (roles.some(list => list.length !== 1)) return ask('测点含义不明确或存在多路候选，请确认每个输入。')
  const competing = available.some(f => {
    if (roles.some(list => list.includes(f))) return false
    if (operation === 'dc_power') {
      if (!['V', 'A'].includes(f.unit)) return false
      return !/^(交流|ac)(电压|电流|voltage|current)$/.test(normalized(f.name + (f.description || '')))
    }
    return temperatureUnits.includes(f.unit) && /回水|供水|return|supply/i.test(f.name + ' ' + f.description)
  })
  if (competing) return ask('还有其他可能的测点，请确认通道和方向。')
  const inputs = roles.map(list => list[0])
  if (!inputs.every((f, i) => candidates(operation, available, i, inputs[1 - i]).includes(f)))
    return ask('测点与公式所需单位不符，请检查。')
  return { inputs, reason: '名称或说明明确标注了测点角色，单位相符且匹配唯一。' }
}

export function availableOperations(fields: Field[], confirmed: Mapping[] = []) {
  return formulaLibrary(fields).filter(
    op => !['temperature_delta', 'dc_power'].includes(op) || match(op, fields, confirmed).inputs.every(Boolean)
  )
}
