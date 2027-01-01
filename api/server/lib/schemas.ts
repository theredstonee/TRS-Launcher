import { z } from 'zod'
import { CAPE_ID, COSMETIC_ID, SERVER_ID, normalizeRedeemCode, normalizeUuid } from './ids'
import { DEVICE_ID, MAX_ENDPOINT_LENGTH, PUSH_CATEGORIES } from './push'
import { MAX_CUSTOM_MINUTES, REASON_CODES, SANCTION_KINDS } from './sanctions'
import { TEMPLATE_ID, WEARABLE_SLOTS } from './templates'

/** Alle Eingaben laufen durch diese Schemas (Whitelist, `strict` = unbekannte Felder → 400). */

export const uuidSchema = z
  .string()
  .max(36)
  .transform((s, ctx) => {
    const u = normalizeUuid(s)
    if (!u) {
      ctx.addIssue({ code: 'custom', message: 'must be a Minecraft UUID (32 hex digits, dashes optional)' })
      return z.NEVER
    }
    return u
  })

export const mcNameSchema = z
  .string()
  .regex(/^[A-Za-z0-9_]{1,16}$/, 'must be a Minecraft name (1-16 characters: A-Z, a-z, 0-9, _)')

export const serverIdSchema = z.string().regex(SERVER_ID, 'must be the serverId returned by /v1/auth/challenge')

export const capeIdSchema = z.string().regex(CAPE_ID, 'invalid cape id')

export const cosmeticIdSchema = z.string().regex(COSMETIC_ID, 'invalid cosmetic id')

