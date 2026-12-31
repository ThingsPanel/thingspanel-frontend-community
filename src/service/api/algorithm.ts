import { request } from '../request'
import { createAlgorithmBindings, type Algorithm } from '@tp/device-management/algorithm'

export type { Algorithm, AlgorithmScope, AlgorithmBinding, AlgorithmLog } from '@tp/device-management/algorithm'

export const listAlgorithms = () => request.get<Algorithm[]>('/algorithms')
export const installAlgorithm = (algorithm_id: string) => request.post('/algorithms/install', { algorithm_id })
export const uninstallAlgorithm = (algorithm_id: string) => request.post('/algorithms/uninstall', { algorithm_id })

export const { listAlgorithmBindings, saveAlgorithmBinding, removeAlgorithmBinding, listAlgorithmLogs } =
  createAlgorithmBindings(request)
