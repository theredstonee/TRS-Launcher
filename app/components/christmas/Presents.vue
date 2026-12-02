<script setup lang="ts">
import { giftLabel, PAPERS, type Present } from '~/utils/christmas'
import { PAPER_COLORS } from '~/utils/christmas/pixel'

const christmas = useChristmasStore()
const toasts = useToasts()
const busy = ref<string | null>(null)

onMounted(() => void christmas.loadPresents())
watch(() => christmas.on, (on) => on && void christmas.loadPresents())

const waiting = computed(() => (christmas.presents?.received ?? []).filter((p) => !p.openedAt))

async function unwrap(p: Present) {
  if (busy.value) return
  busy.value = p.id
  try {
    const r = await christmas.unwrap(p.id)
    const item = r?.reward ?? r?.present?.item ?? null
    toasts.ok(t('christmas.present.unwrapped', { name: item ? giftLabel(item, currentLocale.value) : '' }))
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
        <ChristmasSprite name="gift" :colors="PAPER_COLORS[PAPERS[p.paper] ?? 'berry']" class="size-9 shrink-0" />
        <div class="min-w-0 flex-1">
          <p class="truncate text-sm font-semibold text-base-50">{{ t('christmas.present.from', { name: p.from?.name || '?' }) }}</p>
          <p class="truncate text-xs text-base-400">{{ p.canUnwrap ? tKey(`christmas.kinds.${p.kind}`) : t('christmas.present.fromDate') }}</p>
        </div>
        <button class="btn btn-primary px-2.5 py-1 text-xs" :disabled="!p.canUnwrap || !!busy" data-testid="present-unwrap" @click="unwrap(p)">
          {{ t('christmas.present.unwrap') }}
        </button>
      </li>
    </ul>
  </div>
</template>
