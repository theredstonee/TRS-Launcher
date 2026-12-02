import { defineEventHandler } from 'h3'
import { z } from 'zod'
import { findGift } from '../../../../../lib/christmas'
import { useCtx } from '../../../../../lib/context'
import { limit, paramWith, requireWebOrUser } from '../../../../../lib/http'
import { RULES } from '../../../../../lib/ratelimit'

/** `POST /v1/me/christmas/gifts/{id}` (§45): Geschenk gefunden. Idempotent, höchstens eines je 2 s. */
export default defineEventHandler((event) => {
  const me = requireWebOrUser(event, 'write')
  const id = paramWith(event, 'id', z.string().min(1).max(64))
  limit(`christmas-gift:${me.uuid}`, RULES.christmasGiftUser)
  return findGift(useCtx(), me.uuid, id)
})
