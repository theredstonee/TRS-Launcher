<script setup lang="ts">
const cv = useTemplateRef<HTMLCanvasElement>('cv')
onMounted(() => {
  if (cv.value) drawXSprite(cv.value, 'hat')
})
</script>

<template>
  <canvas ref="cv" class="xm-hat" width="12" height="6" aria-hidden="true" />
</template>
