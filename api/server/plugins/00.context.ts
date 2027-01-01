import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { grantPendingRewards } from '../lib/achievements'
import { rotateAttachmentKeys, sweepOrphanFiles, sweepPendingAttachments } from '../lib/attachments'
import { sweepExpired } from '../lib/auth'
import { snapshotCreatorActivity } from '../lib/creator-stats'
import { snapshotPartnerActivity } from '../lib/partner-stats'
import { loadBuiltinCosmetics, loadBuiltins } from '../lib/builtin'
import { seedBuiltins, type BuiltinCape } from '../lib/capes'
import { syncAllCreatorPets } from '../lib/creator-pet'
import { seedBuiltinCosmetics, seedEmotes, type AnyBuiltinCosmetic } from '../lib/cosmetics'
import { sha256Hex } from '../lib/ids'
import { deliverUnopenedPresents, grantPendingChristmasRewards } from '../lib/christmas'
import { artKey, grantPendingHalloweenRewards } from '../lib/halloween'
import { CHRISTMAS_BADGE_IDS, CHRISTMAS_STICKER_IDS } from '../../shared/christmas'
import { BADGE_IDS, STICKER_IDS } from '../../shared/halloween'
import { loadPrivateCapes, loadPrivateCosmetics, loadPrivateTemplates, mergeBuiltins, privateAssetsAvailable } from '../lib/private-assets'
import { ConfigError, loadConfig, type Config } from '../lib/config'
import { createContext, setContext, setReady } from '../lib/context'
import { rotateMessageKeys, sweepTyping } from '../lib/chat'
import { openDb } from '../lib/db'
import { setPitchBundleLoader } from '../lib/pitch-http'
import { sweepApplications } from '../lib/applications'
import { rotateApplicationKeys, sweepApplicationFiles } from '../lib/application-chat'
import { seedCircuits, sweepCircuitSubmissions } from '../lib/circuits'
import { sweepHosting } from '../lib/hosting'
import { sweepCraftingDns } from '../lib/craftinghosting'
import { pingPartnerServers, SERVER_PING_INTERVAL_MS } from '../lib/partner-servers'
import { processDeliveries } from '../lib/partner-webhooks'
import { sweepWpshare, sweepWpshareSessions } from '../lib/waypoint-share'
import { setWebpWasmLoader } from '../lib/images'
import { sweepIssues, sweepOrphanIssueFiles } from '../lib/issues'
import { rotateReportKeys, sweepModeration } from '../lib/moderation'
import { sweepExpiredPacks, sweepOrphanPackFiles } from '../lib/packs'
import { pushEndedLooks } from '../lib/liveevents'
import { budgetPerTick, processOutbox, recoverOutbox, sweepOutbox } from '../lib/mail/outbox'
import { sweepSubscribers } from '../lib/mail/subscribers'
import { flushTeam } from '../lib/mail/team-notify'
import { sweepPush } from '../lib/push'
import { sweepExpiredShares, sweepOrphanShareFiles } from '../lib/shares'
import { sweepRemote } from '../lib/remote'
import { createMojangClient } from '../lib/mojang'
import { afterPresenceChange } from '../lib/playerevents'
import { mergeTemplates, parseTemplates } from '../lib/templates'

