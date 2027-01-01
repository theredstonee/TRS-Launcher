<script setup lang="ts">
import '~/assets/css/team-review.css'
import type { TeamYearReview } from '#shared/team-year-review'
import { reviewTexte } from '~/utils/teamReview/texte'

const TeamReviewFilm = defineAsyncComponent(() => import('~/components/teamReview/TeamReviewFilm.vue'))

const { lang, fill } = useLang()
const { api } = useAdmin()
const w = computed(() => reviewTexte[lang.value])

const daten = shallowRef<TeamYearReview | null>(null)
const fehler = ref('')
const offen = ref(false)
const leer = computed(() => daten.value?.players.total === 0)

onMounted(async () => {
  try {
    daten.value = await api<TeamYearReview>('/v1/admin/year-review')
  } catch (e) {
    fehler.value = fill(w.value.fehler, { error: apiMessage(e) })
  }
})
</script>

<template>
  <div class="adm-page">
    <section class="tr-karte">
      <h1>{{ w.titel }}</h1>
      <p>{{ leer ? w.leer : w.intro }}</p>
      <p v-if="fehler" role="alert" class="tr-fehler">{{ fehler }}</p>
      <button v-else-if="!leer" type="button" class="tr-knopf haupt" :disabled="!daten" @click="offen = true">{{ daten ? w.start : w.laden }}</button>
    </section>
    <TeamReviewFilm v-if="offen && daten" :daten="daten" @schliessen="offen = false" />
  </div>
</template>