/** Freitext ohne Steuerzeichen, getrimmt. */
export const plainText = (max: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(max)
    .refine((s) => !/[\p{Cc}\p{Cf}\p{Co}\p{Cn}]/u.test(s), 'must not contain control characters')

export const capeNameSchema = z
  .string()
  .trim()
  .min(1)
  .max(32)
  .regex(/^[\p{L}\p{N} _.,'!?&()+-]+$/u, 'only letters, digits, spaces and . , \' ! ? & ( ) + - _')

export const verifyBody = z.strictObject({
  username: mcNameSchema,
  serverId: serverIdSchema,
})

export const logoutBody = z.strictObject({ all: z.boolean().optional() }).optional()

export const settingsPatch = z
  .strictObject({
    showBadge: z.boolean(),
    showCapeToOthers: z.boolean(),
    presenceVisibility: z.enum(['friends', 'nobody']),
    shareServer: z.boolean(),
    showCosmeticsToOthers: z.boolean(),
    chatReadReceipts: z.boolean(),
    chatTypingIndicator: z.boolean(),
  })
  .partial()
  .refine((o) => Object.keys(o).length > 0, 'at least one setting is required')

export const setCapeBody = z.strictObject({ capeId: capeIdSchema.nullable() })

export const redeemBody = z.strictObject({
  code: z
    .string()
    .max(64)
    .transform((s, ctx) => {
      const c = normalizeRedeemCode(s)
      if (!c) {
        ctx.addIssue({ code: 'custom', message: 'invalid code format' })
        return z.NEVER
      }
      return c
    }),
})

/** Umhang-Upload: `frames` (optional) muss zur Datei passen, `frameTimeMs` ist bei Animation Pflicht. */
export const uploadQuery = z.strictObject({
  name: capeNameSchema.optional(),
  frames: z.coerce.number().int().min(1).max(32).optional(),
  frameTimeMs: z.coerce.number().int().min(50).max(10_000).optional(),
})

export const reportBody = z.strictObject({
  reason: z.enum(['inappropriate', 'copyright', 'impersonation', 'other']),
  note: plainText(200).optional(),
})

export const lookupBody = z.strictObject({
  uuids: z.array(uuidSchema).min(1).max(100),
})

const versionString = z.string().regex(/^[0-9A-Za-z._+ -]{1,32}$/, 'invalid version')
/** Hostname oder IPv4 mit optionalem Port – keine Pfade, kein Schema. */
export const serverAddress = z
  .string()
  .max(261)
  .regex(/^(?=.{1,253}(:|$))[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)*(:\d{1,5})?$/, 'invalid server address')

export const presenceBody = z.strictObject({
  state: z.enum(['online', 'in-game', 'offline']),
  /** Quelle (fehlt bei alten Clients – siehe `POST /v1/presence`). */
  via: z.enum(['client', 'launcher']).optional(),
  game: z
    .strictObject({
      version: versionString,
      loader: z.enum(['vanilla', 'fabric', 'quilt', 'forge', 'neoforge']),
      server: serverAddress.optional(),
    })
    .optional(),
})

export type PresenceBody = z.infer<typeof presenceBody>

/** Ziel einer Freundschaftsanfrage/Blockierung: Minecraft-Name oder UUID. */
export const targetBody = z.strictObject({
  target: z
    .string()
    .trim()
    .min(1)
    .max(36)
    .transform((s, ctx): { uuid: string } | { name: string } => {
      const u = normalizeUuid(s)
      if (u) return { uuid: u }
      if (/^[A-Za-z0-9_]{1,16}$/.test(s)) return { name: s }
      ctx.addIssue({ code: 'custom', message: 'must be a Minecraft name or UUID' })
      return z.NEVER
    }),
})

export const reasonBody = z.strictObject({ reason: plainText(200).optional() }).optional()

export const createCodesBody = z
  .strictObject({
    capeId: capeIdSchema.optional(),
    cosmeticId: cosmeticIdSchema.optional(),
    maxUses: z.int().min(1).max(100_000).default(1),
    count: z.int().min(1).max(100).default(1),
    expiresAt: z.iso.datetime({ offset: true }).optional(),
    note: plainText(200).optional(),
  })
  .refine((o) => (o.capeId === undefined) !== (o.cosmeticId === undefined), 'exactly one of capeId or cosmeticId is required')

export const grantCapeBody = z.strictObject({ capeId: capeIdSchema })

/** Umhang einem Freund anbieten. */
export const capeOfferBody = z.strictObject({ capeId: capeIdSchema, friend: uuidSchema })

/** Zeitraum-Filter (ISO 8601) → Millisekunden. */
const isoTime = z.iso.datetime({ offset: true }).transform((s) => Date.parse(s))
const listLimit = (max: number, def: number) => z.coerce.number().int().min(1).max(max).default(def)
const cursorParam = z.string().max(120).optional()

/** Prüf-Listen (Umhänge/Kosmetik): Status, Besitzer, Name, Zeitraum, Sortierung, Cursor (§22.7). */
export const adminCapeListQuery = z.strictObject({
  status: z.enum(['pending', 'approved', 'rejected', 'reported']).default('pending'),
  owner: uuidSchema.optional(),
  q: z.string().trim().min(1).max(32).optional(),
  from: isoTime.optional(),
  to: isoTime.optional(),
  sort: z.enum(['oldest', 'newest']).optional(),
  cursor: cursorParam,
  limit: listLimit(500, 200),
})

// ---------------------------------------------------------------- Kosmetik, Emotes, Skins

export const templateIdSchema = z.string().regex(TEMPLATE_ID, 'invalid template id')

/**
 * `{ hat?, wings?, back?, aura?, companion?, pet?, options? }`: ID = anlegen, null = ablegen, fehlend = unverändert.
 * `options` (Winter 2026): `{ <slot>: { <optionId>: bool } }` – nur Optionen, die das Modell im Platz deklariert
 * (geprüft in equipCosmetics).
 */
const slotValue = cosmeticIdSchema.nullable().optional()
const optionChoices = z.record(z.string().regex(/^[a-z][a-z0-9_]{0,19}$/, 'invalid option id'), z.boolean())
  .refine((o) => Object.keys(o).length >= 1 && Object.keys(o).length <= 4, '1–4 options per slot')
const slotOptions = z.strictObject({
  hat: optionChoices.optional(),
  wings: optionChoices.optional(),
  back: optionChoices.optional(),
  aura: optionChoices.optional(),
  companion: optionChoices.optional(),
  pet: optionChoices.optional(),
} satisfies Record<(typeof WEARABLE_SLOTS)[number], z.ZodOptional<typeof optionChoices>>)
  .refine((o) => Object.values(o).some((v) => v !== undefined), 'options needs at least one slot')
export const equipBody = z
  .strictObject({
    hat: slotValue,
    wings: slotValue,
    back: slotValue,
    aura: slotValue,
    companion: slotValue,
    pet: slotValue,
    options: slotOptions.optional(),
  })
  .refine((o) => Object.values(o).some((v) => v !== undefined), 'at least one slot is required')

export const cosmeticUploadQuery = z.strictObject({
  template: templateIdSchema,
  name: capeNameSchema.optional(),
  frameTimeMs: z.coerce.number().int().min(50).max(10_000).optional(),
})

export const grantCosmeticBody = z.strictObject({ cosmeticId: cosmeticIdSchema })

export const adminCosmeticListQuery = adminCapeListQuery

export const guideQuery = z.strictObject({
  scale: z.coerce.number().int().min(1).max(4).default(1),
})

export const emoteBody = z.strictObject({ emote: cosmeticIdSchema })

export const skinChangedBody = z.strictObject({}).optional()

/** `?uuids=a,b,c` – 1–200 UUIDs (mit oder ohne Bindestriche), Duplikate zählen einmal. */
export const playerStreamQuery = z.strictObject({
  uuids: z
    .string()
    .max(200 * 37)
    .transform((raw, ctx) => {
      const out = new Set<string>()
      for (const part of raw.split(',')) {
        const u = normalizeUuid(part)
        if (!u) {
          ctx.addIssue({ code: 'custom', message: 'must be a comma-separated list of Minecraft UUIDs' })
          return z.NEVER
        }
        out.add(u)
      }
      if (out.size === 0 || out.size > 200) {
        ctx.addIssue({ code: 'custom', message: 'must contain 1 to 200 UUIDs' })
        return z.NEVER
      }
      return [...out]
    }),
})

export const codeIdSchema = z.coerce.number().int().min(1).max(Number.MAX_SAFE_INTEGER)

// ---------------------------------------------------------------- TRS-Sync

/** Skin-ID der Launcher-Bibliothek: 12 Hex-Zeichen klein. */
export const SYNC_SKIN_ID = /^[0-9a-f]{12}$/
export const syncSkinIdSchema = z.string().regex(SYNC_SKIN_ID, 'invalid skin id')

/** Skin-Name: 1–48 Zeichen, keine Steuer- und Bidi-Steuerzeichen (Emojis sind erlaubt). */
const syncSkinName = z
  .string()
  .trim()
  .min(1)
  .max(48)
  .refine((s) => !/[\p{Cc}\u2028\u2029\u202a-\u202e\u2066-\u2069]/u.test(s), 'must not contain control characters')

const syncSkinVariant = z.enum(['classic', 'slim'])

/** Standard-Base64 mit Padding. Die Größe begrenzt der Body (s. SYNC_SKIN_BODY_LIMIT) bzw. die PNG-Prüfung. */
const base64 = z
  .string()
  .min(1)
  .max(256 * 1024)
  .regex(/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/, 'must be standard base64')

export const syncSkinPutBody = z.strictObject({
  name: syncSkinName,
  variant: syncSkinVariant,
  png: base64,
})

export const syncSkinPatchBody = z
  .strictObject({ name: syncSkinName.optional(), variant: syncSkinVariant.optional() })
  .refine((o) => o.name !== undefined || o.variant !== undefined, 'name or variant is required')

const syncUpdatedAt = z.iso.datetime({ offset: true })

/** Beliebiges JSON-Objekt, unverändert durchgereicht (kein Kopieren → kein `__proto__`-Umbiegen). */
const jsonObject = z.custom<Record<string, unknown>>(
  (v) => typeof v === 'object' && v !== null && !Array.isArray(v),
  'must be a JSON object',
)

export const syncPresetsBody = z.strictObject({ data: jsonObject, updatedAt: syncUpdatedAt })

/** Nur Theme (inkl. Akzent) und Sprache – Java-/Speicher-Optionen werden nie synchronisiert. */
const settingValue = (max: number) => z.string().min(1).max(max).regex(/^[A-Za-z0-9_-]+$/, 'only letters, digits, _ and -')
export const syncSettingsBody = z.strictObject({
  data: z.strictObject({
    theme: settingValue(32).optional(),
    accent: settingValue(32).optional(),
    language: settingValue(16).optional(),
    /** Look of the app: absent = redstone. Only known values are stored. */
    design: z.enum(['redstone', 'winter', 'fox'], { error: 'design must be "redstone", "winter" or "fox"' }).optional(),
  }),
  updatedAt: syncUpdatedAt,
})

// ---------------------------------------------------------------- Chat, Meldungen, Moderation

export const conversationIdSchema = z.string().regex(/^c[0-9a-f]{20}$/, 'invalid conversation id')
export const messageIdSchema = z.string().regex(/^m[0-9a-f]{20}$/, 'invalid message id')
export const attachmentIdSchema = z.string().regex(/^a[0-9a-f]{24}$/, 'invalid attachment id')
export const reportIdSchema = z.string().regex(/^r[0-9a-f]{16}$/, 'invalid report id')
/** Geteilter Screenshot (§23): 128 Bit Zufall als base64url. */
export const shareIdSchema = z.string().regex(/^[A-Za-z0-9_-]{22}$/, 'invalid share id')
/** Bild in den Beweisen einer Meldung: Chat-Bild oder geteilter Screenshot. */
export const evidenceImageIdSchema = z.union([attachmentIdSchema, shareIdSchema])

/** Rohtext; gesäubert und gezählt wird in safety.ts (Codepoints, nach dem Säubern). */
const messageText = z.string().max(8000)

const inviteSchema = z.strictObject({
  address: serverAddress,
  name: z.string().trim().min(1).max(32).optional(),
})

/** Dimension als Namespaced-ID (§18.10), z. B. `minecraft:overworld`. */
export const dimensionSchema = z.string().regex(/^[a-z0-9_.-]{1,32}:[a-z0-9_./-]{1,64}$/, 'invalid dimension')

/** Welt eines Wegpunkts (§18.10, §41): Server-Adresse oder Hash einer Einzelspieler-/gehosteten Welt (16 hex). */
export const waypointWorldSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('server'), address: serverAddress }),
  z.strictObject({ type: z.literal('world'), id: z.string().regex(/^[0-9a-f]{16}$/, 'invalid world id') }),
])

