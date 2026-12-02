<script setup lang="ts">
import { giftLabel, PAPERS, type Giftable, type Paper } from '~/utils/christmas'
import { PAPER_COLORS } from '~/utils/christmas/pixel'
import type { TrsUserRef } from '~/utils/trs'

const props = defineProps<{ friend: TrsUserRef }>()
const emit = defineEmits<{ close: [] }>()

const christmas = useChristmasStore()
const toasts = useToasts()
const items = ref<Giftable[] | null>(null)
const picked = ref<Giftable | null>(null)
const paper = ref<Paper>('berry')
const sending = ref(false)

onMounted(async () => {
  items.value = (await christmas.loadPresents())?.giftable ?? []
})

const colors = computed(() => PAPER_COLORS[paper.value])
const kindOrder = ['sticker', 'emote', 'capecolor'] as const
const groups = computed(() =>
  kindOrder
    .map((kind) => ({ kind, list: (items.value ?? []).filter((i) => i.kind === kind) }))
    .filter((g) => g.list.length),
)

async function send() {
  if (!picked.value || sending.value) return
  sending.value = true
  try {
    await christmas.sendPresent(props.friend.uuid, picked.value.kind, picked.value.id, paper.value)
    toasts.ok(t('christmas.present.sent', { name: props.friend.name }))
    emit('close')
  } catch (e) {
    toasts.error(e)
  } finally {
    sending.value = false
  }
}
</script>

<template>
  <BaseDialog :title="t('christmas.present.title', { name: friend.name })" @close="emit('close')">
    <div data-testid="present-dialog">
      <p v-if="items === null" class="text-sm text-base-400">{{ t('common.status.loading') }}</p>
      <p v-else-if="!groups.length" class="text-sm text-base-400">{{ t('christmas.present.nothing') }}</p>
      <template v-else>
        <h3 class="label">{{ t('christmas.present.stepItem') }}</h3>
        <div v-for="g in groups" :key="g.kind" class="mb-2">
          <p class="mb-1 text-[11px] text-base-400">{{ tKey(`christmas.kinds.${g.kind}`) }}</p>
          <div class="flex flex-wrap gap-1.5">
            <button
              v-for="i in g.list"
              :key="`${i.kind}:${i.id}`"
              type="button"
              class="chip"
              :aria-pressed="picked?.id === i.id && picked?.kind === i.kind"
              :data-testid="`present-item-${i.id}`"
              @click="picked = i"
            >
              {{ giftLabel(i, currentLocale) }}
            </button>
          </div>
        </div>

        <h3 class="label mt-3">{{ t('christmas.present.stepPaper') }}</h3>
        <div class="flex flex-wrap gap-1.5">
          <button v-for="p in PAPERS" :key="p" type="button" class="chip" :aria-pressed="paper === p" @click="paper = p">
            {{ tKey(`christmas.present.papers.${p}`) }}
          </button>
        </div>

        <div class="mt-4 flex items-end gap-4 rounded-lg bg-base-850 p-3">
          <ChristmasSprite name="gift" :colors="colors" class="pack" />
          <div class="min-w-0 text-sm">
            <p class="text-xs text-base-400">{{ t('christmas.present.tag', { name: friend.name }) }}</p>
            <p v-if="picked" class="truncate text-base-50">{{ giftLabel(picked, currentLocale) }}</p>
            <p class="mt-1 text-xs text-base-400">{{ t('christmas.present.moves') }}</p>
          </div>
        </div>
      </template>
    </div>
    <template #actions>
      <button class="btn btn-ghost" @click="emit('close')">{{ t('common.actions.cancel') }}</button>
      <button class="btn btn-primary" :disabled="!picked || sending" data-testid="present-send" @click="send">{{ t('christmas.present.send') }}</button>
    </template>
  </BaseDialog>
</template>

<style scoped>
.chip {
  padding: 4px 10px;
  font-size: 12px;
  color: var(--color-base-200);
  background: var(--color-base-850);
  border: 1px solid var(--color-base-700);
  cursor: pointer;
}
.chip:hover {
  border-color: var(--color-base-600);
}
.chip[aria-pressed='true'] {
  color: var(--color-base-50);
  border-color: var(--color-lamp-400);
  background: color-mix(in srgb, var(--color-lamp-400) 14%, var(--color-base-850));
}
.pack {
  width: 60px;
  height: 60px;
}
</style>
