import { defineEventHandler } from 'h3'
import { listPresents } from '../../../../../lib/christmas'
import { useCtx } from '../../../../../lib/context'
import { requireWebOrUser } from '../../../../../lib/http'

/** `GET /v1/me/christmas/presents` (§45): erhaltene und gesendete Wichtel-Geschenke. */
export default defineEventHandler((event) => {
  const me = requireWebOrUser(event)
  return listPresents(useCtx(), me.uuid)
})
