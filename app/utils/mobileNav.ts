import type { PlatformCapabilities } from '~/types'
import type { IconName } from './icons'
import type { MessageKey } from './i18n'

/** Handy-Navigation: vier Bereiche unten in der Tab-Leiste, der Rest im Sheet „Mehr“. */
export interface MobileNavItem {
  /** Ziel-Seite; ohne `to` löst `action` etwas aus (Dialog, Suche, Hilfe). */
  to?: string
  action?: 'settings' | 'search' | 'create' | 'import' | 'docs'
  label: MessageKey
  icon: IconName
  /** Bild statt Symbol (z. B. Partner-Logo). */
  image?: string
  /** Nur zeigen, wenn diese Fähigkeit da ist. */
  needs?: 'clips' | 'gameLaunch' | 'gameEngine'
  /** Nur zeigen, solange dieses Event läuft. */
  event?: string
}

export const mobileTabs: MobileNavItem[] = [
  { to: '/', label: 'nav.home', icon: 'home' },
  { to: '/instances', label: 'nav.library', icon: 'library' },
  { to: '/browse', label: 'nav.discover', icon: 'compass' },
  { to: '/social', label: 'nav.social', icon: 'chat' },
]

const moreAll: MobileNavItem[] = [
  { to: '/advent', label: 'nav.advent', icon: 'gift', event: 'christmas' },
  { to: '/skins', label: 'nav.skins', icon: 'skins' },
  { to: '/minigames', label: 'nav.minigames', icon: 'gamepad' },
  { to: '/screenshots', label: 'nav.screenshots', icon: 'screenshots' },
  { to: '/achievements', label: 'nav.achievements', icon: 'trophy' },
  { to: '/creator', label: 'nav.creator', icon: 'star' },
  { to: '/presets', label: 'nav.presets', icon: 'presets' },
  { to: '/servers', label: 'nav.servers', icon: 'server' },
  { to: '/hosting', label: 'nav.hosting', icon: 'server', image: '/partners/craftinghosting.png' },
  { to: '/clips', label: 'nav.clips', icon: 'clips', needs: 'clips' },
  // Touch-Steuerung fürs Spiel am Handy und die Fernbedienung des PCs.
  { to: '/controls', label: 'nav.controls', icon: 'touch', needs: 'gameEngine' },
  { to: '/pc', label: 'nav.pc', icon: 'monitor' },
  { to: '/accounts', label: 'mobile.accounts', icon: 'user' },
  { action: 'settings', label: 'nav.settings', icon: 'gear' },
  { action: 'create', label: 'nav.newInstance', icon: 'plus' },
  { action: 'import', label: 'mobile.import', icon: 'import' },
  { action: 'search', label: 'common.actions.search', icon: 'search' },
  { action: 'docs', label: 'mobile.help', icon: 'help' },
]

/** Einträge im Sheet „Mehr“ – ohne das, was dieses Gerät nicht kann. Der Team-Bereich bleibt Desktop-only. */
export function mobileMoreItems(caps: Pick<PlatformCapabilities, 'clips' | 'gameLaunch' | 'gameEngine'>, events: readonly string[] = []): MobileNavItem[] {
  return moreAll.filter((item) => (!item.needs || caps[item.needs]) && (!item.event || events.includes(item.event)))
}

/** Welcher Tab leuchtet: Bereichsseiten und ihre Unterseiten, alles andere gehört zu „Mehr“. */
export function activeMobileTab(path: string): string {
  if (path === '/') return '/'
  for (const tab of mobileTabs) {
    if (tab.to && tab.to !== '/' && (path === tab.to || path.startsWith(`${tab.to}/`))) return tab.to
  }
  // Projektseiten öffnet man aus „Entdecken“.
  if (path.startsWith('/project/')) return '/browse'
  if (path === '/friends') return '/social'
  return 'more'
}
