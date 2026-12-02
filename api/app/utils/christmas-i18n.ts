import type { Lang } from '~/utils/messages'

export interface ChristmasTexts {
  nav: string
  seoTitle: string
  seoDescription: string
  eyebrow: string
  title: string
  lead: string
  loginTitle: string
  loginText: string
  login: string
  inactive: string
  notStarted: string
  today: string
  progress: string
  doorAria: string
  catchUp: string
  opensOn: string
  opened: string
  pending: string
  doorsEnded: string
  kinds: { sticker: string, emote: string, cape: string, capeColor: string, badge: string, cosmetic: string }
  giftsTitle: string
  giftsLead: string
  places: { web: string, launcher: string, client: string }
  giftCount: string
  giftHidden: string
  giftFound: string
  giftAll: string
  giftReward: string
  presentsTitle: string
  presentsLead: string
  noFriends: string
  noGifts: string
  friendLabel: string
  giftLabel: string
  paperLabel: string
  papers: [string, string, string]
  tag: string
  send: string
  sentOk: string
  received: string
  sentList: string
  from: string
  to: string
  secret: string
  unwrap: string
  unwrapEarly: string
  unwrapped: string
  presentErrors: Record<string, string>
  newyearTitle: string
  newyearLead: string
  newyearDays: string
  happyNewYear: string
  fireworksHint: string
  badgesTitle: string
  badgesNone: string
  badgeNames: Record<string, string>
  lookSwitch: string
  lookSwitchHint: string
  toastTitle: string
  error: string
  hatAlt: string
}

const en: ChristmasTexts = {
  nav: 'Advent calendar',
  seoTitle: 'Advent calendar 2026 · TRS Launcher',
  seoDescription: 'Advent calendar with 24 doors, a gift hunt, present swapping with friends and New Year fireworks in TRS Launcher.',
  eyebrow: 'Christmas 2026',
  title: 'Advent calendar',
  lead: 'One door a day until 24 December, missed doors can be caught up. Twelve parcels hide in the village, and you can send parts to friends.',
  loginTitle: 'Sign in to open doors',
  loginText: 'Your doors, finds and presents belong to your account.',
  login: 'Sign in',
  inactive: 'The Christmas event is switched off right now.',
  notStarted: 'The first door opens on 1 December.',
  today: 'Today: door {n}',
  progress: '{n} of 24 doors open',
  doorAria: 'Door {n}',
  catchUp: 'catch up',
  opensOn: 'Door {n} opens on {n} December.',
  opened: 'Door {n}: {kind} “{name}”. It is in your account now.',
  pending: 'This part arrives automatically as soon as it is released.',
  doorsEnded: 'The catch-up period is over. Everything you opened stays yours.',
  kinds: { sticker: 'Sticker', emote: 'Emote', cape: 'Cape', capeColor: 'Cape colour', badge: 'Badge', cosmetic: 'Cosmetic' },
  giftsTitle: 'Gift hunt',
  giftsLead: 'Twelve parcels are hidden: four on the website, four in the launcher, four in the TRS Client. Find all twelve for a badge and the cape “Star Bearer”.',
  places: { web: 'Website', launcher: 'Launcher', client: 'Client' },
  giftCount: '{n} of 12',
  giftHidden: 'A hidden parcel',
  giftFound: 'You found a parcel: {n} of 12.',
  giftAll: 'All twelve parcels found: badge and cape are yours.',
  giftReward: 'Reward: badge “Gift Hunter” and the cape “Star Bearer”.',
  presentsTitle: 'Present swapping',
  presentsLead: 'Send a part you own to a friend. The part moves to your friend, wrapped, and can be unwrapped from 24 December. Only stickers, emotes and cape colours from the calendar can travel.',
  noFriends: 'You have no friends in TRS yet. Add friends in the launcher first.',
  noGifts: 'You own nothing that can be given away. Open a door first.',
  friendLabel: 'Friend',
  giftLabel: 'Part',
  paperLabel: 'Wrapping paper',
  papers: ['Berry', 'Fir', 'Gold'],
  tag: 'For {name}',
  send: 'Send present',
  sentOk: '“{item}” is waiting under {name}’s tree. Unwrapping works from 24 December.',
  received: 'Under your tree',
  sentList: 'Sent',
  from: 'From {name}',
  to: 'To {name}',
  secret: 'A surprise',
  unwrap: 'Unwrap',
  unwrapEarly: 'From 24 December',
  unwrapped: '“{item}” is yours now.',
  presentErrors: {
    not_owned: 'You do not own this part any more.',
    recipient_owns: 'Your friend already owns this part.',
    inbox_full: 'Your friend has too many unopened presents.',
    not_friends: 'You can only send presents to friends.',
    too_early: 'Presents can be unwrapped from 24 December.',
    event_inactive: 'The Christmas event is switched off right now.',
    rate_limited: 'Slow down a little.',
  },
  newyearTitle: 'New Year’s Eve',
  newyearLead: 'Be online in the first half hour of 2027 and you get the badge “There in 2026”.',
  newyearDays: '{d} days {time}',
  happyNewYear: 'Happy New Year',
  fireworksHint: 'Click the sky to launch a rocket.',
  badgesTitle: 'Your badges',
  badgesNone: 'No badges yet.',
  badgeNames: {
    christmas2026: 'Christmas 2026',
    newyear2026: 'There in 2026',
    giftHunter: 'Gift Hunter',
    adventFan: 'Advent Fan',
    bootFiller: 'Boot Filler',
  },
  lookSwitch: 'Show event design',
  lookSwitchHint: 'Turns the Christmas look on this website off or on. The advent calendar and gifts stay usable.',
  toastTitle: 'Christmas',
  error: 'That did not work. Please try again.',
  hatAlt: 'Santa hat',
}

