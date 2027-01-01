function kern(x: number, y: number): string {
  const r = Math.min(x, y, 15 - x, 15 - y)
  const d = Math.hypot(x - 7.5, y - 7.5)
  return r === 0 ? 'rand' : (x === 7 || x === 8 || y === 7 || y === 8) && r < 4 ? 'steg' : d < 3.4 ? 'kern' : d < 6 ? 'glas' : 'aussen'
}

export function aussehenFarbe(x: number, y: number): string {
  return ({ rand: '#2a1a10', steg: '#3a2416', kern: '#7a4a22', glas: '#5b3519', aussen: '#462a15' } as Record<string, string>)[kern(x, y)] ?? '#462a15'
}

export function glutFarbe(x: number, y: number): string {
  const z = Math.random()
  return ({ rand: '#1c0c02', steg: '#8a3d08', kern: z < 0.3 ? '#fff3cf' : '#ffd98a', glas: z < 0.25 ? '#ffc45c' : '#ff9f2e', aussen: z < 0.3 ? '#e07a16' : '#c9640c' } as Record<string, string>)[kern(x, y)] ?? '#c9640c'
}

export function lampenKachel(farbe: (x: number, y: number) => string): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = c.height = 16
  const g = c.getContext('2d')
  if (!g) return c
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      g.fillStyle = farbe(x, y)
      g.fillRect(x, y, 1, 1)
    }
  }
  return c
}
