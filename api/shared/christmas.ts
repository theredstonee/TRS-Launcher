import type { Lang3 } from './halloween'

export const CHRISTMAS_EVENT = 'christmas'
export const CHRISTMAS_REWARD = 'christmas2026'

// Zeitraum Europe/Berlin
export const CHRISTMAS_START_MS = Date.UTC(2026, 10, 30, 23, 0, 0)
export const CHRISTMAS_END_MS = Date.UTC(2027, 0, 6, 23, 0, 0)
export const CHRISTMAS_CATCHUP_END_MS = Date.UTC(2027, 0, 13, 23, 0, 0)
export const NEWYEAR_START_MS = Date.UTC(2026, 11, 31, 23, 0, 0)
export const NEWYEAR_END_MS = NEWYEAR_START_MS + 30 * 60_000
export const CHRISTMAS_END_ISO = new Date(CHRISTMAS_END_MS).toISOString()
export const CHRISTMAS_CATCHUP_END_ISO = new Date(CHRISTMAS_CATCHUP_END_MS).toISOString()
export const NEWYEAR_ISO = new Date(NEWYEAR_START_MS).toISOString()
export const UNWRAP_FROM_DAY = '2026-12-24'
export const DOOR_TOTAL = 24
export const PAPER_COUNT = 3

/** Beginn des Berliner Tags der Tür `n` (Dezember, immer MEZ). */
export function doorOpensAt(n: number): number {
  return Date.UTC(2026, 11, n, -1, 0, 0)
}

/** Nummer der Tür von heute (0 vor dem 1. Dezember, höchstens 24). */
export function todayDoor(ms: number): number {
  if (ms < doorOpensAt(1)) return 0
  return Math.min(DOOR_TOTAL, Math.floor((ms - doorOpensAt(1)) / 86_400_000) + 1)
}

export type RewardKind = 'sticker' | 'emote' | 'cape' | 'badge' | 'cosmetic'

export interface DoorDef {
  door: number
  kind: RewardKind
  id: string
  name: Lang3
  big: boolean
}

const d = (
  door: number, kind: RewardKind, id: string, de: string, en: string, es: string, big = false,
): DoorDef => ({ door, kind, id, name: { de, en, es }, big })

export const DOORS: readonly DoorDef[] = [
  d(1, 'sticker', 'xmas_snowball', 'Schneeball', 'Snowball', 'Bola de nieve'),
  d(2, 'cape', 'xmas_fir_green', 'Tannengrün', 'Fir Green', 'Verde abeto'),
  d(3, 'emote', 'bell_jingle', 'Glöckchen', 'Jingle Bell', 'Cascabel'),
  d(4, 'sticker', 'xmas_cinnamon_star', 'Zimtstern', 'Cinnamon Star', 'Estrella de canela'),
  d(5, 'cape', 'xmas_berry_red', 'Beerenrot', 'Berry Red', 'Rojo baya'),
  d(6, 'badge', 'bootfiller', 'Stiefelfüller', 'Boot Filler', 'Bota rellena'),
  d(7, 'sticker', 'xmas_icicle', 'Eiszapfen', 'Icicle', 'Carámbano'),
  d(8, 'emote', 'cookie_bake', 'Plätzchen backen', 'Baking Cookies', 'Hornear galletas'),
  d(9, 'cape', 'xmas_gingerbread', 'Lebkuchen', 'Gingerbread', 'Pan de jengibre'),
  d(10, 'sticker', 'xmas_candlelight', 'Kerzenschein', 'Candlelight', 'Luz de vela'),
  d(11, 'cosmetic', 'snow_cloud', 'Schneewolke', 'Snow Cloud', 'Nube de nieve'),
  d(12, 'cape', 'xmas_lights', 'Lichterkette', 'String Lights', 'Guirnalda de luces', true),
  d(13, 'sticker', 'xmas_punch', 'Kinderpunsch', 'Kids’ Punch', 'Ponche infantil'),
  d(14, 'emote', 'sled_ride', 'Schlittenfahrt', 'Sleigh Ride', 'Paseo en trineo'),
  d(15, 'cape', 'xmas_moon_silver', 'Mondsilber', 'Moon Silver', 'Plata lunar'),
  d(16, 'sticker', 'xmas_reindeer', 'Rentier', 'Reindeer', 'Reno'),
  d(17, 'badge', 'adventfan', 'Adventsfan', 'Advent Fan', 'Fan del Adviento'),
  d(18, 'emote', 'snow_angel', 'Schneeengel', 'Snow Angel', 'Ángel de nieve'),
  d(19, 'cape', 'xmas_gold_shine', 'Goldglanz', 'Golden Shine', 'Brillo dorado'),
  d(20, 'sticker', 'xmas_penguin_hat', 'Pinguin mit Mütze', 'Penguin with Hat', 'Pingüino con gorro'),
  d(21, 'emote', 'shooting_star', 'Sternschnuppe', 'Shooting Star', 'Estrella fugaz'),
  d(22, 'cosmetic', 'penguin_scarf', 'Pinguin-Schal', 'Penguin Scarf', 'Bufanda de pingüino'),
  d(23, 'sticker', 'xmas_almost_there', 'Fast da', 'Almost There', 'Casi listo'),
  d(24, 'cape', 'xmas_eve', 'Heiligabend', 'Christmas Eve', 'Nochebuena', true),
]

