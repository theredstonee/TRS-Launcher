<script setup lang="ts">
import { rng } from '~/utils/moonnight/pixel'
import { LAYERS, SnowField } from '~/utils/christmas/snow'

const canvas = useTemplateRef<HTMLCanvasElement>('canvas')
const { reduced } = useMotion()

let field: SnowField | null = null
let raf = 0
let last = 0
let clock = 0
let dpr = 1
const rand = rng(Date.now() & 0xffffff)

function size() {
  const el = canvas.value
  if (!el) return
  dpr = Math.max(1, Math.round(window.devicePixelRatio || 1))
  const w = window.innerWidth
  const h = window.innerHeight
  el.width = w * dpr
  el.height = h * dpr
  if (field) field.resize(w, h)
  else field = new SnowField(w, h, rand)
  paint()
}

function paint() {
  const el = canvas.value
  const g = el?.getContext('2d')
  if (!el || !g || !field) return
  g.clearRect(0, 0, el.width, el.height)
  g.fillStyle = '#eceee4'
  for (const layer of [0, 1, 2] as const) {
    const { size: px, alpha } = LAYERS[layer]
    g.globalAlpha = alpha
    for (const f of field.flakes) {
      if (f.layer === layer) g.fillRect(Math.round(f.x) * dpr, Math.round(f.y) * dpr, px * dpr, px * dpr)
    }
  }
  g.globalAlpha = 1
}

function tick(now: number) {
  raf = requestAnimationFrame(tick)
  if (now - last < 33) return
  const dt = Math.min(0.1, (now - last) / 1000)
  last = now
  clock += dt
  field?.step(dt, clock)
  paint()
}

function sync() {
  cancelAnimationFrame(raf)
  raf = 0
  if (reduced.value || document.hidden) {
    paint()
    return
  }
  last = performance.now()
  raf = requestAnimationFrame(tick)
}

let resizeTimer: ReturnType<typeof setTimeout> | undefined
function onResize() {
  clearTimeout(resizeTimer)
  resizeTimer = setTimeout(size, 150)
}

onMounted(() => {
  size()
  window.addEventListener('resize', onResize)
  document.addEventListener('visibilitychange', sync)
  sync()
})
onBeforeUnmount(() => {
  cancelAnimationFrame(raf)
  clearTimeout(resizeTimer)
  window.removeEventListener('resize', onResize)
  document.removeEventListener('visibilitychange', sync)
})
watch(reduced, sync)
</script>

<template>
  <canvas ref="canvas" class="xmas-snow" aria-hidden="true" />
</template>

<style scoped>
.xmas-snow {
  position: fixed;
  inset: 0;
  z-index: 35;
  width: 100vw;
  height: 100vh;
  pointer-events: none;
  image-rendering: pixelated;
}
</style>
