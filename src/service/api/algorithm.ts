import { request } from '../request'

export interface Algorithm {
  id: string
  name: string
  description: string
  version: string
  installed: boolean
  enterprise: boolean
}
export interface AlgorithmScope {
  scope: 'template' | 'device'
  scope_id: string
}
export interface AlgorithmBinding {
  algorithm_id: string
  input_key: string
  output_key: string
  window: number
  enabled: boolean
  inherited?: boolean
  has_template?: boolean
}
export interface AlgorithmLog {
  algorithm_id: string
  created_at: string
  output_key: string
  value?: number
  error?: string
}
export const listAlgorithms = () => request.get<Algorithm[]>('/algorithms')
export const installAlgorithm = (algorithm_id: string) => request.post('/algorithms/install', { algorithm_id })
export const uninstallAlgorithm = (algorithm_id: string) => request.post('/algorithms/uninstall', { algorithm_id })
export const listAlgorithmBindings = (params: AlgorithmScope) =>
  request.get<AlgorithmBinding[]>('/algorithms/bindings', { params })
export const saveAlgorithmBinding = (body: AlgorithmScope & AlgorithmBinding) =>
  request.post('/algorithms/bindings', body)
export const removeAlgorithmBinding = (body: AlgorithmScope & { algorithm_id: string }) =>
  request.post('/algorithms/remove', body)
export const listAlgorithmLogs = (device_id: string) =>
  request.get<AlgorithmLog[]>('/algorithms/logs', { params: { device_id } })
