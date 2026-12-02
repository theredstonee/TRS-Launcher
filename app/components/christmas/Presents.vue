<script setup lang="ts">
import { canUnwrap, giftLabel, type Present } from '~/utils/christmas'
import { PAPER_COLORS } from '~/utils/christmas/pixel'

const christmas = useChristmasStore()
const toasts = useToasts()
const busy = ref<string | null>(null)

onMounted(() => void christmas.loadPresents())
watch(() => christmas.on, (on) => on && void christmas.loadPresents())

const waiting = computed(() => (christmas.presents?.incoming ?? []).filter((p) => !p.openedAt))
const unwrapOk = computed(() => canUnwrap(christmas.state))

async function unwrap(p: Present) {
  if (busy.value) return
  busy.value = p.id
  try {
    const reward = await christmas.unwrap(p.id)
    toasts.ok(t('christmas.present.unwrapped', { name: reward ? giftLabel(reward, currentLocale.value) : giftLabel({ id: p.itemId, name: p.name }, currentLocale.value) }))
  } catch (e) {
    toasts.error(e)
  } finally {
    busy.value = null
  }
}
</script>

<template>
  <div v-if="waiting.length" data-testid="presents-incoming">
    <h3 class="section-title mb-1.5 px-1 text-xs text-base-400">{{ t('christmas.present.incoming') }}</h3>
    <ul class="space-y-1.5">
      <li v-for="p in waiting" :key="p.id" class="flex items-center gap-3 rounded-lg bg-base-850 px-3 py-2">
        <ChristmasSprite name="gift" :colors="PAPER_COLORS[p.paper]" class="size-9 shrink-0" />
        <div class="min-w-0 flex-1">
          <p class="truncate text-sm font-semibold text-base-50">{{ t('christmas.present.from', { name: p.from?.name || '?' }) }}</p>
          <p class="truncate text-xs text-base-400">{{ unwrapOk ? tKey(`christmas.kinds.${p.kind}`) : t('christmas.present.fromDate') }}</p>
        </div>
        <button class="btn btn-primary px-2.5 py-1 text-xs" :disabled="!unwrapOk || !!busy" data-testid="present-unwrap" @click="unwrap(p)">
          {{ t('christmas.present.unwrap') }}
        </button>
      </li>
    </ul>
  </div>
</template>
