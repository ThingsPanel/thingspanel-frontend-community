// Keep names local to this page load. A later session may have different permissions.
export async function alarmSubjectNames(ids: (string | undefined | null)[], read: (id: string) => Promise<string>) {
  const queue = [...new Set(ids.filter((id): id is string => Boolean(id)))]
  const names = new Map<string, string>()
  async function resolve() {
    let id: string | undefined
    while ((id = queue.shift())) {
      try {
        const name = (await read(id)).trim()
        if (name) names.set(id, name)
      } catch {
        // Deleted and out-of-scope devices must not hide the alarm itself.
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(queue.length, 4) }, resolve))
  return names
}
