import { move, type Point } from './geometry'

/** The parts of a koi that can have their own colour. Fins get clearer from 1 to 4. */
export type KoiPart =
  | 'shadow'
  | 'fin1'
  | 'fin2'
  | 'fin3'
  | 'fin4'
  | 'white'
  | 'whiteShade'
  | 'red'
  | 'redShade'
  | 'redLight'
  | 'ink'
  | 'inkShade'

/** Koi look like real ones in every colour scheme. Only the fins and the shadow take it on. */
export const NATURAL_COLOURS = {
  white: '#fffaf0',
  whiteShade: '#dccdbf',
  red: '#f0502a',
  redShade: '#c23a1a',
  redLight: '#ff7a4d',
  ink: '#1d1719',
  inkShade: '#3a3032',
} satisfies Partial<Record<KoiPart, string>>

export type Plot = (x: number, y: number, part: KoiPart) => void

/**
 * Kohaku are white with red patches, sanke have small black spots as well and tancho only have a
 * red dot on the head. Showa have large red patches with a few black marks, dark ones have more
 * black.
 */
export type Variety = 'kohaku' | 'sanke' | 'showa' | 'darkShowa' | 'tancho'

/** An oval mark: where along the body, how far to the side from -1 to 1, its length and width. */
type Mark = [along: number, side: number, length: number, width: number]

const MARKINGS: Record<Variety, { red: Mark[]; ink: Mark[] }> = {
  kohaku: {
    red: [
      [5.5, 0, 3.6, 0.8],
      [14, -0.25, 4.6, 0.95],
      [17, 0.35, 3.2, 0.6],
      [26, 0.1, 3.4, 0.9],
    ],
    ink: [],
  },
  sanke: {
    red: [
      [6, 0.1, 4, 0.85],
      [15, 0.3, 5.5, 0.8],
      [20, -0.2, 3.5, 0.8],
      [28, 0, 2.2, 1],
    ],
    ink: [
      [11.5, -0.55, 1.5, 0.3],
      [18, 0.6, 1.7, 0.32],
      [23.5, -0.4, 1.4, 0.42],
    ],
  },
  // The red on the head starts behind the eyes, so the face stays clear.
  showa: {
    red: [
      [7.3, 0, 2.4, 0.7],
      [16.6, 0.1, 4.3, 0.9],
      [27.7, 0, 2.5, 1],
    ],
    ink: [
      [11.2, -0.72, 1.5, 0.42],
      [22.6, 0.45, 1.7, 0.6],
    ],
  },
  darkShowa: {
    red: [
      [7.2, 0.1, 2.3, 0.68],
      [14, -0.3, 2.8, 0.7],
      [23.4, 0.1, 3.4, 0.95],
    ],
    ink: [
      [13.2, 0.7, 2.4, 0.5],
      [18.6, -0.45, 1.7, 0.6],
      [29.3, 0, 1.9, 1.1],
    ],
  },
  tancho: { red: [[5.2, 0, 2.7, 0.68]], ink: [] },
}

/** Pond pixels per unit of the drawing of a koi. */
export const SIZE = 1.2

/** Length of the body without and with the tail fin, in units of the drawing. */
export const BODY = 34
export const LENGTH = 48

/** Leaves room for fins, tail and shadow around the path of the body. */
const REACH = LENGTH * SIZE + 22

/** How a koi lies in the water at one moment. */
export interface Pose {
  /** The nose. */
  head: Point
  /** The path behind it, newest point first: one point per unit of the length. */
  trail: Point[]
  heading: number
  /** How fast it turns. The fins spread on the inside of a bend. */
  turning: number
  /** Where in the beat of the tail it is, and how hard it beats. */
  stroke: number
  effort: number
}

/** Lays a koi on a path, which says where each spot is by its distance behind the nose. */
export const poseOn = (path: (behind: number) => Point, stroke: number, effort: number): Pose => {
  const trail = Array.from({ length: LENGTH }, (_, index) => path(index * SIZE))
  const [head, , neck] = trail
  const heading = Math.atan2(head.y - neck.y, head.x - neck.x)
  return { head, trail, heading, turning: 0, stroke, effort }
}

