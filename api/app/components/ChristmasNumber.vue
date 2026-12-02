<script setup lang="ts">
const props = withDefaults(defineProps<{ n: number, color?: string, scale?: number }>(), { color: '#ffe3a0', scale: 3 })
const cv = useTemplateRef<HTMLCanvasElement>('cv')
const style = computed(() => {
  const digits = String(props.n).length
  return { width: `${(digits * 6) * props.scale}px`, height: `${8 * props.scale}px` }
})
function draw() {
  if (cv.value) drawNumber(cv.value, props.n, props.color)
}
onMounted(draw)
watch(() => [props.n, props.color], draw)
</script>

<template>
  <canvas ref="cv" class="xm-num" :style="style" aria-hidden="true" />
</template>

<style scoped>
.xm-num {
  display: block;
  image-rendering: pixelated;
}
</style>
