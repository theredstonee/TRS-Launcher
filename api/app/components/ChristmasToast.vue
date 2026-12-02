<script setup lang="ts">
const xm = useChristmas()
const visible = ref(false)
let timer: ReturnType<typeof setTimeout> | undefined

watch(() => xm.toast.value?.at, () => {
  if (!xm.toast.value) return
  visible.value = true
  clearTimeout(timer)
  timer = setTimeout(() => {
    visible.value = false
  }, 3600)
})
onBeforeUnmount(() => clearTimeout(timer))
</script>

<template>
  <ClientOnly>
    <Transition name="toast">
      <div v-if="visible && xm.toast.value" class="xm-toast" role="status">
        <ChristmasSprite name="gift" class="size-8 shrink-0" />
        <div>
          <p class="font-semibold text-base-50">{{ xm.toast.value.title }}</p>
          <p class="text-sm text-base-400">{{ xm.toast.value.text }}</p>
        </div>
      </div>
    </Transition>
  </ClientOnly>
</template>

<style scoped>
.xm-toast {
  position: fixed;
  right: 16px;
  bottom: 16px;
  z-index: 50;
  display: flex;
  gap: 12px;
  align-items: center;
  max-width: min(340px, calc(100vw - 32px));
  padding: 12px 16px;
  border: 1px solid var(--color-base-700);
  border-left: 3px solid #ffb650;
  border-radius: 10px;
  background: color-mix(in srgb, var(--color-base-900) 96%, transparent);
}
</style>