/** Koi are drawn into this grid first, because the shadow needs the whole outline. */
const GRID = 128
const grid = new Uint8Array(GRID * GRID)
const PARTS: KoiPart[] = [
  'shadow',
  'fin1',
  'fin2',
  'fin3',
  'fin4',
  'white',
  'whiteShade',
  'red',
  'redShade',
  'redLight',
  'ink',
  'inkShade',
]
const PART = Object.fromEntries(PARTS.map((part, index) => [part, index])) as Record<KoiPart, number>

/** Half the width of the body at some places, from the nose to the base of the tail. */
const OUTLINE = [
  [0, 1.1],
  [1, 2.1],
  [2.5, 3],
  [5, 3.9],
  [9, 4.6],
  [13, 4.7],
  [18, 4.2],
  [24, 3],
  [30, 1.7],
  [BODY, 1.3],
]

const bodyRadius = (index: number) => {
  const next = Math.max(
    1,
    OUTLINE.findIndex(([at]) => at >= index),
  )
  const [[from, start], [to, end]] = [OUTLINE[next - 1], OUTLINE[next]]
  return start + ((end - start) * (index - from)) / (to - from)
}

/** Fine enough to leave no holes between the pixels, even in a bend. */
const STEP = 0.45

type SpinePoint = Point & { angle: number }

/** Fins are thick at the root and nearly clear at the end. Every second ray is clearer. */
const clearness = (share: number, ray: number) => PART.fin4 - Math.min(3, Math.floor(share * 3 + ray * 0.5))

/** What a koi looks like, with fins, shadow and the markings of its variety. */
export class KoiFigure {
  /** The colour of each spot of the body, in the order in which they are drawn. */
  private readonly marks: number[] = []

  private readonly mirror: 1 | -1

  /** Mirrored markings let two of a kind differ. */
  constructor(variety: Variety, mirror: 1 | -1 = 1) {
    this.mirror = mirror
    this.paintMarks(variety)
  }

  /** Leaves out koi that are not between the two lines. */
  draw(pose: Pose, plot: Plot, from = -Infinity, to = Infinity) {
    if (pose.head.y < from - REACH || pose.head.y > to + REACH) return
    const spine = this.spine(pose)
    const left = Math.round(spine[22].x) - GRID / 2
    const top = Math.round(spine[22].y) - GRID / 2
    grid.fill(0)
    const set = (point: Point, part: number) => {
      const x = Math.round(point.x) - left
      const y = Math.round(point.y) - top
      if (x >= 0 && x < GRID && y >= 0 && y < GRID) grid[y * GRID + x] = part
    }

    this.drawTail(spine, set)
    for (const side of [-1, 1]) {
      this.drawFin(pose, spine, 9.5, side, 10.4, 0.5, 0.92, set)
      this.drawFin(pose, spine, 21, side, 4.8, 0.35, 0.7, set)
    }
    this.drawBody(pose, spine, set)

    const filled: number[] = []
    for (let at = 0; at < grid.length; at++) if (grid[at]) filled.push(at)
    for (const at of filled) {
      plot(left + (at % GRID) + 2, top + Math.floor(at / GRID) + 4, 'shadow')
    }
    for (const at of filled) {
      plot(left + (at % GRID), top + Math.floor(at / GRID), PARTS[grid[at]])
    }
  }

  private paintMarks(variety: Variety) {
    const { red, ink } = MARKINGS[variety]
    const marked = (marks: Mark[], along: number, side: number) =>
      marks.some(
        ([at, middle, length, width]) =>
          ((along - at) / length) ** 2 + ((side * this.mirror - middle) / width) ** 2 <
          1 + 0.22 * Math.sin(along * 1.9 + side * 4),
      )
    for (let along = 0; along <= BODY; along += STEP) {
      const radius = bodyRadius(along)
      for (let offset = -radius; offset <= radius; offset += STEP) {
        const side = offset / radius
        if (marked(ink, along, side)) this.marks.push(PART.ink)
        else this.marks.push(marked(red, along, side) ? PART.red : PART.white)
      }
    }
  }

