import { defineEventHandler } from 'h3'
import { z } from 'zod'
import { unwrapPresent } from '../../../../../../lib/christmas'
import { useCtx } from '../../../../../../lib/context'
import { limit, paramWith, requireWebOrUser } from '../../../../../../lib/http'
import { RULES } from '../../../../../../lib/ratelimit'

/** `POST /v1/me/christmas/presents/{id}/unwrap` (§45): ab dem 24.12. (Berlin) auspacken. */
export default defineEventHandler((event) => {
  const me = requireWebOrUser(event, 'write')
  const id = paramWith(event, 'id', z.string().regex(/^[0-9a-f]{8,40}$/))
  limit(`christmas-present:${me.uuid}`, RULES.christmasPresentUser)
  return unwrapPresent(useCtx(), me.uuid, id)
})