/** Felder eines Wegpunkts ohne Welt (§18.10) – auch für geteilte Wegpunkt-Listen (§41). Name wird in chat.ts gesäubert. */
const waypointFields = {
  name: z.string().max(200),
  x: z.int().min(-30_000_000).max(30_000_000),
  y: z.int().min(-2048).max(4096),
  z: z.int().min(-30_000_000).max(30_000_000),
  dimension: dimensionSchema,
  color: z.int().min(0).max(0xffffff).optional(),
}

/** Wegpunkt-Karte (§18.10): keine Freitexte außer dem Namen. */
export const waypointSchema = z.strictObject({ ...waypointFields, world: waypointWorldSchema })

// ---------------------------------------------------------------- Live-Wegpunkte (§41)

/** Wegpunkt-ID je Liste (vom Client erzeugt). */
export const wpshareIdSchema = z.string().regex(/^[A-Za-z0-9_-]{1,40}$/, 'invalid waypoint id')
export const WPSHARE_MAX_WAYPOINTS = 100

export const wpshareWaypointSchema = z.strictObject({
  id: wpshareIdSchema,
  ...waypointFields,
  death: z.boolean().optional(),
})

export const wpshareSessionBody = z.strictObject({ world: waypointWorldSchema, dimension: dimensionSchema })

