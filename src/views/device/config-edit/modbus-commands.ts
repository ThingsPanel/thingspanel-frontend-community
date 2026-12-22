export function command() {
  return {
    FunctionCode: 3,
    StartingAddress: 0,
    Quantity: 1,
    Interval: 10,
    DataType: 'uint16',
    Endianess: 'BIG',
    DataIdentifierListStr: '',
    EquationListStr: '',
    DecimalPlacesListStr: ''
  }
}
export type Command = ReturnType<typeof command>
export const codes = ['01 线圈', '02 离散输入', '03 保持寄存器', '04 输入寄存器'].map((label, i) => ({
  label,
  value: i + 1
}))
export const types = ['uint16', 'int16', 'uint32', 'int32', 'float32', 'float64']
export const orders = ['BIG', 'LITTLE', 'BADC', 'CDAB']
export function commandError(rows: Command[]) {
  if (!rows.length || rows.length > 64) return '请配置 1 至 64 条采集指令。'
  const seen = new Set<string>()
  for (const [i, r] of rows.entries()) {
    const prefix = '第' + (i + 1) + '行：'
    const bit = r.FunctionCode <= 2
    if (
      !codes.some(c => c.value === r.FunctionCode) ||
      !(bit ? r.DataType === 'coil' : types.includes(r.DataType)) ||
      !orders.includes(r.Endianess)
    )
      return prefix + '请检查功能码、数据类型和字节序。'
    if (!Number.isSafeInteger(r.Interval) || r.Interval < 1 || r.Interval > 86400)
      return prefix + '采集周期须为 1 到 86400 秒的整数。'
    if (!Number.isInteger(r.Quantity) || r.Quantity < 1 || r.Quantity > 125) return prefix + '读取数量超出允许范围。'
    if (!Number.isInteger(r.StartingAddress) || r.StartingAddress < 0 || r.StartingAddress + r.Quantity > 65536)
      return prefix + '地址范围必须在 0 至 65535 内。'
    const keys = r.DataIdentifierListStr.split(',').map(k => k.trim())
    const width = r.DataType.endsWith('64') ? 4 : r.DataType.endsWith('32') ? 2 : 1
    if (keys.length * width !== r.Quantity) return prefix + '字段数与读取数量不匹配，每个字段占 ' + width + ' 个地址。'
    for (const key of keys) {
      if (!/^[a-zA-Z_][a-zA-Z0-9_]{0,63}$/.test(key)) return prefix + '请填写有效的属性标识，多个标识用英文逗号分隔。'
      if (seen.has(key)) return prefix + '属性标识重复：' + key
      seen.add(key)
    }
    if (r.DecimalPlacesListStr && !/^\d+(,\d+)*$/.test(r.DecimalPlacesListStr))
      return prefix + '小数位数请填写非负整数，多个用英文逗号分隔。'
  }
}
