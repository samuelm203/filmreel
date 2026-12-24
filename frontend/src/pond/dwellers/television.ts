import { accentTone, fixed, tone } from '../palette'
import { type Drawing, fromRows, lean, shadowOf } from './drawing'
import type { Paint } from './dweller'

/** Old sets show black and white, from dark to bright. */
const GREYS = ['#1b2735', '#3c5267', '#66829a', '#96b0c0', '#cbdbe2', '#fbfdf4'].map(fixed)

const PANEL = { p: fixed('#e9dcc8'), q: fixed('#b7a998'), k: fixed('#3a3032'), n: fixed('#fffaf0'), b: fixed('#1d1719') }
const AERIAL = { a: tone(0.72), o: tone(1) }
const FOAM = { w: tone(0.42) }

/** The case in its light, middle and dark colour, one set after the other. */
const CASES = [
  { h: accentTone(0), c: accentTone(0.12), d: accentTone(0.42) },
  { h: fixed('#ff7a4d'), c: fixed('#e2492a'), d: fixed('#a5311a') },
  { h: tone(0.88), c: tone(0.66), d: tone(0.42) },
]

/** An aerial, a round screen, two knobs and a loudspeaker. The set sinks into the water a little. */
const SET = [
  '...o........................o.',
  '....a......................a..',
  '.....a....................a...',
  '......aa................aa....',
  '........a..............a......',
  '.........aa..........aa.......',
  '...........a........a.........',
  '............aakkkkaa..........',
  '.hhhhhhhhhhhhhhhhhhhhhhhhhhhh.',
  'hccccccccccccccccccccccccccccd',
  'hccbbbbbbbbbbbbbbbbbbccppppqcd',
  'hcbbbbbbbbbbbbbbbbbbbbcppppqcd',
  'hcbbbbbbbbbbbbbbbbbbbbcpkkpqcd',
  'hcbbbbbbbbbbbbbbbbbbbbcpknpqcd',
  'hcbbbbbbbbbbbbbbbbbbbbcppppqcd',
  'hcbbbbbbbbbbbbbbbbbbbbcpkkpqcd',
  'hcbbbbbbbbbbbbbbbbbbbbcpnkpqcd',
  'hcbbbbbbbbbbbbbbbbbbbbcppppqcd',
  'hcbbbbbbbbbbbbbbbbbbbbcpppqqcd',
  'hcbbbbbbbbbbbbbbbbbbbbckkkkqcd',
  'hcbbbbbbbbbbbbbbbbbbbbcpppqqcd',
  'hcbbbbbbbbbbbbbbbbbbbbckkkkqcd',
  'hcbbbbbbbbbbbbbbbbbbbbcpppqqcd',
  'hccbbbbbbbbbbbbbbbbbbccqqqqqcd',
  'hccccccccccccccccccccccccccccd',
  '.dddddddddddddddddddddddddddd.',
]
const LEFT = -15
const TOP = -17
const FOAM_ROWS = ['w..............................w', '.ww.www...wwwww..www.wwwww..www.', '....w.www.....www......w...ww...']

/** Half of the width, for looking for a place. */
export const TELEVISION_RADIUS = 17

/** Where the picture starts within the drawing, and how large it is. */
const SCREEN = { x: LEFT + 3, y: TOP + 11, width: 18, height: 12 }

/** Digits are greys. What moves crosses the scene in front of it. */
interface Programme {
  scene: string[]
  moving: string[]
  /** The row of what moves, and its speed in pixels per second. */
  row: number
  speed: number
}

/** Made-up pictures, one for every set in turns: a boat by night, a saucer above a town and a koi. */
const PROGRAMMES: Programme[] = [
  {
    scene: [
      '111111111111111111',
      '114111111111555111',
      '111111141115555511',
      '111111111115555511',
      '141111111115555511',
      '111111111111555111',
      '111114111111111111',
      '222222222222222222',
      '222332222234443222',
      '222222233222333222',
      '233222222222444422',
      '222222332222233222',
    ],
    moving: ['...5...', '...55..', '...555.', '...4...', '0000000', '.00000.'],
    row: 3,
    speed: 1.6,
  },
  {
    scene: [
      '111111111111111111',
      '141111111111111141',
      '111111111411111111',
      '111111111111111111',
      '111111111111111111',
      '111411111111114111',
      '222222222222222222',
      '222000222222200022',
      '220040222000204022',
      '000000200040200000',
      '004040000000004040',
      '000000004040000000',
    ],
    moving: ['...555...', '..55555..', '444444444', '.4.4.4.4.', '....3....'],
    row: 1,
    speed: -2.2,
  },
  {
    scene: [
      '333333333333333333',
      '222222232222222222',
      '222222222222222422',
      '222422222222222222',
      '222222222222222222',
      '222222222222224222',
      '221222222222222222',
      '211222222222222212',
      '221122222222222112',
      '221222222222222212',
      '111111221111122111',
      '000000000000000000',
    ],
    moving: ['4....55....', '44.5555550.', '.4555555555', '44.5555555.', '4....44....'],
    row: 4,
    speed: 2,
  },
]

/** What moves is gone for a while before it comes back. */
const BREAK = 8

/** A set without its picture, leaning a little to one side, and what lies on the water below it. */
export const shapeTelevision = (index: number): { leaf: Drawing; shadow: Drawing; slope: number } => {
  const slope = [0.1, -0.09, 0.07, -0.07][index % 4]
  const set = fromRows(SET, { ...PANEL, ...AERIAL, ...CASES[index % CASES.length] }, LEFT, TOP)
  const leaf = lean(set, slope)
  // The water stays level.
  const foam = fromRows(FOAM_ROWS, FOAM, LEFT - 1, TOP + SET.length - 1)
  return { leaf, shadow: [...shadowOf(leaf, 2, 3), ...foam], slope }
}

/** Spreads 16 shares evenly over a block of pixels, so that brightness changes pixel by pixel and never at once. */
const GRAIN = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((share) => (share + 0.5) / 16)

/**
 * The picture of a set. It flickers softly: some of its pixels are one grey brighter or darker, in waves that take two
 * seconds or longer, and a pale band rolls through it.
 */
export const paintPicture = (index: number, slope: number, left: number, top: number, paint: Paint, time: number) => {
  // Shifted now and then, so that sets in the same colour show different ones.
  const { scene, moving, row, speed } = PROGRAMMES[(index + Math.floor(index / CASES.length)) % PROGRAMMES.length]
  const { x, y, width, height } = SCREEN
  const own = index * 2.3
  const wave = 0.32 * Math.sin(time * 1.9 + own) + 0.24 * Math.sin(time * 3.1 + own)
  const band = (time * 5 + index * 7) % (height + 12)
  const wide = moving[0].length
  const way = width + wide + BREAK
  const passed = (((time * speed + 13 + index * 3) % way) + way) % way
  const front = Math.floor(passed) - wide
  for (let dy = 0; dy < height; dy++) {
    for (let dx = 0; dx < width; dx++) {
      // The corners of the tube are round.
      if ((dx === 0 || dx === width - 1) && (dy === 0 || dy === height - 1)) continue
      const passing = moving[dy - row]?.[dx - front] ?? '.'
      const grey = Number(passing === '.' ? scene[dy][dx] : passing)
      const rolling = dy <= band && dy > band - 3 ? 0.4 : 0
      const level = Math.floor(grey + wave + rolling + GRAIN[(dy % 4) * 4 + (dx % 4)])
      const column = x + dx
      paint(left + column, top + y + dy + Math.round(column * slope), GREYS[Math.max(0, Math.min(GREYS.length - 1, level))])
    }
  }
}