/** Koordinaten wie bei Wegpunkten, aber mit Nachkommastellen (Spielerposition); `yaw` in Grad (wird auf −180…180 gebracht). */
export const wpsharePositionBody = z.strictObject({
  x: z.number().min(-30_000_000).max(30_000_000),
  y: z.number().min(-2048).max(4096),
  z: z.number().min(-30_000_000).max(30_000_000),
  dimension: dimensionSchema,
  yaw: z.number().min(-1_000_000).max(1_000_000),
})

export const wpshareWaypointsBody = z.strictObject({
  world: waypointWorldSchema,
  rev: z.int().min(0).max(Number.MAX_SAFE_INTEGER).optional(),
  waypoints: z.array(wpshareWaypointSchema).max(WPSHARE_MAX_WAYPOINTS),
})

/** `?world=<JSON>` (URL-kodiert), z. B. `{"type":"server","address":"play.example.net"}`. */
const worldQuery = z.string().max(400).transform((s, ctx) => {
  let v: unknown
  try {
    v = JSON.parse(s)
  } catch {
    ctx.addIssue({ code: 'custom', message: 'world must be JSON' })
    return z.NEVER
  }
  const r = waypointWorldSchema.safeParse(v)
  if (!r.success) {
    ctx.addIssue({ code: 'custom', message: r.error.issues[0]?.message ?? 'invalid world' })
    return z.NEVER
  }
  return r.data
})

export const wpshareWorldQuery = z.strictObject({ world: worldQuery })
export const wpshareOptionalWorldQuery = z.strictObject({ world: worldQuery.optional() })

export const sendMessageBody = z.strictObject({
  text: messageText.optional(),
  replyTo: messageIdSchema.optional(),
  attachments: z.array(attachmentIdSchema).max(10).optional(),
  invite: inviteSchema.optional(),
  /** Weltkarte (§21): nur der Host des Raums. */
  world: z.strictObject({ roomId: z.string().regex(/^h[0-9a-f]{20}$/, 'invalid world id') }).optional(),
  waypoint: waypointSchema.optional(),
  /** Chat-Sticker (§36) statt Text/Bildern – nur freigeschaltete (`403 sticker_locked`). */
  sticker: z.string().regex(/^[a-z][a-z0-9_]{0,31}$/, 'invalid sticker id').optional(),
  /** Idempotenz: vom Client erzeugt (z. B. UUID), gleiche nonce = gleiche Nachricht. */
  nonce: z.string().regex(/^[A-Za-z0-9_-]{8,64}$/, 'nonce must be 8-64 characters of A-Z, a-z, 0-9, _ or -').optional(),
})

export const editMessageBody = z.strictObject({ text: messageText })

export const openDmBody = z.strictObject({ uuid: uuidSchema })

const groupNameRaw = z.string().min(1).max(200)
export const createGroupBody = z.strictObject({
  name: groupNameRaw,
  members: z.array(uuidSchema).max(24).default([]),
})
export const renameGroupBody = z.strictObject({ name: groupNameRaw })
export const addMembersBody = z.strictObject({ members: z.array(uuidSchema).min(1).max(24) })
export const transferOwnerBody = z.strictObject({ uuid: uuidSchema })

const statsTime = z.coerce.number().int().min(0).max(4_102_444_800_000)
export const chatStatsQuery = z.strictObject({ from: statsTime, to: statsTime }).refine((q) => q.to > q.from && q.to - q.from <= 367 * 86_400_000)

export const listMessagesQuery = z
  .strictObject({
    before: z.coerce.number().int().min(1).max(Number.MAX_SAFE_INTEGER).optional(),
    after: z.coerce.number().int().min(0).max(Number.MAX_SAFE_INTEGER).optional(),
    limit: z.coerce.number().int().min(1).max(100).default(50),
  })
  .refine((q) => q.before === undefined || q.after === undefined, 'use either before or after')

export const listConversationsQuery = z.strictObject({
  cursor: z.string().max(100).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
})

export const readBody = z.strictObject({ seq: z.int().min(0).max(Number.MAX_SAFE_INTEGER) })
export const unreadBody = z.strictObject({ seq: z.int().min(1).max(Number.MAX_SAFE_INTEGER).optional() }).optional()

/** Stummschalten: `muted: false` = aus; `until` fehlt = unbefristet. */
export const muteConversationBody = z.strictObject({
  muted: z.boolean(),
  until: z.iso.datetime({ offset: true }).optional(),
})

export const typingBody = z.strictObject({ typing: z.boolean() })

export const attachmentQuery = z.strictObject({ thumb: z.enum(['0', '1', 'true', 'false']).optional() })

export const serverStatusQuery = z.strictObject({ address: serverAddress })

export const reportReasonSchema = z.enum(['insult_hate', 'spam', 'inappropriate', 'scam_phishing', 'harassment', 'other'])

/** Anonyme Meldung eines geteilten Screenshots (öffentliche Seite). */
export const shareReportBody = z.strictObject({ reason: reportReasonSchema })