const de: ChristmasTexts = {
  nav: 'Adventskalender',
  seoTitle: 'Adventskalender 2026 · TRS Launcher',
  seoDescription: 'Adventskalender mit 24 Türchen, Geschenke-Suche, Wichteln mit Freunden und Silvester-Feuerwerk im TRS Launcher.',
  eyebrow: 'Weihnachten 2026',
  title: 'Adventskalender',
  lead: 'Jeden Tag ein Türchen bis zum 24. Dezember, verpasste lassen sich nachholen. Zwölf Pakete verstecken sich im Dorf, und an Freunde kannst du Teile verschenken.',
  loginTitle: 'Melde dich an, um Türchen zu öffnen',
  loginText: 'Deine Türchen, Funde und Geschenke gehören zu deinem Konto.',
  login: 'Anmelden',
  inactive: 'Das Weihnachts-Event ist gerade aus.',
  notStarted: 'Das erste Türchen öffnet am 1. Dezember.',
  today: 'Heute: Türchen {n}',
  progress: '{n} von 24 Türchen offen',
  doorAria: 'Türchen {n}',
  catchUp: 'nachholen',
  opensOn: 'Türchen {n} öffnet am {n}. Dezember.',
  opened: 'Türchen {n}: {kind} „{name}“. Liegt jetzt in deinem Konto.',
  pending: 'Dieses Teil kommt automatisch nach, sobald es eingespielt ist.',
  doorsEnded: 'Die Nachholzeit ist vorbei. Alles, was du geöffnet hast, bleibt deins.',
  kinds: { sticker: 'Sticker', emote: 'Emote', cape: 'Umhang', capeColor: 'Umhang-Farbe', badge: 'Abzeichen', cosmetic: 'Kosmetik' },
  giftsTitle: 'Geschenke-Suche',
  giftsLead: 'Zwölf Pakete sind versteckt: vier auf der Website, vier im Launcher, vier im TRS Client. Wer alle zwölf findet, bekommt ein Abzeichen und den Umhang „Sternenträger“.',
  places: { web: 'Website', launcher: 'Launcher', client: 'Client' },
  giftCount: '{n} von 12',
  giftHidden: 'Ein verstecktes Paket',
  giftFound: 'Paket gefunden: {n} von 12.',
  giftAll: 'Alle zwölf Pakete gefunden: Abzeichen und Umhang gehören dir.',
  giftReward: 'Belohnung: Abzeichen „Geschenkejäger“ und der Umhang „Sternenträger“.',
  presentsTitle: 'Wichteln',
  presentsLead: 'Schick einem Freund ein Teil, das du besitzt. Das Teil wandert verpackt zu deinem Freund und lässt sich ab dem 24. Dezember auspacken. Nur Sticker, Emotes und Umhang-Farben aus dem Kalender können wandern.',
  noFriends: 'Du hast in TRS noch keine Freunde. Füge zuerst im Launcher Freunde hinzu.',
  noGifts: 'Du besitzt nichts, was sich verschenken lässt. Öffne erst ein Türchen.',
  friendLabel: 'Freund',
  giftLabel: 'Teil',
  paperLabel: 'Geschenkpapier',
  papers: ['Beerenrot', 'Tanne', 'Gold'],
  tag: 'Für {name}',
  send: 'Geschenk schicken',
  sentOk: '„{item}“ liegt bei {name} unterm Baum. Auspacken geht ab dem 24. Dezember.',
  received: 'Unterm Baum',
  sentList: 'Verschickt',
  from: 'Von {name}',
  to: 'An {name}',
  secret: 'Eine Überraschung',
  unwrap: 'Auspacken',
  unwrapEarly: 'Ab dem 24. Dezember',
  unwrapped: '„{item}“ gehört jetzt dir.',
  presentErrors: {
    not_owned: 'Dieses Teil gehört dir nicht mehr.',
    recipient_owns: 'Dein Freund besitzt dieses Teil schon.',
    inbox_full: 'Dein Freund hat zu viele ungeöffnete Geschenke.',
    not_friends: 'Geschenke gehen nur an Freunde.',
    too_early: 'Geschenke lassen sich ab dem 24. Dezember auspacken.',
    event_inactive: 'Das Weihnachts-Event ist gerade aus.',
    rate_limited: 'Etwas langsamer bitte.',
  },
  newyearTitle: 'Silvester',
  newyearLead: 'Sei in der ersten halben Stunde von 2027 online und du bekommst das Abzeichen „Dabei 2026“.',
  newyearDays: '{d} Tage {time}',
  happyNewYear: 'Frohes neues Jahr',
  fireworksHint: 'Klick in den Himmel, um eine Rakete zu starten.',
  badgesTitle: 'Deine Abzeichen',
  badgesNone: 'Noch keine Abzeichen.',
  badgeNames: {
    christmas2026: 'Weihnachten 2026',
    newyear2026: 'Dabei 2026',
    giftHunter: 'Geschenkejäger',
    adventFan: 'Adventsfan',
    bootFiller: 'Stiefelfüller',
  },
  lookSwitch: 'Event-Design anzeigen',
  lookSwitchHint: 'Schaltet das Weihnachts-Design dieser Website aus oder an. Kalender und Geschenke bleiben nutzbar.',
  toastTitle: 'Weihnachten',
  error: 'Das hat nicht geklappt. Bitte versuch es noch einmal.',
  hatAlt: 'Zipfelmütze',
}

