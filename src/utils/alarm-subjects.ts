const SUBJECT_NAMES_BUDGET_MS = 1500

// Keep names local to this page load. A later session may have different permissions.
// Names are optional decoration: a slow device lookup must not hide known alarms.
export async function alarmSubjectNames(
  ids: (string | undefined | null)[],
  read: (id: string, signal: AbortSignal) => Promise<string>,
  options: { budgetMs?: number } = {}
) {
  const queue = [...new Set(ids.filter((id): id is string => Boolean(id)))]
  const names = new Map<string, string>()
  if (!queue.length) return names
  const controller = new AbortController()
  let stopped = false
  let timer: ReturnType<typeof setTimeout> | undefined
  const budgetMs = options.budgetMs ?? SUBJECT_NAMES_BUDGET_MS
  const deadline = new Promise<void>(resolve => {
    timer = setTimeout(
      () => {
        stopped = true
        controller.abort()
        resolve()
      },
      Math.max(0, budgetMs)
    )
  })
  async function resolve() {
    let id: string | undefined
    while (!stopped && (id = queue.shift())) {
      try {
        const name = (await read(id, controller.signal)).trim()
        if (!stopped && name) names.set(id, name)
      } catch {
        // Deleted, out-of-scope, failed and cancelled lookups retain the alarm fallback.
      }
    }
  }
  try {
    await Promise.race([Promise.all(Array.from({ length: Math.min(queue.length, 4) }, resolve)), deadline])
    // A reader that ignores cancellation must not mutate the returned result later.
    return new Map(names)
  } finally {
    stopped = true
    clearTimeout(timer)
    controller.abort()
  }
}