export const chatReportBody = z
  .strictObject({
    kind: z.enum(['message', 'image', 'player', 'group', 'share', 'circuit', 'pack', 'issue', 'issue_comment']),
    reason: reportReasonSchema,
    note: plainText(500).optional(),
    messageId: messageIdSchema.optional(),
    attachmentId: attachmentIdSchema.optional(),
    uuid: uuidSchema.optional(),
    conversationId: conversationIdSchema.optional(),
    shareId: shareIdSchema.optional(),
    circuitId: z.string().regex(/^[a-z0-9_]{1,48}$/).optional(),
    packId: z.string().regex(/^[A-Za-z0-9_-]{22}$/).optional(),
    issueNumber: z.int().min(1).max(1_000_000_000).optional(),
    commentId: z.int().min(1).max(1_000_000_000_000).optional(),
  })
  .refine((b) => b.kind !== 'issue' || b.issueNumber !== undefined, 'issueNumber is required for kind=issue')
  .refine((b) => b.kind !== 'issue_comment' || b.commentId !== undefined, 'commentId is required for kind=issue_comment')
  .refine((b) => b.kind !== 'circuit' || b.circuitId !== undefined, 'circuitId is required for kind=circuit')
  .refine((b) => b.kind !== 'pack' || b.packId !== undefined, 'packId is required for kind=pack')
  .refine((b) => b.kind !== 'message' || b.messageId !== undefined, 'messageId is required for kind=message')
  .refine((b) => b.kind !== 'share' || b.shareId !== undefined, 'shareId is required for kind=share')
  .refine((b) => b.kind !== 'image' || b.attachmentId !== undefined, 'attachmentId is required for kind=image')
  .refine((b) => b.kind !== 'player' || b.uuid !== undefined, 'uuid is required for kind=player')
  .refine((b) => b.kind !== 'group' || b.conversationId !== undefined, 'conversationId is required for kind=group')

export const adminReportListQuery = z.strictObject({
  status: z.enum(['open', 'in_review', 'resolved', 'active', 'all']).default('active'),
  kind: z.enum(['message', 'image', 'player', 'group', 'share', 'circuit', 'pack', 'issue', 'issue_comment']).optional(),
  target: uuidSchema.optional(),
  reason: reportReasonSchema.optional(),
  /** Bearbeiter: `me`, `none` (niemandem zugewiesen) oder eine UUID. */
  assigned: z.union([z.enum(['me', 'none']), uuidSchema]).optional(),
  priority: z.literal('high').optional(),
  from: isoTime.optional(),
  to: isoTime.optional(),
  sort: z.enum(['oldest', 'newest']).optional(),
  cursor: z.string().max(100).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
})

export const adminReportStatusBody = z.strictObject({ status: z.enum(['open', 'in_review']) })

export const sanctionKindSchema = z.enum(SANCTION_KINDS)
export const reasonCodeSchema = z.enum(REASON_CODES)
export const durationSchema = z.enum(['1h', '6h', '1d', '3d', '7d', '30d', 'permanent', 'custom'])
const customMinutes = z.int().min(5).max(MAX_CUSTOM_MINUTES)

export const adminReportActionBody = z
  .strictObject({
    action: z.enum(['delete_message', 'delete_share', 'hide_circuit', 'delete_pack', 'delete_issue', 'warn', 'mute', 'ban', 'sanction', 'dismiss', 'resolve']),
    reason: plainText(500).optional(),
    minutes: z.int().min(5).max(MAX_CUSTOM_MINUTES).optional(),
    kind: sanctionKindSchema.optional(),
    duration: durationSchema.optional(),
    reasonCode: reasonCodeSchema.optional(),
    note: plainText(2000).optional(),
    keepOpen: z.boolean().optional(),
    includeRelated: z.boolean().optional(),
  })
  .refine((b) => b.minutes === undefined || b.action === 'mute' || (b.action === 'sanction' && b.duration === 'custom'), 'minutes is only allowed for action=mute or duration=custom')
  .refine((b) => b.action !== 'sanction' || (b.kind !== undefined && b.duration !== undefined), 'kind and duration are required for action=sanction')
  .refine((b) => b.duration !== 'custom' || b.minutes !== undefined, 'minutes is required for duration=custom')
  .refine((b) => b.action === 'sanction' || (b.kind === undefined && b.duration === undefined), 'kind and duration are only allowed for action=sanction')

export const adminNoteBody = z.strictObject({ text: plainText(2000) })

export const adminMuteBody = z.strictObject({
  minutes: z.int().min(5).max(525_600).optional(),
  reason: plainText(200).optional(),
  reasonCode: reasonCodeSchema.optional(),
})

export const adminWarnBody = z.strictObject({ reason: plainText(200) })

export const wordFilterBody = z.strictObject({
  word: z.string().trim().min(2).max(64),
  mode: z.enum(['word', 'contains']).default('word'),
  action: z.enum(['block', 'mask']).default('mask'),
})

export const wordIdSchema = z.coerce.number().int().min(1).max(Number.MAX_SAFE_INTEGER)

/** Akteur im Audit-Log/Strafen-Filter: UUID oder `api-key` / `system`. */
const actorSchema = z.union([z.enum(['api-key', 'system']), uuidSchema])

export const auditQuery = z.strictObject({
  ref: z.string().regex(/^[a-z0-9]{1,40}$/).optional(),
  target: uuidSchema.optional(),
  actor: actorSchema.optional(),
  /** Präfix der Aktion, z. B. `sanction.` oder `report.`. */
  action: z.string().regex(/^[a-z_.]{1,40}$/, 'invalid action prefix').optional(),
  from: isoTime.optional(),
  to: isoTime.optional(),
  before: z.coerce.number().int().min(1).max(Number.MAX_SAFE_INTEGER).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(100),
})

