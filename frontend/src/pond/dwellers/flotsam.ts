import { isNear, type Point, type Rect } from '../geometry'
import { accentTone, fixed, tone } from '../palette'
import type { PondLayout } from '../pond-layout'
import { type Drawing, fromRows, lean, paintDrawing, shadowOf } from './drawing'
import type { Dweller, Moment, Paint } from './dweller'

const WAKE = tone(0.4)

/** White paint, its shade, the slate and its light, and chalk. */
const SLATE = { w: fixed('#fffaf0'), s: fixed('#cfc4b6'), k: fixed('#1d1719'), g: fixed('#3d3a45'), c: fixed('#a9a2a6') }
/** What is written on it are only lines. */
const BOARD = [
  'wwkkkkwwwwkkkkwwwwkkkkww',
  'wkkkkwwwwkkkkwwwwkkkkwww',
  'kkkkwwwwkkkkwwwwkkkkwwww',
  'wwwwwwwwwwwwwwwwwwwwwwww',
  'wggggggggggggggggggggggs',
  'wgccccccgggggccccccccggs',
  'wggggggggggggggggggggggs',
  'wwwwwwwwwwwwwwwwwwwwwwws',
  'wggggggwggggggwggggggggs',
  'wgcccggwgccccgwgccccgggs',
  'wggggggwggggggwggggggggs',
  'wgccgggwgccgggwgccccccgs',
  'wggggggwggggggwggggggggs',
  'wsssssssssssssssssssssss',
]
/** The stick above it, which is open. Its white edges keep it whole on dark water. */
const STICK = [
  '.wwwwwwwwwwwwwwwwwwwwww.',
  'wkkkkwwwwkkkkwwwwkkkkwww',
  'wwkkkkwwwwkkkkwwwwkkkkww',
  'wwwkkkkwwwwkkkkwwwwkkkkw',
  '.ssssssssssssssssssssss.',
]

/** With a stub to tear off, and a star instead of a name. */
const TICKET = [
  '.ppppppppppppppp.pppppppp.',
  'pppppppppppppppp.pppppppps',
  'pplllllllllllllppplllllpps',
  '.plppppppppppplp.plppplps.',
  'pplppppplppppplppplpllpps.',
  '.plpppplllpppplp.plppplps.',
  'pplpplllllllpplppplpllpps.',
  '.plppplllllppplp.plppplps.',
  'pplpppllpllppplppplpllpps.',
  '.plppppppppppplp.plppplps.',
  'pplllllllllllllppplllllpps',
  'pppppppppppppppp.pppppppps',
  '.sssssssssssssss.sssssss..',
]
const CREAM = fixed('#fffaf0')
const TICKETS = [
  { p: accentTone(0), l: CREAM, s: accentTone(0.4) },
  { p: CREAM, l: fixed('#e2492a'), s: fixed('#cfc4b6') },
  { p: fixed('#ed4b24'), l: CREAM, s: fixed('#a5311a') },
]

const clapperboard = [...fromRows(BOARD, SLATE, -12, -2), ...lean(fromRows(STICK, SLATE, -12, -11), -0.32)]
// The star is where the lean leaves it in one piece.
const tickets = TICKETS.map((colours, index) => lean(fromRows(TICKET, colours, -8, -6), index % 2 ? 0.11 : -0.11))
/** What drifts, in turns. */
const THINGS = tickets.flatMap((ticket) => [clapperboard, ticket]).map((drawing) => ({ drawing, shadow: shadowOf(drawing, 2, 3) }))

/** One thing for this many rows of the pond. */
const ROWS_PER_THING = 130
const MOST_THINGS = 20

/** How close the middle of a thing may come to a text, and to a television set. */
const TEXT_DISTANCE = 24
const SET_DISTANCE = 14

type Thing = Point & { phase: number; way: 1 | -1; drawing: Drawing; shadow: Drawing }

/** Clapperboards and cinema tickets. They drift across the pond and turn round before a text or a television set. */
export class Flotsam implements Dweller {
  private readonly layout: PondLayout
  private readonly televisions: Rect[]
  private readonly things: Thing[] = []

  /** Things of an earlier layout stay where they are, unless something is in the way now. */
  constructor(layout: PondLayout, televisions: Rect[], random: () => number, earlier?: Flotsam) {
    this.layout = layout
    this.televisions = televisions
    const { width, height, top } = layout
    const count = Math.max(2, Math.min(MOST_THINGS, Math.round(height / ROWS_PER_THING)))
    for (let index = 0; index < count; index++) {
      const thing = earlier?.things[index]
      if (thing && thing.y < height && !this.isBlocked(thing.x, thing.y)) {
        this.things.push(thing)
        continue
      }
      for (let attempt = 0; attempt < 40; attempt++) {
        const x = random() * width
        const y = top + 34 + (index + random()) * ROWS_PER_THING
        if (y > height - 26 || this.isBlocked(x, y)) continue
        this.things.push({ x, y, phase: random() * 6, way: index % 2 ? -1 : 1, ...THINGS[this.things.length % THINGS.length] })
        break
      }
    }
  }

  /** Whether a thing would touch a text or a television set here. */
  private isBlocked(x: number, y: number) {
    return isNear(x, y, this.layout.calm, TEXT_DISTANCE) || isNear(x, y, this.televisions, SET_DISTANCE)
  }

  advance({ seconds, time, koi }: Moment) {
    for (const thing of this.things) {
      const pushed = koi.some((body) => body.some((p) => Math.hypot(p.x - thing.x, p.y - thing.y) < 14))
      const step = seconds * thing.way * (pushed ? 9 : 2.6 + Math.sin(time * 0.4 + thing.phase))
      if (this.isBlocked(thing.x + step, thing.y)) thing.way = thing.way > 0 ? -1 : 1
      else thing.x += step
      const { width } = this.layout
      if (thing.x > width + 16) thing.x = -16
      if (thing.x < -16) thing.x = width + 16
    }
  }

  draw(paint: Paint, time: number) {
    for (const { x, y, phase, way, drawing, shadow } of this.things) {
      const left = Math.round(x)
      const top = Math.round(y + Math.sin(time * 1.3 + phase) * 1.4)
      paintDrawing(shadow, left, top, paint)
      paintDrawing(drawing, left, top, paint)
      for (let i = 0; i < 9; i++) {
        if ((i + Math.floor(time * 3)) % 3) paint(left - way * (16 + i), top + 4 + Math.round(i / 3), WAKE)
      }
    }
  }
}
