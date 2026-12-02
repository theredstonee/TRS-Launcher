import { defineEventHandler } from 'h3'
import { christmasView, ensureChristmasBadges } from '../../../../lib/christmas'
import { useCtx } from '../../../../lib/context'
import { requireWebOrUser } from '../../../../lib/http'

/** `GET /v1/me/christmas` (§45): Türchen, Funde der Geschenke-Suche, Abzeichen, Wichtel-Stand. Bearer oder Website-Sitzung. */
export default defineEventHandler((event) => {
  const me = requireWebOrUser(event)
  const ctx = useCtx()
  ensureChristmasBadges(ctx, me.uuid)
  return christmasView(ctx, me.uuid)
})