// ---------------------------------------------------------------- Moderation v2 (§22)

/** Mehrzeiliger Freitext (Einspruch, Antwort, Notiz): Zeilenumbrüche erlaubt, sonst keine Steuerzeichen. */
const longText = (min: number, max: number) =>
  z
    .string()
    .trim()
    .min(min)
    .max(max)
    .refine((s) => !/[\p{Cf}\p{Co}\p{Cn}]|[^\P{Cc}\n]/u.test(s), 'must not contain control characters')

export const sanctionIdSchema = z.coerce.number().int().min(1).max(Number.MAX_SAFE_INTEGER)
export const appealIdSchema = sanctionIdSchema
export const noteIdSchema = sanctionIdSchema

export const adminSanctionBody = z
  .strictObject({
    uuid: uuidSchema,
    kind: sanctionKindSchema,
    duration: durationSchema,
    minutes: customMinutes.optional(),
    reasonCode: reasonCodeSchema,
    /** Öffentlicher Grund (sieht der Spieler). */
    reason: plainText(500).optional(),
    /** Interne Notiz (nur Team). */
    note: longText(1, 2000).optional(),
    reportId: reportIdSchema.optional(),
  })
  .refine((b) => (b.duration === 'custom') === (b.minutes !== undefined), 'minutes is required for duration=custom and only allowed there')

export const adminSanctionListQuery = z.strictObject({
  status: z.enum(['active', 'expired', 'lifted', 'all']).default('active'),
  kind: sanctionKindSchema.optional(),
  uuid: uuidSchema.optional(),
  actor: actorSchema.optional(),
  from: isoTime.optional(),
  to: isoTime.optional(),
  sort: z.enum(['newest', 'oldest']).default('newest'),
  cursor: cursorParam,
  limit: listLimit(100, 50),
})

export const liftBody = z.strictObject({ reason: plainText(500) })

export const durationChangeBody = z.strictObject({
  /** Neues Ende (ISO) oder `null` = dauerhaft (nur Admins). */
  endsAt: z.iso.datetime({ offset: true }).transform((s) => Date.parse(s)).nullable(),
  reason: plainText(500),
})

export const appealBody = z.strictObject({ text: longText(20, 1000) })

export const adminAppealListQuery = z.strictObject({
  status: z.enum(['open', 'decided', 'all']).default('open'),
  cursor: cursorParam,
  limit: listLimit(100, 50),
})

export const appealDecisionBody = z
  .strictObject({
    decision: z.enum(['lift', 'shorten', 'uphold']),
    response: longText(1, 1000),
    endsAt: z.iso.datetime({ offset: true }).transform((s) => Date.parse(s)).optional(),
  })
  .refine((b) => (b.decision === 'shorten') === (b.endsAt !== undefined), 'endsAt is required for decision=shorten and only allowed there')

export const roleBody = z.strictObject({ role: z.enum(['admin', 'moderator']), note: plainText(200).optional() })

export const playerNoteBody = z.strictObject({ text: longText(1, 2000) })

export const adminPlayersQuery = z.strictObject({
  q: z.string().regex(/^[A-Za-z0-9_]{1,16}$/, 'must be (the start of) a Minecraft name').optional(),
  status: z.enum(['all', 'sanctioned', 'banned', 'staff', 'reported']).default('all'),
  sort: z.enum(['last_login', 'created']).default('last_login'),
  cursor: cursorParam,
  limit: listLimit(100, 50),
})

export const searchQuery = z.strictObject({ q: z.string().trim().min(1).max(64) })

export const BULK_LIMIT = 50
export const bulkReportsBody = z.strictObject({
  ids: z.array(reportIdSchema).min(1).max(BULK_LIMIT),
  action: z.enum(['dismiss', 'resolve']),
})
export const bulkCapesBody = z.strictObject({
  ids: z.array(capeIdSchema).min(1).max(BULK_LIMIT),
  action: z.enum(['approve', 'reject']),
  reason: plainText(200).optional(),
})
export const bulkCosmeticsBody = z.strictObject({
  ids: z.array(cosmeticIdSchema).min(1).max(BULK_LIMIT),
  action: z.enum(['approve', 'reject']),
  reason: plainText(200).optional(),
})
export const closeRoomBody = z.strictObject({ reason: plainText(200).optional() }).optional()

export const eventsMeQuery = z.strictObject({
  lastEventId: z.string().max(64).optional(),
  /** Stream der App auf diesem Push-Gerät (§33): solange offen, keine Push-Nachrichten an dieses Gerät. */
  pushDevice: z.string().regex(/^d[0-9a-f]{20}$/, 'invalid device id').optional(),
})

// ---------------------------------------------------------------- Welt-Hosting (§21)

export const roomIdSchema = z.string().regex(/^h[0-9a-f]{20}$/, 'invalid world id')

const roomName = z.string().min(1).max(200)
const mcVersion = z.string().regex(/^[0-9A-Za-z][0-9A-Za-z._+ -]{0,31}$/, 'must be a Minecraft version like 1.21.4')
const loader = z.enum(['vanilla', 'fabric', 'forge', 'neoforge', 'quilt'])
const gameMode = z.enum(['survival', 'creative', 'adventure', 'spectator'])
const maxPlayers = z.number().int().min(2).max(10)
const visibility = z.enum(['friends', 'invited'])

