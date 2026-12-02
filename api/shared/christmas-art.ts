export interface Sprite {
  pal: Record<string, string>
  m: readonly string[]
}

export const PAL: Record<string, string> = {
  y: '#ffb650',
  Y: '#c97a1f',
  p: '#ffe3a0',
  r: '#ff4a38',
  R: '#a8211a',
  g: '#2a8a64',
  G: '#14503c',
  w: '#eceee4',
  W: '#c9cbbd',
  c: '#9fd6e6',
  C: '#6fd0ea',
  k: '#1c2328',
  b: '#8a5a2a',
  B: '#5b3520',
  t: '#c58a50',
  o: '#ff8a2a',
  a: '#ff4a38',
  A: '#a8211a',
}

const sp = (m: readonly string[]): Sprite => ({ pal: PAL, m })

export const XSPR = {
  gift: sp(['..yy..yy..', '.y..yy..y.', '..yyyyyy..', 'aaaayyaaaa', 'aaaayyaaaa', 'yyyyyyyyyy', 'aaaayyaaaa', 'aaaayyaaaa', 'AAAAyyAAAA', 'AAAAyyAAAA']),
  tree: sp(['....pp....', '...pppp...', '....gg....', '...gggg...', '..ggrggg..', '....gg....', '..gggggg..', '.gggyggGg.', '..gggggg..', '.gggggggg.', 'ggrgggGggg', '....bb....', '....bb....']),
  star: sp(['....yy....', '....yy....', '...pppp...', 'yyyppppyyy', '.yyppppyy.', '..yyppyy..', '..yy..yy..', '.yy....yy.']),
  candy: sp(['...rwrw...', '..rw..wr..', '..wr..rw..', '......wr..', '.....rw...', '.....wr...', '.....rw...', '.....wr...', '.....rw...', '.....wr...']),
  bell: sp(['....yy....', '...yyyy...', '..yyppyy..', '..yyppyy..', '.yyyppyyy.', '.yyyyyyyy.', 'yyyyyyyyyy', 'YYYYYYYYYY', '....YY....', '....YY....']),
  hat: sp(['.........ww.', '......rrrwww', '....rrrrrrw.', '..rrrrrrrR..', 'wwwwwwwwwwww', 'wwwwwwwwwwww']),
  snowball: sp([
    '............', '....wwww....', '..wwwwwwww..', '.wwwwwwwwww.', '.wwkwwwwkww.', 'wwwwwwwwwwwc',
    'wwwwwooowwwc', 'wwwwwwwwwwcc', '.wwwwwwwwcc.', '.wwwwwwwccc.', '..cccccccc..', '............']),
  cinnamon: sp([
    '.....tt.....', '.....tt.....', '....tttt....', 'tttttttttttt', '.tttttttttt.', '..tttbtttt..',
    '...tttttt...', '..tttttttt..', '..ttt..ttt..', '.ttt....ttt.', '.tt......tt.', '............']),
  icicle: sp([
    'wwwwwwwwwwww', 'wwwwwwwwwwww', '.cC.cC..cC..', '.cC.cC..cC..', '.cC.cC..cC..', '..c..cC..c..',
    '..c..cC..c..', '.....c......', '.....c......', '............', '............', '............']),
  candle: sp([
    '.....y......', '....yyy.....', '....ypy.....', '....yyy.....', '.....k......', '....www.....',
    '....wWw.....', '....www.....', '....www.....', '..rrrrrrr...', '..rrrrrrr...', '............']),
  punch: sp([
    '...c...c....', '....c...c...', '.wwwwwwwww..', '.wrrrrrrrw..', '.wRRRRRRRwww', '.wRRRRRRRw.w',
    '.wRRRRRRRw.w', '.wwRRRRRwwww', '..wwwwwwww..', '............', '............', '............']),
  reindeer: sp([
    'b..b....b..b', 'bb.bb..bb.bb', '.bbbbbbbbbb.', '..tttttttt..', '.tttttttttt.', '.ttkttttktt.',
    '.tttttttttt.', '.ttttrrtttt.', '..tttrrttt..', '...tttttt...', '....tttt....', '............']),
  penguin: sp([
    '.....rr.....', '....wrrr....', '...rrrrrr...', '..wwwwwwww..', '..kkkkkkkk..', '.kkwkkkkwkk.',
    '.kkkkyykkkk.', '.kwwwwwwwwk.', 'kkwwwwwwwwkk', 'kkwwwwwwwwkk', '.kkwwwwwwkk.', '...yy..yy...']),
  parcel: sp([
    '...yy..yy...', '..y..yy..y..', '...yyyyyy...', 'rrrrryyrrrrr', 'rrrrryyrrrrr', 'yyyyyyyyyyyy',
    'rrrrryyrrrrr', 'rrrrryyrrrrr', 'RRRRRyyRRRRR', 'RRRRRyyRRRRR', '............', '............']),
  xbadge: sp([
    '....y....', '...ggg...', '..ggrgg..', '...ggg...', '..gggrg..', '.ggggggg.', '....b....', '....b....']),
  xnewyear: sp([
    '....y....', '.y..y..y.', '..y.y.y..', '...yyy...', 'yyyyryyyy', '...yyy...', '..y.y.y..', '.y..y..y.']),
  xgift: sp([
    '..yy.yy..', '...yyy...', 'rrrryrrrr', 'rrrryrrrr', 'yyyyyyyyy', 'rrrryrrrr', 'RRRRyRRRR', 'RRRRyRRRR']),
  xcandle: sp([
    '....y....', '...yyy...', '....w....', '....w....', '....w....', '..ggwgg..', '.ggrgggr.', '...ggg...']),
  xboot: sp([
    '.wwwww...', '.rrrrr...', '.rrrrr...', '.rrrrr...', '.rrrrr...', '.rrrrrrr.', '.rrrrrrrr', '.RRRRRRRR']),
} as const satisfies Record<string, Sprite>

export type XSpriteName = keyof typeof XSPR

export const STICKER_SPRITES: Record<string, XSpriteName> = {
  xmas_snowball: 'snowball',
  xmas_cinnamon_star: 'cinnamon',
  xmas_icicle: 'icicle',
  xmas_candlelight: 'candle',
  xmas_punch: 'punch',
  xmas_reindeer: 'reindeer',
  xmas_penguin_hat: 'penguin',
  xmas_almost_there: 'parcel',
}
