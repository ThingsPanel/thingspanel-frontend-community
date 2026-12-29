// Executed before normal ThingsPanel application startup on the dedicated return path.
// No route guards, recent-route storage, query logging, global refresh, or other API calls before scrubbing.
import { consumeServiceReturn, postNetatmo } from './connection'
import { getToken } from '@/store/modules/auth/shared'
export async function mountNetatmoReturn(query: { state: string; code: string } | null) {
  // Render only fixed messages; no untrusted text or credential reflected.
  const root = document.getElementById('app') || document.body
  const lang = document.documentElement.lang || navigator.language
  const zh = lang.toLowerCase().startsWith('zh')
  const main = document.createElement('main')
  main.style.cssText = 'font:16px system-ui;max-width:34rem;margin:12vh auto;padding:1.5rem;color:#243143'
  const heading = document.createElement('h1')
  heading.textContent = zh ? 'Netatmo 授权连接' : 'Netatmo connection'
  const status = document.createElement('p')
  status.setAttribute('role', 'status')
  status.textContent = zh ? '正在确认授权…' : 'Confirming authorization…'
  const link = document.createElement('a')
  link.textContent = zh ? '返回接入设备' : 'Back to integrations'
  link.rel = 'noreferrer'
  let back = '/device/integration'
  try { back = consumeServiceReturn(window.location.origin, sessionStorage) } catch { /* no cross-origin fallback */ }
  link.href = back
  main.append(heading, status, link)
  root.replaceChildren(main)
  try {
    if (!query || !getToken()) throw new Error('connection unavailable')
    const response = await postNetatmo('finish', query, getToken()) as { status?: string }
    if (response?.status !== 'authorized') throw new Error('connection unavailable')
    status.textContent = zh ? '授权成功。原有设备和历史数据保留。' : 'Authorized. Existing devices and history are retained.'
  } catch {
    status.textContent = zh ? '授权未完成，请返回接入设备重新连接。' : 'Authorization did not complete. Return to integrations and reconnect.'
  }
}
