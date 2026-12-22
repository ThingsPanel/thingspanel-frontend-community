import { it, expect } from 'vitest'
import { newerCatalogVersion } from '@/views/apply/plugin/install-state'
it('offers numeric upgrades without downgrading or misreading candidate labels', () => {
  expect(newerCatalogVersion('1.0.1', '1.0.2')).toBe(true)
  expect(newerCatalogVersion('1.0.2', '1.0.10')).toBe(true)
  expect(newerCatalogVersion('1.0.2', '1.0.1')).toBe(false)
  expect(newerCatalogVersion('1.0.2', '1.0.2')).toBe(false)
  expect(newerCatalogVersion('1.0.2', '1.0.3-rc')).toBe(false)
})
