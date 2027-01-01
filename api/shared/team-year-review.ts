export const REVIEW_YEAR = 2026

export const REVIEW_EVENT_PARTS = ['pumpkins', 'tricks', 'doors', 'gifts', 'presents'] as const
export type ReviewEventPart = (typeof REVIEW_EVENT_PARTS)[number]

export interface ReviewDay {
  day: string
  n: number
}

export interface ReviewMember {
  name: string
  roleId: string
  roleName: string | null
  titles: Partial<Record<'en' | 'de' | 'es', string>>
  skin: string | null
}

export interface ReviewReleases {
  downloads: number
  top: { version: string, downloads: number }[]
  days: ReviewDay[]
  total: number
}

export interface TeamYearReview {
  year: number
  players: { total: number, days: ReviewDay[] }
  releases: ReviewReleases | null
  friendships: { total: number, months: number[] }
  messages: { total: number, weekdays: number[], hours: number[] }
  events: { participants: number, parts: Record<ReviewEventPart, number> }
  achievements: number
  capes: number
  creators: number
  partners: number
  codes: number
  team: { reports: number, uploads: number, appeals: number, applications: number, bugsFixed: number, wishesDone: number }
  members: ReviewMember[]
}