/** Startet die App: Konfiguration prüfen, DB öffnen + migrieren, Katalog einspielen, Aufräum-Timer. */
export default defineNitroPlugin((nitroApp) => {
  let config: Config
  try {
    config = loadConfig(process.env)
  } catch (err) {
    if (err instanceof ConfigError) {
      console.error(`[trs-api] ${err.message}`)
      process.exit(1)
    }
    throw err
  }
  const capeDir = join(config.dataDir, 'capes')
  const cosmeticDir = join(config.dataDir, 'cosmetics')
  const applicationFileDir = join(config.dataDir, 'application-files')
  mkdirSync(capeDir, { recursive: true })
  mkdirSync(cosmeticDir, { recursive: true })
  mkdirSync(applicationFileDir, { recursive: true })
  const db = openDb(join(config.dataDir, 'trs.db'))
  const mojang = createMojangClient(config.mojangSessionUrl, fetch, config.mojangApiUrl)
  const ctx = createContext({ config, db, mojang, capeDir, cosmeticDir, applicationFileDir })
  mkdirSync(join(ctx.chatDir, 'evidence'), { recursive: true })
  setContext(ctx)
  if (!config.microsoft) console.warn('[trs-api] MS_CLIENT_ID/MS_CLIENT_SECRET not set – website sign-in with Microsoft is disabled')
  if (!config.hosting) console.warn('[trs-api] RELAY_SECRET/RELAY_HOST not set – world hosting is disabled (503 hosting_unavailable)')
  if (!config.mail) console.warn('[trs-api] SMTP_HOST not set – e-mail (newsletter, confirmations, team notifications) is disabled (503 mail_unavailable)')
  else {
    if (!config.mail.system.user) console.warn('[trs-api] SMTP_USER/SMTP_PASS not set – system mails (no-reply) are sent without SMTP authentication')
    if (config.mail.newsletter.shared) console.warn('[trs-api] NEWSLETTER_SMTP_USER/NEWSLETTER_SMTP_PASS not set – newsletter campaigns are sent from the system account')
  }
  if (!config.vapid) console.warn('[trs-api] VAPID_* not set – UnifiedPush for the apps is disabled (poll devices still work, §33)')
  // Mails, deren Versand ein Neustart unterbrochen hat: nicht erneut senden (kein Doppelversand).
  const interrupted = recoverOutbox(ctx)
  if (interrupted > 0) console.warn(`[trs-api] mail outbox: ${interrupted} interrupted mails marked as failed (not resent)`)
  if (config.chatKeys.derived) {
    console.warn('[trs-api] CHAT_KEYS is not set – chat encryption key is derived from SECRET_KEY (see API.md §18.9)')
  }

  const toBuffer = (v: unknown): Buffer | null =>
    v == null ? null : Buffer.isBuffer(v) ? v : v instanceof Uint8Array ? Buffer.from(v) : typeof v === 'string' ? Buffer.from(v) : null
  const assets = (base: string) => {
    const storage = useStorage(`assets:${base}`)
    return {
      json: async (name: string) => JSON.parse(toBuffer(await storage.getItemRaw(name))?.toString('utf8') ?? 'null') as unknown,
      file: async (name: string) => toBuffer(await storage.getItemRaw(name)),
    }
  }
  const capeAssets = assets('capes')
  const cosmeticAssets = assets('cosmetics')
  const circuitAssets = assets('circuits')
  // Halloween 2026 (§36): Sticker- und Abzeichen-Bilder (vom Generator, scripts/generate-halloween.mjs).
  const halloweenAssets = assets('halloween')
  const christmasAssets = assets('christmas')
  // WebP-Dekoder (libwebp als Wasm) aus den Server-Assets – im Bundle, ohne node_modules-Pfade.
  const codecAssets = assets('codecs')
  setWebpWasmLoader(async () => {
    const wasm = await codecAssets.file('webp_dec.wasm')
    if (!wasm) throw new Error('webp_dec.wasm missing in server assets')
    return wasm
  })
  // Pitch-Präsentation (§38): Server-Asset `pitch` (assets/pitch, scripts/pitch-import.mjs) – nur über geheime Links.
  // Schlüssel kommen als `assets:app.js` (Trenner `:`), daraus wird der relative Pfad `assets/app.js`.
  setPitchBundleLoader(async () => {
    const storage = useStorage('assets:pitch')
    const files = new Map<string, Buffer>()
    for (const key of await storage.getKeys()) {
      const data = toBuffer(await storage.getItemRaw(key))
      if (data) files.set(key.split(':').join('/'), data)
    }
    if (!files.has('index.html')) console.warn('[trs-api] assets/pitch/index.html missing – pitch links show 404')
    return files
  })

  const warn = (message: string) => console.warn(`[trs-api] ${message}`)
  // Fehlender privater Ordner: eine Warnung, öffentliche Teile laufen weiter. Ein Wurf hier darf den Start nicht beenden.
  let privateReady = false
  try {
    privateReady = privateAssetsAvailable(config.privateAssetsDir, warn)
  } catch {
    warn('private assets failed to load – private built-ins skipped')
  }

  async function start(): Promise<void> {
    // Ohne öffentlichen Katalog nichts einspielen – sonst würden die vorhandenen Zeilen ausgemustert,
    // nur weil die privaten Teile da sind. Ein leerer Katalog zählt genauso als „unverändert“.
    const capeRaw = await capeAssets.json('catalog.json')
    let capes: BuiltinCape[] = []
    if (capeRaw == null) console.warn('[trs-api] assets/capes/catalog.json not found – built-in capes unchanged')
    else {
      const publicCapes = await loadBuiltins(async () => capeRaw, capeAssets.file)
      if (publicCapes.length === 0) console.warn('[trs-api] assets/capes/catalog.json not found – built-in capes unchanged')
      else {
        let priv = { loaded: [] as { item: BuiltinCape, at: number | null }[], reserved: [] as number[] }
        if (privateReady) {
          try {
            priv = loadPrivateCapes(config.privateAssetsDir, warn)
          } catch {
            warn('private capes failed to load – private capes skipped')
          }
        }
        capes = mergeBuiltins(publicCapes, priv.loaded, priv.reserved, warn)
        seedBuiltins(ctx, capes)
      }
    }

    seedEmotes(ctx)
    const templates = await cosmeticAssets.json('templates.json')
    let cosmetics = 0
    if (templates === null) {
      console.warn('[trs-api] assets/cosmetics/templates.json not found – cosmetics disabled, built-ins unchanged')
    } else {
      ctx.templates = parseTemplates(templates)
      if (privateReady) {
        try {
          ctx.templates = mergeTemplates(ctx.templates, loadPrivateTemplates(config.privateAssetsDir, warn), warn)
        } catch {
          warn('private templates failed to load – private templates skipped')
        }
      }
      const cosmeticRaw = await cosmeticAssets.json('catalog.json')
      if (cosmeticRaw == null) console.warn('[trs-api] assets/cosmetics/catalog.json not found – built-in cosmetics unchanged')
      else {
        const list = await loadBuiltinCosmetics(async () => cosmeticRaw, cosmeticAssets.file)
        if (list.length === 0) console.warn('[trs-api] assets/cosmetics/catalog.json not found – built-in cosmetics unchanged')
        else {
          let priv = { loaded: [] as { item: AnyBuiltinCosmetic, at: number | null }[], reserved: [] as number[] }
          if (privateReady) {
            try {
              priv = loadPrivateCosmetics(config.privateAssetsDir, ctx, warn)
            } catch {
              warn('private cosmetics failed to load – private cosmetics skipped')
            }
          }
          const merged = mergeBuiltins(list, priv.loaded, priv.reserved, warn)
          seedBuiltinCosmetics(ctx, merged)
          cosmetics = merged.length
        }
      }
    }
    // Schaltungs-Bibliothek (§25): mitgelieferte Schaltungen einspielen (nur fehlende bzw. unveränderte Seed-Einträge).
    const circuitOrder = await circuitAssets.json('index.json').catch(() => null)
    let circuits = 0
    if (!circuitOrder || typeof circuitOrder !== 'object' || !Array.isArray((circuitOrder as { circuits?: unknown }).circuits)) {
      console.warn('[trs-api] assets/circuits/index.json not found – circuit library unchanged')
    } else {
      const order = ((circuitOrder as { circuits: unknown[] }).circuits).filter((x): x is string => typeof x === 'string' && /^[a-z0-9_]{1,48}$/.test(x))
      const files = new Map<string, unknown>()
      for (const id of order) files.set(id, await circuitAssets.json(`${id}.json`).catch(() => undefined))
      const r = seedCircuits(ctx, { order, files })
      if (r.invalid.length) console.warn(`[trs-api] invalid built-in circuits skipped: ${r.invalid.join(', ')}`)
      circuits = r.inserted + r.updated + r.skipped
    }
    // Halloween 2026 (§36): Bilder laden, Kürbisjäger-Umhang nachreichen (falls er beim 13. Fund fehlte).
    for (const [kind, ids] of [['stickers', STICKER_IDS], ['badges', BADGE_IDS]] as const) {
      for (const id of ids) {
        const key = artKey(kind, id)
        const png = await halloweenAssets.file(key)
        if (png) ctx.halloweenArt.set(key, { png, sha256: sha256Hex(png) })
        else warn(`assets/halloween/${key} not found`)
      }
    }
    for (const [kind, ids] of [['stickers', CHRISTMAS_STICKER_IDS], ['badges', CHRISTMAS_BADGE_IDS]] as const) {
      for (const id of ids) {
        const key = artKey(kind, id)
        const png = await christmasAssets.file(key)
        if (png) ctx.halloweenArt.set(key, { png, sha256: sha256Hex(png) })
        else warn(`assets/christmas/${key} not found`)
      }
    }
    const advent = grantPendingChristmasRewards(ctx)
    if (advent > 0) console.info(`[trs-api] granted ${advent} pending christmas rewards`)
    const hunters = grantPendingHalloweenRewards(ctx)
    if (hunters > 0) console.info(`[trs-api] granted ${hunters} pending halloween hunter capes`)
    // Erfolge (§31): Belohnungen nachreichen, deren Teil es jetzt gibt (z. B. neu im Katalog).
    const rewards = grantPendingRewards(ctx)
    if (rewards > 0) console.info(`[trs-api] granted ${rewards} pending achievement rewards`)
    // Creator-Pinguine (Winter 2026): Zuteilungen nach Fans abgleichen (z. B. erstmals mit geladenem Pinguin).
    syncAllCreatorPets(ctx)
    console.info(
      `[trs-api] ready – ${circuits} built-in circuits, ${capes.length} built-in capes, ${ctx.templates.list.length} templates, ${cosmetics} built-in cosmetics, data in ${config.dataDir}`,
    )
  }
  setReady(
    start().catch((err) => {
      console.error('[trs-api] failed to load built-in capes/cosmetics', err)
      process.exit(1)
    }),
  )

  let rotating = false
  const every = (ms: number, fn: () => void) => {
    const t = setInterval(() => {
      try {
        fn()
      } catch (err) {
        console.error('[trs-api] background task failed', err)
      }
    }, ms)
    t.unref()
    return t
  }
  // Mail-Warteschlange: alle 5 s ein gedrosselter Durchgang (MAIL_RATE_PER_MIN), geplante Kampagnen starten.
  const MAIL_TICK_MS = 5000
  let mailTick: Promise<unknown> | null = null
  let dnsTick: Promise<unknown> | null = null
  let partnerPing: Promise<unknown> | null = null
  let partnerHooks: Promise<unknown> | null = null
  let lookCheck = ctx.now()
  const timers = [
    // Event-Look und Geschenke
    every(60_000, () => {
      const since = lookCheck
      lookCheck = ctx.now()
      pushEndedLooks(ctx, since)
      const late = deliverUnopenedPresents(ctx)
      if (late > 0) console.info(`[trs-api] delivered ${late} unopened christmas presents`)
    }),
    // Partner-Server (§44.3): Status-Ping (5 s Zeitlimit, SSRF-Schutz) alle 5 min.
    every(SERVER_PING_INTERVAL_MS, () => {
      if (partnerPing) return
      partnerPing = pingPartnerServers(ctx)
        .catch((err) => console.error('[trs-api] partner server ping failed', err))
        .finally(() => {
          partnerPing = null
        })
    }),
    // Partner-Webhooks (§44.6): fällige Zustellungen und Wiederholungen.
    every(15_000, () => {
      if (partnerHooks) return
      partnerHooks = processDeliveries(ctx)
        .catch((err) => console.error('[trs-api] partner webhooks failed', err))
        .finally(() => {
          partnerHooks = null
        })
    }),
    // CraftingHosting: SRV-Einträge an den Zustand anpassen (schlafend → TRS Wake, laufend → Node).
    every(60_000, () => {
      if (dnsTick) return
      dnsTick = sweepCraftingDns(ctx)
        .catch((err) => console.error('[trs-api] CraftingHosting DNS sweep failed', err))
        .finally(() => {
          dnsTick = null
        })
    }),
    every(MAIL_TICK_MS, () => {
      if (mailTick) return
      mailTick = processOutbox(ctx, budgetPerTick(ctx, MAIL_TICK_MS))
        .catch((err) => console.error('[trs-api] mail outbox failed', err))
        .finally(() => {
          mailTick = null
        })
    }),
    // Team-Benachrichtigungen: gebündelte Ereignisse nach Ablauf der 5 Minuten verschicken.
    every(60_000, () => {
      flushTeam(ctx)
    }),
    // Abgelaufene Präsenz → Freunde bekommen „offline“, Beobachter ggf. „Abzeichen aus“.
    every(30_000, () => {
      for (const { uuid, wasInGame } of ctx.presence.sweepChanges()) afterPresenceChange(ctx, uuid, true, wasInGame)
    }),
    every(60_000, () => ctx.limiter.sweep()),
    every(10 * 60_000, () => {
      sweepExpired(ctx)
      sweepExpiredShares(ctx)
      sweepExpiredPacks(ctx)
      // Issues (§28): lose Bilder, gelöschte Issues nach 90 Tagen, Tagesprotokoll.
      sweepIssues(ctx)
      // Erfolge (§31): nachgereichte Belohnungen (billig: nur offene Freischaltungen mit vorhandenem Teil).
      grantPendingRewards(ctx)
      // Fernbedienung (§34): abgelaufene Kopplungs-Codes, alte Befehle.
      sweepRemote(ctx)
      // Creator-Pinguine: Änderungen abseits von creators.ts (z. B. ein Fan hat sein Konto gelöscht).
      syncAllCreatorPets(ctx)
      // Creator-Statistik (§35.14): heutige Fan-Aktivität je Creator festhalten (Tagesverlauf).
      snapshotCreatorActivity(ctx)
      // Partner-Statistik: heutige Unterstützer-Aktivität je Partner (Tagesverlauf).
      snapshotPartnerActivity(ctx)
    }),
    // Chat: Tipp-Status, Wiederaufnahme-Puffer, Spam-Bremse, nicht verwendete Bilder.
    // Welt-Hosting: Räume ohne Herzschlag schließen.
    every(15_000, () => {
      sweepTyping(ctx)
      ctx.events.sweep()
      sweepHosting(ctx)
      // Live-Wegpunkte (§41): Sitzungen ohne Herzschlag (3 min) beenden → Freunde bekommen neue Peers.
      sweepWpshareSessions(ctx)
      // Push (§33): abgelaufene Abruf-Einträge, alte Stream-Vermerke.
      sweepPush(ctx)
    }),
    every(5 * 60_000, () => {
      ctx.spam.sweep()
      sweepPendingAttachments(ctx)
      sweepApplicationFiles(ctx)
    }),
    // Aufbewahrung der Meldungen + verwaiste Dateien.
    every(6 * 60 * 60_000, () => {
      sweepModeration(ctx)
      sweepOrphanFiles(ctx)
      // Bewerbungen: Löschfristen (§24.3).
      sweepApplications(ctx)
      sweepApplicationFiles(ctx)
      sweepOrphanShareFiles(ctx)
      sweepOrphanPackFiles(ctx)
      sweepOrphanIssueFiles(ctx)
      // Schaltungs-Einreichungen: Löschfrist nach der Entscheidung (§25.5).
      sweepCircuitSubmissions(ctx)
      // Mail (§40): erledigte Warteschlangen-Zeilen nach 30 Tagen, unbestätigte/abgemeldete Adressen.
      sweepOutbox(ctx)
      sweepSubscribers(ctx)
      // Live-Wegpunkte (§41): geteilte Listen, die 180 Tage nicht geändert wurden.
      sweepWpshare(ctx)
    }),
    // Schlüsseltausch: alte Chat-Daten nach und nach mit dem aktiven Schlüssel neu verschlüsseln.
    every(60_000, () => {
      const n = rotateMessageKeys(ctx, 500) + rotateReportKeys(ctx, 200) + rotateAttachmentKeys(ctx, 20) + rotateApplicationKeys(ctx, 20)
      if (n > 0) console.info(`[trs-api] chat key rotation: re-encrypted ${n} items`)
      else if (rotating) console.info('[trs-api] chat key rotation done')
      rotating = n > 0
    }),
  ]

  nitroApp.hooks.hook('close', () => {
    for (const t of timers) clearInterval(t)
    ctx.push.stop()
    ctx.mail.close()
    db.close()
  })
})