  /** Lit from the top left, with markings that bend along with the body. */
  private drawBody(pose: Pose, spine: SpinePoint[], set: (point: Point, part: number) => void) {
    let mark = 0
    for (let along = 0; along <= BODY; along += STEP) {
      const radius = bodyRadius(along)
      const { angle } = spine[Math.round(along)]
      const slope = Math.cos(angle) * 0.83 - Math.sin(angle) * 0.55
      for (let offset = -radius; offset <= radius; offset += STEP) {
        const side = offset / radius
        const shade = side * slope
        // The fin along the back is only a slim ridge in the darker tone.
        const ridge = along > 12 && along < 21 && Math.abs(offset) < 0.35
        let part = shade > 0.55 || ridge ? PART.whiteShade : PART.white
        const colour = this.marks[mark++]
        if (colour === PART.ink) {
          part = shade > 0.4 || ridge ? PART.inkShade : PART.ink
        } else if (colour === PART.red) {
          part = PART.red
          if (shade > 0.55 || ridge) part = PART.redShade
          else if (shade < -0.35 && shade > -0.75) part = PART.redLight
        }
        set(this.beside(spine, along, offset), part)
      }
    }
    for (const side of [-1, 1]) {
      set(this.beside(spine, 3.6, side * 2.4), PART.ink)
      const corner = this.beside(spine, 0.6, side * 1.3)
      set(move(corner, pose.heading + side * 0.7, 1.2 * SIZE), PART.fin3)
    }
  }

  /** Two soft lobes that get clearer towards the end. */
  private drawTail(spine: SpinePoint[], set: (point: Point, part: number) => void) {
    const start = BODY - 1.5
    for (let along = start; along < LENGTH; along += STEP) {
      const share = (along - start) / (LENGTH - start)
      const width = 1.2 + share * 5.2
      const notch = Math.max(0, share - 0.5) * 6.8
      for (let offset = -width; offset <= width; offset += STEP) {
        const edge = Math.abs(offset) / width
        if (Math.abs(offset) < notch || (share > 0.88 && edge > 0.93 - (share - 0.88) * 2)) {
          continue
        }
        const ray = Math.floor((offset / width) * 4 + 40) % 2
        set(this.beside(spine, along, offset), clearness(share * 0.85, ray))
      }
    }
  }

  /** A rounded fin that is swept back. */
  private drawFin(
    pose: Pose,
    spine: SpinePoint[],
    along: number,
    side: number,
    length: number,
    spread: number,
    sweep: number,
    set: (point: Point, part: number) => void,
  ) {
    const root = this.beside(spine, along, side * bodyRadius(along) * 0.75)
    const back = spine[Math.round(along)].angle + Math.PI
    // Paddles gently, folds back when swimming hard and spreads on the inside of a bend.
    const angle =
      sweep +
      Math.sin(pose.stroke * 0.5 + side * 0.6) * 0.14 -
      Math.min(1, pose.effort) * 0.2 +
      Math.max(-0.2, Math.min(0.2, side * pose.turning * 0.5))
    for (let turn = -1; turn <= 1; turn += 0.07) {
      const reach = length * (1 - (turn < 0 ? 0.42 : 0.18) * turn * turn)
      const ray = Math.floor((turn + 1) * 3.5) % 2
      const heading = back - side * (angle + turn * spread)
      for (let distance = 0; distance <= reach; distance += STEP) {
        const part = clearness(distance / length, distance > 2 ? ray : 0)
        set(move(root, heading, distance * SIZE), part)
      }
    }
  }

  /** The path with the wave that runs through a swimming body, growing towards the tail. */
  private spine({ head, trail, stroke, effort }: Pose): SpinePoint[] {
    const path = [head, ...trail].slice(0, LENGTH + 1)
    const swing = (0.8 + 2.6 * Math.min(1.2, effort)) * SIZE
    return path.map((point, index) => {
      const ahead = path[Math.max(0, index - 2)]
      const behind = path[Math.min(path.length - 1, index + 2)]
      const angle = Math.atan2(ahead.y - behind.y, ahead.x - behind.x)
      const share = 0.05 + 0.95 * (index / LENGTH) ** 1.7
      const wave = Math.sin(stroke - index * 0.14) * swing * share
      return { ...move(point, angle + Math.PI / 2, wave), angle }
    })
  }

  /** A place on the koi: how far along it, also between two points, and how far to the side. */
  private beside(spine: SpinePoint[], along: number, offset: number): Point {
    const index = Math.min(spine.length - 2, Math.floor(along))
    const [from, to] = [spine[index], spine[index + 1]]
    const share = along - index
    const wide = offset * SIZE
    return {
      x: from.x + (to.x - from.x) * share - Math.sin(from.angle) * wide,
      y: from.y + (to.y - from.y) * share + Math.cos(from.angle) * wide,
    }
  }
}