export const createRoomBody = z.strictObject({
  name: roomName,
  mcVersion,
  loader,
  maxPlayers: maxPlayers.default(8),
  gameMode: gameMode.default('survival'),
  pvp: z.boolean().default(true),
  cheats: z.boolean().default(false),
  open: z.boolean().default(true),
  visibility: visibility.default('friends'),
})

export const updateRoomBody = z
  .strictObject({
    name: roomName.optional(),
    mcVersion: mcVersion.optional(),
    loader: loader.optional(),
    maxPlayers: maxPlayers.optional(),
    gameMode: gameMode.optional(),
    pvp: z.boolean().optional(),
    cheats: z.boolean().optional(),
    open: z.boolean().optional(),
    visibility: visibility.optional(),
  })
  .refine((b) => Object.keys(b).length > 0, 'at least one field is required')

export const heartbeatBody = z.strictObject({ players: z.number().int().min(1).max(10).optional() }).optional()

export const hostingInviteBody = z.strictObject({ uuid: uuidSchema, chat: z.boolean().default(true) })

export const kickBody = z
  .strictObject({ ban: z.boolean().default(false), remember: z.boolean().default(false) })
  .optional()

export const joinBody = z.union([
  z.strictObject({ roomId: roomIdSchema }),
  z.strictObject({ code: z.string().min(1).max(16) }),
])

export const signalBody = z.strictObject({
  to: uuidSchema,
  kind: z.enum(['offer', 'answer', 'candidate', 'bye']),
  sid: z.string().regex(/^[A-Za-z0-9_-]{1,32}$/, 'sid must be 1-32 characters of A-Z, a-z, 0-9, _ or -').optional(),
  // Opak (z. B. JSON oder SDP) – Länge prüft die Route gegen limits.hostingMaxSignalData.
  data: z.string().max(8192),
})

// ---------------------------------------------------------------- Welt-Hosting: Mods + Resource Pack (§21.10)

/** Obergrenzen der geteilten Inhalte einer Welt (gleich in Launcher und Mod). */
export const HOSTING_CONTENT = {
  maxMods: 300,
  /** Eine Mod direkt vom Host. */
  maxHostFile: 64 * 1024 * 1024,
  /** Alle Mods direkt vom Host zusammen. */
  maxHostTotal: 512 * 1024 * 1024,
  /** Eine Store-Mod (Modrinth/CurseForge) – geladen wird sie aus der offiziellen Quelle. */
  maxStoreFile: 512 * 1024 * 1024,
  maxPack: 250 * 1024 * 1024,
  /** Größe des Körpers von `PUT …/content`. */
  bodyLimit: 256 * 1024,
} as const

const hex = (n: number) => z.string().regex(new RegExp(`^[0-9a-f]{${n}}$`), `must be ${n} lower-case hex digits`)

/** Anzeigetext (Name/Version) ohne Steuerzeichen. */
const shownText = (min: number, max: number) =>
  z
    .string()
    .trim()
    .min(min)
    .max(max)
    .refine((s) => !/[\p{Cc}\p{Cf}\p{Co}\p{Cn}]/u.test(s), 'must not contain control characters')

