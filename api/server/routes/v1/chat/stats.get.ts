import { defineEventHandler } from 'h3'
import { chatStats } from '../../../lib/chat'
import { useCtx } from '../../../lib/context'
import { queryWith, requireUser } from '../../../lib/http'
import { chatStatsQuery } from '../../../lib/schemas'

export default defineEventHandler((event) => {
  const auth = requireUser(event)
  const q = queryWith(event, chatStatsQuery)
  return chatStats(useCtx(), auth.uuid, q.from, q.to)
})
