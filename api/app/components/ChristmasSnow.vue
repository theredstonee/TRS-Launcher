<script setup lang="ts">
const cv = useTemplateRef<HTMLCanvasElement>('cv')
const reduced = useReducedMotion()
const SCALE = 3
const flakes: { x: number, y: number, v: number, p: number, s: number, a: number }[] = []
let raf = 0
let last = 0
let w = 0
let h = 0
let pageOn = true

function size() {
  const c = cv.value
  if (!c) return
  w = Math.max(1, Math.ceil(c.clientWidth / SCALE))
  h = Math.max(1, Math.ceil(c.clientHeight / SCALE))
  c.width = w
  c.height = h
  flakes.length = 0
  const n = Math.round(Math.min(70, 14 + w / 14))
  for (let i = 0; i < n; i++) flakes.push({ x: Math.random() * w, y: Math.random() * h, v: 5 + Math.random() * 10, p: Math.random() * 6.28, s: Math.random() < 0.2 ? 2 : 1, a: 0.35 + Math.random() * 0.45 })
}

function draw(t: number) {
  const c = cv.value
  const g = c?.getContext('2d')
  if (!c || !g) return
  g.clearRect(0, 0, w, h)
  g.fillStyle = '#eef6f3'
  for (const f of flakes) {
    const y = (f.y + t * f.v) % h
    const x = (f.x + Math.sin(y * 0.08 + f.p) * 3 + w) % w
    g.globalAlpha = f.a * Math.min(1, (h - y) / (h * 0.35))
    g.fillRect(Math.round(x), Math.round(y), f.s, f.s)
  }
  g.globalAlpha = 1
}

function tick(now: number) {
  raf = 0
  if (now - last >= 70) {
    last = now
    draw(now / 1000)
  }
  if (!reduced.value && pageOn) raf = requestAnimationFrame(tick)
}

function start() {
  cancelAnimationFrame(raf)
  raf = 0
  if (reduced.value) {
    draw(3)
    return
  }
  if (pageOn) raf = requestAnimationFrame(tick)
}

function onPage() {
  pageOn = document.visibilityState !== 'hidden'
  start()
}

let ro: ResizeObserver | undefined
onMounted(() => {
  size()
  if (cv.value) {
    ro = new ResizeObserver(() => {
      size()
      start()
    })
    ro.observe(cv.value)
  }
  document.addEventListener('visibilitychange', onPage)
  start()
})
watch(reduced, start)
onBeforeUnmount(() => {
  cancelAnimationFrame(raf)
  ro?.disconnect()
  document.removeEventListener('visibilitychange', onPage)
})
</script>

<template>
  <canvas ref="cv" class="xm-snow" aria-hidden="true" />
</template>

<style scoped>
.xm-snow {
  position: absolute;
  top: 0;
  left: 0;
  z-index: 20;
  width: 100%;
  height: 420px;
  pointer-events: none;
  image-rendering: pixelated;
}
</style>