const es: ChristmasTexts = {
  nav: 'Calendario de Adviento',
  seoTitle: 'Calendario de Adviento 2026 · TRS Launcher',
  seoDescription: 'Calendario de Adviento con 24 puertas, búsqueda de regalos, intercambio con amigos y fuegos artificiales de Nochevieja en TRS Launcher.',
  eyebrow: 'Navidad 2026',
  title: 'Calendario de Adviento',
  lead: 'Una puerta al día hasta el 24 de diciembre; las que te pierdas se pueden recuperar. Doce paquetes se esconden en el pueblo y puedes regalar piezas a tus amigos.',
  loginTitle: 'Inicia sesión para abrir puertas',
  loginText: 'Tus puertas, hallazgos y regalos pertenecen a tu cuenta.',
  login: 'Iniciar sesión',
  inactive: 'El evento de Navidad está desactivado ahora mismo.',
  notStarted: 'La primera puerta se abre el 1 de diciembre.',
  today: 'Hoy: puerta {n}',
  progress: '{n} de 24 puertas abiertas',
  doorAria: 'Puerta {n}',
  catchUp: 'recuperar',
  opensOn: 'La puerta {n} se abre el {n} de diciembre.',
  opened: 'Puerta {n}: {kind} «{name}». Ya está en tu cuenta.',
  pending: 'Esta pieza llega sola en cuanto esté disponible.',
  doorsEnded: 'El plazo para recuperar puertas terminó. Todo lo que abriste sigue siendo tuyo.',
  kinds: { sticker: 'Sticker', emote: 'Emote', cape: 'Capa', capeColor: 'Color de capa', badge: 'Insignia', cosmetic: 'Cosmético' },
  giftsTitle: 'Búsqueda de regalos',
  giftsLead: 'Hay doce paquetes escondidos: cuatro en la web, cuatro en el launcher y cuatro en el TRS Client. Con los doce consigues una insignia y la capa «Portador de estrellas».',
  places: { web: 'Web', launcher: 'Launcher', client: 'Client' },
  giftCount: '{n} de 12',
  giftHidden: 'Un paquete escondido',
  giftFound: 'Paquete encontrado: {n} de 12.',
  giftAll: 'Encontraste los doce paquetes: la insignia y la capa son tuyas.',
  giftReward: 'Recompensa: insignia «Cazador de regalos» y la capa «Portador de estrellas».',
  presentsTitle: 'Intercambio de regalos',
  presentsLead: 'Envía a un amigo una pieza que tengas. La pieza viaja envuelta hasta tu amigo y se puede abrir desde el 24 de diciembre. Solo viajan stickers, emotes y colores de capa del calendario.',
  noFriends: 'Aún no tienes amigos en TRS. Añade amigos primero en el launcher.',
  noGifts: 'No tienes nada que regalar. Abre primero una puerta.',
  friendLabel: 'Amigo',
  giftLabel: 'Pieza',
  paperLabel: 'Papel de regalo',
  papers: ['Baya', 'Abeto', 'Oro'],
  tag: 'Para {name}',
  send: 'Enviar regalo',
  sentOk: '«{item}» espera bajo el árbol de {name}. Se puede abrir desde el 24 de diciembre.',
  received: 'Bajo tu árbol',
  sentList: 'Enviados',
  from: 'De {name}',
  to: 'Para {name}',
  secret: 'Una sorpresa',
  unwrap: 'Abrir',
  unwrapEarly: 'Desde el 24 de diciembre',
  unwrapped: '«{item}» ya es tuyo.',
  presentErrors: {
    not_owned: 'Ya no tienes esta pieza.',
    recipient_owns: 'Tu amigo ya tiene esta pieza.',
    inbox_full: 'Tu amigo tiene demasiados regalos sin abrir.',
    not_friends: 'Solo puedes enviar regalos a amigos.',
    too_early: 'Los regalos se abren desde el 24 de diciembre.',
    event_inactive: 'El evento de Navidad está desactivado ahora mismo.',
    rate_limited: 'Un poco más despacio.',
  },
  newyearTitle: 'Nochevieja',
  newyearLead: 'Conéctate en la primera media hora de 2027 y recibirás la insignia «Presente en 2026».',
  newyearDays: '{d} días {time}',
  happyNewYear: 'Feliz Año Nuevo',
  fireworksHint: 'Haz clic en el cielo para lanzar un cohete.',
  badgesTitle: 'Tus insignias',
  badgesNone: 'Aún no tienes insignias.',
  badgeNames: {
    christmas2026: 'Navidad 2026',
    newyear2026: 'Presente en 2026',
    giftHunter: 'Cazador de regalos',
    adventFan: 'Fan del Adviento',
    bootFiller: 'Bota rellena',
  },
  lookSwitch: 'Mostrar diseño del evento',
  lookSwitchHint: 'Activa o desactiva el diseño navideño de esta web. El calendario y los regalos siguen disponibles.',
  toastTitle: 'Navidad',
  error: 'No ha funcionado. Inténtalo de nuevo.',
  hatAlt: 'Gorro de Papá Noel',
}

export const CHRISTMAS_TEXTS: Record<Lang, ChristmasTexts> = { en, de, es }
