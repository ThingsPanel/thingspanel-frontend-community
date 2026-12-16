import { expect, it } from 'vitest'
import { parseQuery, stringifyQuery } from 'vue-router'
import { matchesResourceName, pluginFilters, pluginQuery } from '@/views/apply/plugin/hub-query'

it.each(['device', 'notification', 'northbound'])('keeps %s when switching source and layout', category => {
  let query = parseQuery('tab=' + category)
  for (const change of [{ available: true }, { grid: true }, { available: false }]) {
    query = parseQuery(stringifyQuery(pluginQuery(query, change)))
    expect(pluginFilters(query)).toMatchObject({ category, ...change })
  }
  expect(pluginFilters(query)).toEqual({ category, available: false, grid: true })
})

it('keeps install mode while changing category and defaults to table', () => {
  const query = pluginQuery({ tab: 'install' }, { category: 'notification' })
  expect(pluginFilters(parseQuery(stringifyQuery(query)))).toEqual({
    category: 'notification',
    available: true,
    grid: false
  })
})

it('matches localised names and identifiers without case or surrounding whitespace', () => {
  expect(matchesResourceName(' Smtp ', '邮箱通知', 'thingspanel.smtp')).toBe(true)
  expect(matchesResourceName('邮箱', '邮箱通知')).toBe(true)
  expect(matchesResourceName('MQTT', 'HTTP 北向转发')).toBe(false)
  expect(matchesResourceName('', undefined)).toBe(true)
})
