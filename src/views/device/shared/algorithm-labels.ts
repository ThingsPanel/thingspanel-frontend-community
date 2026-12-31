import { i18n } from '@/locales'
import { algorithmText as labels } from '@tp/device-management/algorithm-labels'

export const algorithmText = () => labels(i18n.global.locale.value)
