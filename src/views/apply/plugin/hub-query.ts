import type { LocationQuery } from 'vue-router'

export function pluginFilters(query: LocationQuery) {
  const category = query.category ?? query.tab
  return {
    category: category === 'notification' || category === 'northbound' ? category : 'device',
    available: query.tab === 'install' || query.tab === 'resources',
    grid: query.view === 'grid'
  }
}

export function pluginQuery(query: LocationQuery, change: Partial<ReturnType<typeof pluginFilters>>) {
  const { category, available, grid } = { ...pluginFilters(query), ...change }
  return {
    ...query,
    tab: available ? 'install' : undefined,
    category: category === 'device' ? undefined : category,
    view: grid ? 'grid' : undefined
  }
}
