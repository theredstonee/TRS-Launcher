<script setup lang="ts">
import type { XSpriteName } from '#shared/christmas-art'

const props = defineProps<{ name: XSpriteName, over?: Record<string, string> }>()
const cv = useTemplateRef<HTMLCanvasElement>('cv')
onMounted(() => {
  if (cv.value) drawXSprite(cv.value, props.name, props.over)
})
watch(() => [props.name, props.over], () => {
  if (cv.value) drawXSprite(cv.value, props.name, props.over)
})
</script>

<template>
  <canvas ref="cv" class="xm-sprite" aria-hidden="true" />
</template>

<style scoped>
.xm-sprite {
  display: block;
  image-rendering: pixelated;
}
</style>
