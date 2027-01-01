<script setup lang="ts">
import { t } from '~/utils/i18n'
import { yrAusblenden, yrAvailable, yrKarteSichtbar, yrOeffnen } from '~/composables/useYearReview'
</script>

<template>
  <section v-if="yrKarteSichtbar && yrAvailable" class="yr-start-karte relative overflow-hidden rounded-2xl p-6 sm:p-8" data-testid="year-review-card">
    <h2 class="text-2xl font-extrabold">{{ t('yearReview.cardTitle', { year: yrAvailable.year }) }}</h2>
    <p class="mt-2 max-w-xl text-white/70">{{ t('yearReview.cardText') }}</p>
    <div class="mt-5 flex flex-wrap gap-3">
      <button type="button" class="rounded-lg bg-red-600 px-5 py-2 font-bold text-white hover:bg-red-500" @click="yrOeffnen(yrAvailable.year)">
        {{ t('yearReview.cardOpen') }}
      </button>
      <button type="button" class="rounded-lg px-4 py-2 text-white/70 ring-1 ring-white/20 hover:text-white" @click="yrAusblenden(yrAvailable.year)">
        {{ t('yearReview.cardHide') }}
      </button>
    </div>
  </section>
</template>