export const CHRISTMAS_STICKERS = DOORS.filter((x) => x.kind === 'sticker').map((x) => ({ id: x.id, name: x.name }))
export const CHRISTMAS_STICKER_IDS: readonly string[] = CHRISTMAS_STICKERS.map((s) => s.id)
export const CHRISTMAS_EMOTES = DOORS.filter((x) => x.kind === 'emote').map((x) => ({ id: x.id, name: x.name }))
export const CHRISTMAS_EMOTE_IDS: readonly string[] = CHRISTMAS_EMOTES.map((e) => e.id)
export const CHRISTMAS_COLOR_CAPES = DOORS.filter((x) => x.kind === 'cape' && !x.big)
export const CHRISTMAS_COLOR_CAPE_IDS: readonly string[] = CHRISTMAS_COLOR_CAPES.map((c) => c.id)

export const STAR_CAPE = { id: 'xmas_star_bearer', name: { de: 'Sternenträger', en: 'Star Bearer', es: 'Portador de estrellas' } } as const

export const CHRISTMAS_BADGES = {
  christmas2026: { icon: 'xbadge', name: { de: 'Weihnachten 2026', en: 'Christmas 2026', es: 'Navidad 2026' } },
  newyear2026: { icon: 'xnewyear', name: { de: 'Dabei 2026', en: 'There in 2026', es: 'Presente en 2026' } },
  gifthunter: { icon: 'xgift', name: { de: 'Geschenkejäger', en: 'Gift Hunter', es: 'Cazador de regalos' } },
  adventfan: { icon: 'xcandle', name: { de: 'Adventsfan', en: 'Advent Fan', es: 'Fan del Adviento' } },
  bootfiller: { icon: 'xboot', name: { de: 'Stiefelfüller', en: 'Boot Filler', es: 'Bota rellena' } },
} as const satisfies Record<string, { icon: string, name: Lang3 }>
export type ChristmasBadgeId = keyof typeof CHRISTMAS_BADGES
export const CHRISTMAS_BADGE_IDS = Object.keys(CHRISTMAS_BADGES) as ChristmasBadgeId[]

export function isChristmasBadge(id: string): id is ChristmasBadgeId {
  return Object.prototype.hasOwnProperty.call(CHRISTMAS_BADGES, id)
}

export function isChristmasSticker(id: string): boolean {
  return CHRISTMAS_STICKER_IDS.includes(id)
}

export function doorDef(n: number): DoorDef | undefined {
  return DOORS[n - 1]
}

export type GiftPlace = 'web' | 'launcher' | 'client'

export interface GiftDef {
  id: string
  place: GiftPlace
  hint: Lang3
}

