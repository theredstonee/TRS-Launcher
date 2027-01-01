import { z } from 'zod'

const isoDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
const isoLocal = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/)
const seconds = z.number().finite().min(0).max(366 * 86_400)
const count = z.number().int().min(0).max(10_000_000)
const uuid = z.string().regex(/^[0-9a-fA-F-]{32,36}$/)

export const yearReviewAvailableSchema = z.object({
  year: z.number().int().min(2000).max(2200),
  days: z.number().int().min(0).max(366),
})

export const yearReviewSchema = z.object({
  year: z.number().int().min(2000).max(2200),
  firstDay: isoDay,
  totalSeconds: seconds,
  days: z.array(z.object({ day: isoDay, seconds })).max(366),
  hours: z.array(seconds).length(24),
  sessions: count,
  crashes: count,
  longest: z.object({ start: isoLocal, end: isoLocal, seconds }).nullable(),
  instances: z
    .array(
      z.object({
        name: z.string().max(128),
        seconds,
        version: z.string().max(64).nullable(),
        loader: z.string().max(64).nullable(),
      }),
    )
    .max(8),
  servers: z.array(z.object({ host: z.string().max(253), seconds, joins: count })).max(6),
  friends: z.array(z.object({ uuid, name: z.string().max(64), days: count })).max(6),
  messages: count,
  friendMessages: count,
  topChat: z.object({ name: z.string().max(64), messages: count }).nullable(),
  mods: count,
  clips: count,
  screenshots: count,
  canShare: z.boolean(),
})

export const yearReviewProgressSchema = z.object({
  done: count,
  total: count,
})

export const yearReviewSharedSchema = z.object({
  url: z.string().max(300).regex(/^https?:\/\/[^\s]+$/),
  expiresAt: z.string().max(40).nullable(),
})

export type YearReviewAvailable = z.infer<typeof yearReviewAvailableSchema>
export type YearReview = z.infer<typeof yearReviewSchema>
export type YearReviewProgress = z.infer<typeof yearReviewProgressSchema>
export type YearReviewShared = z.infer<typeof yearReviewSharedSchema>
export type YearReviewDay = YearReview['days'][number]
export type YearReviewInstance = YearReview['instances'][number]
export type YearReviewServer = YearReview['servers'][number]
export type YearReviewFriend = YearReview['friends'][number]
