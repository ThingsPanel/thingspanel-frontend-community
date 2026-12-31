import { eventRowsFromReadings as mapEventRows } from '@tp/device-management/reading-rows'
import type { ReadingPage } from './device-runtime-native-transport'
export * from '@tp/device-management/reading-rows'

// Keep the native transport contract at the application boundary.
export const eventRowsFromReadings = (page: ReadingPage) => mapEventRows(page)
