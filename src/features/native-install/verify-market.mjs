// Compare only the part of this product selected by the user.
// The live market provides size and digest only after the authorized download.
export async function resolvedPart(request, args, item, part) {
  const params = args(item.id)
  const needsDownload = !part.downloaded && !['ready','installed'].includes(item.status)
  const response = needsDownload
    ? await request('download', params)
    : await request('status?' + new URLSearchParams(params))
  const result = await response.json()
  if (result.template_id !== item.id || !Array.isArray(result.resources) || result.resources.length !== 3) {
    throw Error('下载清单与当前型号不一致，请刷新后重试。')
  }
  const selected = result.resources.filter(row => row.kind === part.kind)
  const fresh = selected[0]
  if (selected.length !== 1 || !fresh.downloaded ||
      fresh.filename !== part.filename || fresh.version !== part.version ||
      !/^[A-Za-z0-9_.-]+\.json$/.test(fresh.filename) ||
      !Number.isSafeInteger(fresh.size) || fresh.size <= 0 || !/^[a-f0-9]{64}$/.test(fresh.sha256)) {
    throw Error('文件信息无效或有版本变化，已停止保存。请刷新后核对。')
  }
  return fresh
}
