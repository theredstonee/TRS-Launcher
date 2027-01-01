import type { Plan } from './plan'

const UEBERBLENDUNG = 0.03

export interface MusikQuelle {
  ogg?: string
  mp3?: string
}

function audioCtor(): typeof AudioContext | null {
  const g = globalThis as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext }
  return g.AudioContext ?? g.webkitAudioContext ?? null
}

/** Ton des Films mit Uhr: die Filmzeit läuft mit dem Audio, Sprünge liegen auf Taktgrenzen. */
export class YearMusik {
  private ctx: AudioContext | null = null
  private master: GainNode | null = null
  private puffer: AudioBuffer | null = null
  private quellen: AudioScheduledSourceNode[] = []
  private startCtx = 0
  private startFilm = 0
  private laeuft = false
  private pausiert = false
  private fallbackStart = 0
  private fallbackFilm = 0

  private constructor(private readonly plan: Plan) {}

  /** Lädt die Musik; ohne Audio läuft die Filmzeit mit der Systemuhr weiter. */
  static async laden(plan: Plan, quelle: MusikQuelle): Promise<YearMusik> {
    const m = new YearMusik(plan)
    const Ctor = audioCtor()
    if (!Ctor) return m
    try {
      const ctx = new Ctor()
      m.ctx = ctx
      m.master = ctx.createGain()
      m.master.connect(ctx.destination)
      const url = quelle.ogg && canOgg() ? quelle.ogg : quelle.mp3
      if (url) {
        const res = await fetch(url)
        m.puffer = await ctx.decodeAudioData(await res.arrayBuffer())
      }
    } catch {
      m.ctx = null
      m.puffer = null
    }
    return m
  }

  get hatAudio(): boolean {
    return !!this.puffer && !!this.ctx
  }

  /** Spielt ab Filmzeit `film`. Laufende Stücke werden ersetzt. */
  starten(film: number) {
    this.stoppen()
    this.laeuft = true
    this.pausiert = false
    if (!this.ctx || !this.puffer || !this.master) {
      this.fallbackStart = performance.now()
      this.fallbackFilm = film
      return
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume()
    this.startCtx = this.ctx.currentTime
    this.startFilm = film
    const ctx = this.ctx
    for (const s of this.plan.schnitte) {
      const laenge = s.bis - s.von
      const ende = s.tau + laenge
      if (ende <= film) continue
      const vorlauf = Math.max(0, film - s.tau)
      const von = s.von + vorlauf
      const dauer = s.bis - von
      const when = this.startCtx + Math.max(0, s.tau - film)
      const src = ctx.createBufferSource()
      src.buffer = this.puffer
      const g = ctx.createGain()
      src.connect(g)
      g.connect(this.master!)
      g.gain.setValueAtTime(vorlauf > 0 ? 1 : 0, when)
      if (vorlauf === 0) g.gain.linearRampToValueAtTime(1, when + UEBERBLENDUNG)
      g.gain.setValueAtTime(1, when + dauer - UEBERBLENDUNG)
      g.gain.linearRampToValueAtTime(0, when + dauer)
      src.start(when, von, dauer)
      this.quellen.push(src)
    }
  }

  /** Aktuelle Filmzeit. */
  zeit(): number {
    if (this.ctx && this.puffer && this.laeuft) return this.startFilm + (this.ctx.currentTime - this.startCtx)
    if (this.laeuft && !this.pausiert) return this.fallbackFilm + (performance.now() - this.fallbackStart) / 1000
    return this.fallbackFilm
  }

  pause() {
    if (!this.laeuft) return
    this.fallbackFilm = this.zeit()
    this.pausiert = true
    this.laeuft = false
    if (this.ctx) void this.ctx.suspend()
  }

  stoppen() {
    for (const s of this.quellen) {
      try {
        s.stop()
      } catch {
        /* schon beendet */
      }
    }
    this.quellen = []
    this.laeuft = false
  }

  /** Ton aus/an über den Hauptregler, ohne die Uhr anzuhalten. */
  tonAus(aus: boolean) {
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(aus ? 0 : 1, this.ctx.currentTime, 0.02)
  }

  dispose() {
    this.stoppen()
    if (this.ctx) void this.ctx.close().catch(() => {})
    this.ctx = null
    this.master = null
    this.puffer = null
  }
}

function canOgg(): boolean {
  if (typeof document === 'undefined') return false
  return document.createElement('audio').canPlayType('audio/ogg; codecs="vorbis"') !== ''
}
