import { defineEventHandler } from 'h3'
import { sendPresent } from '../../../../../lib/christmas'
import { useCtx } from '../../../../../lib/context'
import { created, limit, readJson, requireWebOrUser } from '../../../../../lib/http'
import { RULES } from '../../../../../lib/ratelimit'
import { christmasPresentBody } from '../../../../../lib/schemas'

/** `POST /v1/me/christmas/presents` (§45): ein Teil an einen Freund verschenken (das Teil wandert). */
export default defineEventHandler(async (event) => {
  const me = requireWebOrUser(event, 'write')
  limit(`christmas-present:${me.uuid}`, RULES.christmasPresentUser)
  const body = await readJson(event, christmasPresentBody)
  return created(event, sendPresent(useCtx(), me.uuid, body))
})