const g = (id: string, place: GiftPlace, de: string, en: string, es: string): GiftDef => ({ id, place, hint: { de, en, es } })

export const GIFTS: readonly GiftDef[] = [
  g('gift-web-1', 'web',
    'Auf der Startseite hängt ein Paket an der Lichterkette. Du siehst es nur, wenn du lange genug wartest.',
    'On the home page a parcel hangs from the string of lights. You only see it if you wait long enough.',
    'En la portada cuelga un paquete de la guirnalda. Solo lo ves si esperas lo suficiente.'),
  g('gift-web-2', 'web',
    'Das Impressum ist langweilig, die Fußzeile nicht.',
    'The imprint is boring, the footer is not.',
    'El aviso legal es aburrido, el pie de página no.'),
  g('gift-web-3', 'web',
    'Ein Creator-Profil trägt ein Geschenk im Hintergrund.',
    'A creator profile carries a gift in the background.',
    'Un perfil de creador lleva un regalo al fondo.'),
  g('gift-web-4', 'web',
    'Die Suche in der Schaltungs-Bibliothek mag es leer.',
    'The circuit library search likes it empty.',
    'Al buscador de la biblioteca de circuitos le gusta vacío.'),
  g('gift-launcher-1', 'launcher',
    'Das Dorf hat ein Fenster, das nie ausgeht.',
    'The village has a window that never goes dark.',
    'El pueblo tiene una ventana que nunca se apaga.'),
  g('gift-launcher-2', 'launcher',
    'Eine Instanz-Karte hat ein Paket, das nur im Dunkeln glänzt.',
    'An instance card has a parcel that only shines in the dark.',
    'Una tarjeta de instancia tiene un paquete que solo brilla en la oscuridad.'),
  g('gift-launcher-3', 'launcher',
    'Unter dem Umhang-Podest liegt etwas.',
    'Something lies under the cape pedestal.',
    'Algo yace bajo el pedestal de la capa.'),
  g('gift-launcher-4', 'launcher',
    'Der Schalter für den Event-Look versteckt etwas.',
    'The switch for the event look hides something.',
    'El interruptor del aspecto del evento esconde algo.'),
  g('gift-client-1', 'client',
    'Ein Schlitten fährt alle paar Minuten durchs Titelbild.',
    'A sleigh crosses the title screen every few minutes.',
    'Un trineo cruza la pantalla de título cada pocos minutos.'),
  g('gift-client-2', 'client',
    'In den Optionen friert etwas fest.',
    'Something is frozen stiff in the options.',
    'Algo se congela en las opciones.'),
  g('gift-client-3', 'client',
    'Bei 100 % den Stern anklicken.',
    'Click the star at 100 %.',
    'Haz clic en la estrella al 100 %.'),
  g('gift-client-4', 'client',
    'Die Server-Liste hat einen Gast mit roter Mütze.',
    'The server list has a guest with a red hat.',
    'La lista de servidores tiene un invitado con gorro rojo.'),
]
export const GIFT_IDS: readonly string[] = GIFTS.map((x) => x.id)
export const GIFT_TOTAL = GIFTS.length

export function isGiftId(id: string): boolean {
  return GIFT_IDS.includes(id)
}

export function christmasRewardName(kind: RewardKind, id: string): Lang3 | null {
  if (kind === 'cape' && id === STAR_CAPE.id) return STAR_CAPE.name
  if (kind === 'badge') return isChristmasBadge(id) ? CHRISTMAS_BADGES[id].name : null
  return DOORS.find((x) => x.kind === kind && x.id === id)?.name ?? null
}

export const PRESENT_KINDS = ['sticker', 'emote', 'cape'] as const
export type PresentKind = (typeof PRESENT_KINDS)[number]

export function isTransferable(kind: string, id: string): boolean {
  if (kind === 'sticker') return CHRISTMAS_STICKER_IDS.includes(id)
  if (kind === 'emote') return CHRISTMAS_EMOTE_IDS.includes(id)
  if (kind === 'cape') return CHRISTMAS_COLOR_CAPE_IDS.includes(id)
  return false
}
