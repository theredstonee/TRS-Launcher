import { defineEventHandler } from 'h3'
import { z } from 'zod'
import { openDoor } from '../../../../../lib/christmas'
import { useCtx } from '../../../../../lib/context'
import { limit, paramWith, requireWebOrUser } from '../../../../../lib/http'
import { RULES } from '../../../../../lib/ratelimit'

/** `POST /v1/me/christmas/doors/{n}` (§45): Türchen 1–24 öffnen (heute oder nachholen). */
export default defineEventHandler((event) => {
  const me = requireWebOrUser(event, 'write')
  const n = paramWith(event, 'n', z.string().regex(/^\d{1,2}$/).transform(Number))
  limit(`christmas-door:${me.uuid}`, RULES.christmasDoorUser)
  return openDoor(useCtx(), me.uuid, n)
})
