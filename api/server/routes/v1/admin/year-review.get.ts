import { defineEventHandler } from 'h3'
import { useCtx } from '../../../lib/context'
import { requireStaff } from '../../../lib/http'
import { teamYearReview } from '../../../lib/team-year-review'

export default defineEventHandler((event) => {
  requireStaff(event)
  return teamYearReview(useCtx())
})
