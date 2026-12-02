
<script setup lang="ts">
import { makeChristmasScene, sceneGeometry, SCENE_H, villageWindow, type ChristmasFrame } from '~/utils/christmas/scene'

const props = withDefaults(
  defineProps<{ mode?: 'idle' | 'starting' | 'running'; progress?: number; seed?: number; still?: boolean; gift?: boolean }>(),
  { mode: 'idle', progress: 0, seed: 11, still: false, gift: false },
)

const root = useTemplateRef<HTMLDivElement>('root')
const canvas = useTemplateRef<HTMLCanvasElement>('canvas')
const { reduced } = useMotion()
const quiet = computed(() => reduced.value || props.still)

let frame: ChristmasFrame | null = null
let raf = 0
let lastDraw = 0
let builtWidth = 0
let visible = true
const t0 = performance.now()
const STILL_T = 3

const lit = computed(() => (props.mode === 'starting' ? Math.max(0.05, Math.min(100, props.progress) / 100) : 1))

function build() {
  const el = canvas.value
  const box = root.value
  if (!el || !box) return
  const aspect = box.clientWidth > 0 && box.clientHeight > 0 ? box.clientWidth / box.clientHeight : 16 / 9
  const w = Math.max(180, Math.min(1440, Math.round(SCENE_H * aspect)))
  if (w === builtWidth && frame) return
  builtWidth = w
  el.width = w
  el.height = SCENE_H
  frame = makeChristmasScene(el, props.seed)
  if (props.gift) villageWindow.value = sceneGeometry(w).windowFraction
  paint(STILL_T)
}

function paint(t: number) {
  frame?.(t, { lit: lit.value, still: quiet.value })
}

function tick(now: number) {
  raf = requestAnimationFrame(tick)
  if (now - lastDraw < 66) return
  lastDraw = now
  paint((now - t0) / 1000)
}

function sync() {
  cancelAnimationFrame(raf)
  raf = 0
  if (quiet.value || document.hidden || !visible) {
    if (quiet.value) paint(STILL_T)
    return
  }
  raf = requestAnimationFrame(tick)
}

let resize: ResizeObserver | undefined
let io: IntersectionObserver | undefined
let resizeTimer: ReturnType<typeof setTimeout> | undefined
onMounted(() => {
  build()
  if (root.value) {
    resize = new ResizeObserver(() => {
      clearTimeout(resizeTimer)
      resizeTimer = setTimeout(() => {
        build()
        sync()
      }, 120)
    })
    resize.observe(root.value)
    io = new IntersectionObserver(([e]) => {
      visible = e?.isIntersecting ?? true
      sync()
    })
    io.observe(root.value)
  }
  document.addEventListener('visibilitychange', sync)
  sync()
})
onBeforeUnmount(() => {
  cancelAnimationFrame(raf)
  clearTimeout(resizeTimer)
  resize?.disconnect()
  io?.disconnect()
  document.removeEventListener('visibilitychange', sync)
  if (props.gift) villageWindow.value = null
})
watch(quiet, sync)
watch(lit, () => {
  if (quiet.value) paint(STILL_T)
})
</script>

<template>
  <div ref="root" class="village" aria-hidden="true">
    <canvas ref="canvas" class="pix" />
    <slot />
  </div>
</template>

<style scoped>
.village {
  position: absolute;
  inset: 0;
  z-index: 0;
  overflow: hidden;
  pointer-events: none;
  background: #06121a;
  contain: strict;
}
.pix {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: 50% 100%;
  image-rendering: pixelated;
}
</style>
