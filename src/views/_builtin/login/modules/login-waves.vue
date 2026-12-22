<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'

const props = defineProps<{ accent: string }>()
const canvas = ref<HTMLCanvasElement>()
let dispose = () => {}

onMounted(() => {
  const el = canvas.value
  const ctx = el?.getContext('2d')
  if (!el || !ctx) return

  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
  let frame = 0
  let time = 0
  let last = 0
  let x = 0.5
  let y = 0.5
  let targetX = x
  let targetY = y

  function move(event: PointerEvent) {
    targetX = event.clientX / window.innerWidth
    targetY = event.clientY / window.innerHeight
  }

  function reset() {
    targetX = targetY = 0.5
  }

  const draw = () => {
    const w = el.width
    const h = el.height
    const dx = x - 0.5
    const dy = y - 0.5
    ctx.clearRect(0, 0, w, h)
    const cx = w * (x + 0.065 * Math.cos(time))
    const cy = h * (y + 0.09 * Math.sin(time))
    const light = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(w, h) * 0.58)
    light.addColorStop(0, `rgba(${185 + 64 * x},${246 - 20 * x},255,.65)`)
    light.addColorStop(0.42, 'rgba(251,253,255,.36)')
    light.addColorStop(1, 'rgba(112,164,255,0)')
    ctx.fillStyle = light
    ctx.fillRect(0, 0, w, h)

    // Two fans of curves turn at different speeds, keeping the horizon fluid.
    for (const side of [-1, 1]) {
      const phase = time * side + dx * 2.4
      const crest = 0.52 + 0.13 * Math.sin(phase) + dy * 0.34
      const pivot = 0.5 + dx * 0.48 + 0.08 * Math.cos(phase)
      ctx.save()
      if (side < 0) {
        ctx.translate(w, 0)
        ctx.scale(-1, 1)
      }
      const ink = ctx.createLinearGradient(0, 0, w, 0)
      ink.addColorStop(0, side > 0 ? '#edfbff' : '#f4f2ff')
      ink.addColorStop(0.48, '#ffffff')
      ink.addColorStop(1, '#f7faff')
      ctx.strokeStyle = ink
      for (let i = 0; i <= 64; i++) {
        const u = i / 64
        ctx.beginPath()
        ctx.moveTo(0, h * (crest + 0.42 * u))
        ctx.bezierCurveTo(
          w * (0.26 + dx * side * 0.24),
          h * (crest - 0.18 + u * 0.88),
          w * (pivot + 0.15),
          h * (1.28 - crest * 0.6 - u * 0.53),
          w,
          h * (0.54 + 0.18 * Math.cos(phase + side) - u * 0.39 + dy * 0.3)
        )
        ctx.lineWidth = Math.max(1, w / 1650)
        ctx.globalAlpha = (side > 0 ? 0.78 : 0.62) * (1 - u) ** 2
        if (i === 0) {
          ctx.save()
          ctx.globalCompositeOperation = 'lighter'
          for (const width of [96, 52, 28, 14, 7, 3]) {
            ctx.lineWidth = (width * w) / 1500
            ctx.globalAlpha = 0.025
            ctx.stroke()
          }
          ctx.restore()
        }
        ctx.stroke()
        if (i === 0) {
          ctx.lineTo(w, h)
          ctx.lineTo(0, h)
          const wash = ctx.createLinearGradient(0, h * (crest - 0.05), 0, h)
          wash.addColorStop(0, side > 0 ? '#559fea' : props.accent)
          wash.addColorStop(1, 'rgba(114,174,255,0)')
          ctx.fillStyle = wash
          ctx.globalAlpha = 0.22
          ctx.fill()
        }
      }
      ctx.restore()
    }
  }

  const tick = (now: number) => {
    frame = requestAnimationFrame(tick)
    if (now - last < 1000 / 32) return
    const dt = Math.min(64, now - last)
    last = now
    time += dt * 0.00032
    const ease = 1 - Math.exp(-dt / 260)
    x += (targetX - x) * ease
    y += (targetY - y) * ease
    draw()
  }
  const sync = () => {
    cancelAnimationFrame(frame)
    const scale = Math.min(devicePixelRatio, 1920 / Math.max(1, el.clientWidth), 1500 / Math.max(1, el.clientHeight))
    el.width = Math.round(el.clientWidth * scale)
    el.height = Math.round(el.clientHeight * scale)
    draw()
    if (!reduced.matches && !document.hidden) frame = requestAnimationFrame(tick)
  }
  const observer = new ResizeObserver(sync)
  observer.observe(el)
  reduced.addEventListener('change', sync)
  document.addEventListener('visibilitychange', sync)
  window.addEventListener('pointermove', move)
  document.documentElement.addEventListener('pointerleave', reset)
  dispose = () => {
    cancelAnimationFrame(frame)
    observer.disconnect()
    reduced.removeEventListener('change', sync)
    document.removeEventListener('visibilitychange', sync)
    window.removeEventListener('pointermove', move)
    document.documentElement.removeEventListener('pointerleave', reset)
  }
})
onUnmounted(() => dispose())
</script>

<template>
  <canvas ref="canvas" aria-hidden="true" class="absolute inset-0 w-full h-full pointer-events-none" />
</template>
