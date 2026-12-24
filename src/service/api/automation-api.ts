import * as legacy from './automation'
import * as native from './automation-native'
import { routeAutomationCall } from './automation-runtime'

export {
  configMetricsConditionMenu,
  deviceConfigAll,
  deviceConfigMetricsMenu,
  deviceMetricsConditionMenu,
  deviceMetricsMenu
} from './automation'

export const sceneGet = native.sceneGet
export const sceneInfo = native.sceneInfo
export const sceneAdd = native.sceneAdd
export const sceneEdit = routeAutomationCall(legacy.sceneEdit, native.sceneEdit)
export const sceneDel = routeAutomationCall(legacy.sceneDel, native.sceneDel)
export const sceneActive = native.sceneActive
export const sceneLog = native.sceneLog
export const sceneAutomationsGet = native.sceneAutomationsGet
export const sceneAutomationsInfo = native.sceneAutomationsInfo
export const sceneAutomationsAdd = native.sceneAutomationsAdd
export const sceneAutomationsEdit = routeAutomationCall(legacy.sceneAutomationsEdit, native.sceneAutomationsEdit)
export const sceneAutomationsDel = routeAutomationCall(legacy.sceneAutomationsDel, native.sceneAutomationsDel)
export const sceneAutomationsSwitch = routeAutomationCall(legacy.sceneAutomationsSwitch, native.sceneAutomationsSwitch)
export const sceneAutomationsLog = native.sceneAutomationsLog
