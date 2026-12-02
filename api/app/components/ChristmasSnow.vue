<script setup lang="ts">
const cv = useTemplateRef<HTMLCanvasElement>('cv')
const reduced = useReducedMotion()
const SCALE = 3
const FRAME_MS = 33

interface Flake {
  x: number
  y: number
  v: number
  p: number
  a: number
  layer: 0 | 1 | 2
}

const flakes: Flake[] = []
const LAYER = [
  { size: 1, v: [7, 12], alpha: [0.28, 0.45], wind: 0.35, per: 11 },
  { size: 2, v: [14, 22], alpha: [0.5, 0.7], wind: 0.7, per: 34 },
  { size: 3, v: [34, 52], alpha: [0.75, 0.9], wind: 1.25, per: 130 },
] as const

let raf = 0
let last = 0
let t = 0
let w = 0
let h = 0
let gust = { start: -99, dur: 0, amp: 0 }
let nextGust = 5
let ro: ((e: Event) => void) | undefined

function rand(a: number, b: number): number {
  return a + Math.random() * (b - a)
}

function spawn(layer: 0 | 1 | 2, anywhere: boolean): Flake {
  const L = LAYER[layer]
  return { x: Math.random() * w, y: anywhere ? Math.random() * h : -4, v: rand(L.v[0], L.v[1]), p: Math.random() * 6.28, a: rand(L.alpha[0], L.alpha[1]), layer }
}

function fill() {
  flakes.length = 0
  for (const layer of [0, 1, 2] as const) {
    const n = Math.max(2, Math.round((w * h) / (LAYER[layer].per * 100)) + (layer === 2 ? 2 : 0))
    for (let i = 0; i < n; i++) flakes.push(spawn(layer, true))
  }
}

function size() {
  const c = cv.value
  if (!c) return
  w = Math.max(1, Math.ceil(window.innerWidth / SCALE))
  h = Math.max(1, Math.ceil(window.innerHeight / SCALE))
  c.width = w
  c.height = h
  fill()
}

function windAt(now: number): number {
  if (now >= nextGust) {
    gust = { start: now, dur: rand(2, 3.4), amp: rand(18, 34) * (Math.random() < 0.5 ? -1 : 1) }
    nextGust = now + gust.dur + rand(6, 14)
  }
  const k = (now - gust.start) / gust.dur
  const burst = k >= 0 && k <= 1 ? Math.sin(k * Math.PI) ** 2 * gust.amp : 0
  return Math.sin(now * 0.35) * 3 + burst
}

function paint(g: CanvasRenderingContext2D) {
  g.clearRect(0, 0, w, h)
  g.fillStyle = '#eef6f3'
  for (const f of flakes) {
    const L = LAYER[f.layer]
    const x = Math.round(f.x + Math.sin(f.y * 0.06 + f.p) * (f.layer + 1))
    const y = Math.round(f.y)
    if (f.layer === 2) {
      g.globalAlpha = f.a * 0.28
      g.fillRect(x - 1, y, 5, 3)
      g.fillRect(x, y - 1, 3, 5)
    }
    g.globalAlpha = f.a
    g.fillRect(x, y, L.size, L.size)
  }
  g.globalAlpha = 1
}

function step(dt: number) {
  const wind = windAt(t)
  for (const f of flakes) {
    const L = LAYER[f.layer]
    f.y += f.v * dt
    f.x += wind * L.wind * dt
    if (f.y > h + 4) Object.assign(f, spawn(f.layer, false))
    if (f.x > w + 6) f.x = -4
    else if (f.x < -6) f.x = w + 4
  }
}

function tick(now: number) {
  raf = 0
  if (document.hidden || reduced.value) return
  if (now - last >= FRAME_MS) {
    const dt = Math.min(0.1, (now - last) / 1000)
    last = now
    t += dt
    step(dt)
    const g = cv.value?.getContext('2d')
    if (g) paint(g)
  }
  raf = requestAnimationFrame(tick)
}

function start() {
  cancelAnimationFrame(raf)
  raf = 0
  const g = cv.value?.getContext('2d')
  if (!g) return
  if (reduced.value) {
    paint(g)
    return
  }
  last = performance.now()
  raf = requestAnimationFrame(tick)
}

function onVisible() {
  if (document.hidden) {
    cancelAnimationFrame(raf)
    raf = 0
  } else start()
}

onMounted(() => {
  size()
  ro = () => {
    const ow = w
    const oh = h
    w = Math.max(1, Math.ceil(window.innerWidth / SCALE))
    h = Math.max(1, Math.ceil(window.innerHeight / SCALE))
    if (cv.value && (Math.abs(w - ow) > 2 || Math.abs(h - oh) > 40)) {
      cv.value.width = w
      cv.value.height = h
      fill()
      start()
    }
  }
  window.addEventListener('resize', ro)
  document.addEventListener('visibilitychange', onVisible)
  start()
})
watch(reduced, start)
onBeforeUnmount(() => {
  cancelAnimationFrame(raf)
  if (ro) window.removeEventListener('resize', ro)
  document.removeEventListener('visibilitychange', onVisible)
})
</script>

<template>
  <canvas ref="cv" class="xm-snow" aria-hidden="true" />
</template>

<style scoped>
.xm-snow {
  position: fixed;
  inset: 0;
  z-index: 25;
  width: 100vw;
  height: 100dvh;
  pointer-events: none;
  image-rendering: pixelated;
}
</style>