/** Dateiname einer Mod: nur ein Name (keine Pfade, kein „..“), endet auf `.jar`. */
const jarFileName = z
  .string()
  .min(5)
  .max(128)
  .regex(/^[A-Za-z0-9][A-Za-z0-9 ._+()[\]{}'!,&~@#$%=-]*\.jar$/, 'must be a plain .jar file name')
  .refine((s) => !s.includes('..'), 'must be a plain .jar file name')

export const hostingModEntry = z
  .strictObject({
    name: shownText(1, 64),
    version: shownText(0, 64).default(''),
    file: jarFileName,
    size: z.number().int().min(1).max(HOSTING_CONTENT.maxStoreFile),
    required: z.boolean(),
    /** `host` = direkt vom Host (nicht geprüft), `manual` = nur Hinweis „musst du selbst besorgen“. */
    source: z.enum(['modrinth', 'curseforge', 'host', 'manual']),
    projectId: z.string().regex(/^[A-Za-z0-9]{1,32}$/).optional(),
    fileId: z.string().regex(/^[A-Za-z0-9]{1,32}$/).optional(),
    sha1: hex(40),
    sha512: hex(128).optional(),
    sha256: hex(64).optional(),
    /** CurseForge-Fingerprint (Murmur2). */
    fingerprint: z.number().int().min(0).max(0xffffffff).optional(),
  })
  .superRefine((m, ctx) => {
    const need = (ok: boolean, message: string) => {
      if (!ok) ctx.addIssue({ code: 'custom', message })
    }
    if (m.source === 'modrinth') {
      need(!!m.projectId && /^[A-Za-z0-9]{8}$/.test(m.projectId), 'modrinth mods need a projectId')
      need(!!m.fileId && /^[A-Za-z0-9]{8}$/.test(m.fileId), 'modrinth mods need a fileId (version id)')
      need(!!m.sha512, 'modrinth mods need sha512')
    } else if (m.source === 'curseforge') {
      need(!!m.projectId && /^[0-9]{1,10}$/.test(m.projectId), 'curseforge mods need a numeric projectId')
      need(!!m.fileId && /^[0-9]{1,10}$/.test(m.fileId), 'curseforge mods need a numeric fileId')
    } else {
      need(m.projectId === undefined && m.fileId === undefined, 'only store mods have projectId/fileId')
    }
    if (m.source === 'host') {
      need(!!m.sha256, 'host files need sha256')
      need(m.size <= HOSTING_CONTENT.maxHostFile, 'host files can be at most 64 MB')
    }
  })

export const hostingPackEntry = z.strictObject({
  name: shownText(1, 64),
  size: z.number().int().min(1).max(HOSTING_CONTENT.maxPack),
  sha1: hex(40),
  sha256: hex(64),
})

export const hostingContentBody = z
  .strictObject({
    mods: z.array(hostingModEntry).max(HOSTING_CONTENT.maxMods).default([]),
    pack: hostingPackEntry.nullable().default(null),
  })
  .superRefine((c, ctx) => {
    const seen = new Set<string>()
    let hostTotal = 0
    for (const m of c.mods) {
      if (seen.has(m.sha1)) ctx.addIssue({ code: 'custom', message: 'every mod may appear only once (sha1)' })
      seen.add(m.sha1)
      if (m.source === 'host') hostTotal += m.size
    }
    if (hostTotal > HOSTING_CONTENT.maxHostTotal) ctx.addIssue({ code: 'custom', message: 'host files can be at most 512 MB together' })
  })

export type HostingContentInput = z.output<typeof hostingContentBody>

// ---------------------------------------------------------------- Push (§33)

export const pushDeviceIdSchema = z.string().regex(DEVICE_ID, 'invalid device id')

const b64url = (min: number, max: number) => z.string().min(min).max(max).regex(/^[A-Za-z0-9_-]+={0,2}$/, 'must be base64url')

const pushKeys = z.strictObject({
  /** P-256-Schlüssel des Geräts (65 Byte unkomprimiert, base64url ≈ 87 Zeichen). */
  p256dh: b64url(80, 96),
  /** Auth-Geheimnis (16 Byte, base64url ≈ 22 Zeichen). */
  auth: b64url(20, 26),
})

const pushCategoriesPatch = z.strictObject(
  Object.fromEntries(PUSH_CATEGORIES.map((c) => [c, z.boolean().optional()])) as Record<(typeof PUSH_CATEGORIES)[number], z.ZodOptional<z.ZodBoolean>>,
)

const pushEndpoint = z.string().min(12).max(MAX_ENDPOINT_LENGTH).regex(/^https:\/\//, 'must be an https URL')
const deviceName = plainText(64)
const appVersion = z.string().regex(/^[0-9A-Za-z.+_-]{1,32}$/, 'invalid app version')
const pushLocale = z.string().regex(/^[A-Za-z]{2,3}(?:[-_][A-Za-z0-9]{2,8}){0,2}$/, 'must be a locale like en, de-DE, es-419').max(20)

export const pushDeviceBody = z
  .strictObject({
    platform: z.enum(['android', 'ios']),
    kind: z.enum(['unifiedpush', 'poll']),
    endpoint: pushEndpoint.optional(),
    keys: pushKeys.optional(),
    deviceName,
    appVersion,
    locale: pushLocale,
    categories: pushCategoriesPatch.optional(),
    preview: z.boolean().optional(),
    pushWhilePlaying: z.boolean().optional(),
  })
  .superRefine((b, ctx) => {
    if (b.kind === 'unifiedpush' && (!b.endpoint || !b.keys)) ctx.addIssue({ code: 'custom', message: 'unifiedpush needs endpoint and keys' })
    if (b.kind === 'poll' && (b.endpoint !== undefined || b.keys !== undefined)) ctx.addIssue({ code: 'custom', message: 'poll devices have no endpoint or keys' })
  })

export const pushDevicePatch = z
  .strictObject({
    endpoint: pushEndpoint.optional(),
    keys: pushKeys.optional(),
    deviceName: deviceName.optional(),
    appVersion: appVersion.optional(),
    locale: pushLocale.optional(),
    categories: pushCategoriesPatch.optional(),
    preview: z.boolean().optional(),
    pushWhilePlaying: z.boolean().optional(),
  })
  .refine((b) => (b.endpoint === undefined) === (b.keys === undefined), 'endpoint and keys go together')
  .refine((b) => Object.keys(b).length > 0, 'nothing to change')

export const pushPendingQuery = z.strictObject({
  device: pushDeviceIdSchema,
  since: z.string().regex(/^\d{1,15}$/, 'must be the cursor from the last response').default('0').transform(Number),
  limit: z.coerce.number().int().min(1).max(100).default(50),
})

// ---------------------------------------------------------------- Halloween 2026 (§36)

/** `PUT /v1/me/halloween/effects`: dürfen andere TRS-Spieler meine Spuk-Effekte sehen? */
export const halloweenEffectsBody = z.strictObject({ hits: z.boolean(), trail: z.boolean() })

// ---------------------------------------------------------------- Weihnachten 2026 (§45)

/** `POST /v1/me/christmas/presents`: Teil an einen Freund verschenken. */
export const christmasPresentBody = z.strictObject({
  to: uuidSchema,
  kind: z.enum(['sticker', 'emote', 'cape']),
  item: z.string().min(1).max(48),
  paper: z.number().int().min(0).max(2),
})
