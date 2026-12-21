import type { AlgorithmBinding } from '@/service/api/algorithm'

export function bindingPayload(row: AlgorithmBinding): AlgorithmBinding {
  const { algorithm_id, input_key, output_key, enabled, window } = row
  return { algorithm_id, input_key: input_key.trim(), output_key: output_key.trim(), enabled, window }
}

export function validBinding(row: AlgorithmBinding) {
  const { algorithm_id, input_key, output_key, window } = bindingPayload(row)
  return Boolean(
    algorithm_id &&
      /^[a-zA-Z0-9_.:-]{1,128}$/.test(input_key) &&
      !input_key.startsWith('algo_') &&
      /^algo_[a-zA-Z0-9_.:-]{1,123}$/.test(output_key) &&
      Number.isInteger(window) &&
      window >= 3 &&
      window <= 100
  )
}
