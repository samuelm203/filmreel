import { distanceTo, isNear, seeded, type Point } from './geometry'
import { type Bridge, isNearBridge, paintBridge, placeBridge } from './dwellers/bridge'
import { Dragonfly } from './dwellers/dragonfly'
import type { Dweller, Paint } from './dwellers/dweller'
import { Flotsam } from './dwellers/flotsam'
import { LilyPads } from './dwellers/lily-pads'
import { Reeds } from './dwellers/reeds'
import { Ripples } from './dwellers/ripples'
import { bankTone, shade, tone } from './palette'
import type { PondLayout } from './pond-layout'

/** From the deepest to the shallowest water, and the same places with sunlight on them. */
const WATER = [shade(0.16), tone(0), tone(0.045), tone(0.09)]
const LIT = [tone(0.02), tone(0.07), tone(0.13), tone(0.18)]
const PEBBLE = { dark: shade(0.12), middle: tone(0.13), light: tone(0.2) }
const STONE = { dark: tone(0.24), middle: tone(0.4), light: tone(0.6) }
const BANK = bankTone(0)
const BANK_EDGE = bankTone(0.3)

/** Side of the noise tiles. They repeat without a seam. */
const TILE = 128

/** Distance around texts without pebbles or moving light. */
const QUIET = 9

/** Distance from texts at which the water is as lively as anywhere. */
const STILL = 38

/** Soft hills and valleys from about -1 to 1. */
const noiseTile = (random: () => number, cells: number): Float32Array => {
  const slopes = Array.from({ length: cells * cells }, () => random() * Math.PI * 2)
  const smooth = (share: number) => share * share * (3 - 2 * share)
  return Float32Array.from({ length: TILE * TILE }, (_, at) => {
    const x = ((at % TILE) / TILE) * cells
    const y = (Math.floor(at / TILE) / TILE) * cells
    const [left, top] = [Math.floor(x), Math.floor(y)]
    const [dx, dy] = [x - left, y - top]
    const corner = (cx: number, cy: number) => {
      const slope = slopes[((top + cy) % cells) * cells + ((left + cx) % cells)]
      return Math.cos(slope) * (dx - cx) + Math.sin(slope) * (dy - cy)
    }
    const upper = corner(0, 0) + (corner(1, 0) - corner(0, 0)) * smooth(dx)
    const lower = corner(0, 1) + (corner(1, 1) - corner(0, 1)) * smooth(dx)
    return (upper + (lower - upper) * smooth(dy)) * 1.6
  })
}

/** Lets everything through except what would cover one of the texts, or lies outside the pond. */
const sparing = ({ width, height, calm }: Pick<PondLayout, 'width' | 'height' | 'calm'>) => {
  const open = new Uint8Array(width * height).fill(1)
  const rows = (from: number, to: number, most: number) => [Math.max(0, Math.floor(from)), Math.min(most, Math.ceil(to))] as const
  for (const { x, y, width: wide, height: tall } of calm) {
    const [left, right] = rows(x, x + wide, width)
    const [top, bottom] = rows(y, y + tall, height)
    for (let row = top; row < bottom; row++) open.fill(0, row * width + left, row * width + right)
  }
  return (paint: Paint): Paint =>
    (x, y, colour) => {
      if (x >= 0 && x < width && y >= 0 && y < height && open[y * width + x]) paint(x, y, colour)
    }
}

/** Everything in and around the water except the koi. */
export class Scenery {
  /** The water with everything that lies below the koi. */
  readonly ground: Uint8Array
  private readonly floor: Uint8Array
  private readonly sunny: Uint8Array
  private readonly light: Uint8Array
  private readonly tiles: [Float32Array, Float32Array]

  /** What never moves above the koi, by position in the picture. */
  private readonly above = new Map<number, number>()
  /** The same as x, y and colour in turns, which is faster to draw. */
  private readonly fixed: number[] = []
  private readonly bridge?: Bridge
  private readonly spare: (paint: Paint) => Paint
  private readonly toGround: Paint
  private readonly cover: Paint
  /** In the order in which they are drawn. What is fixed lies between the last two groups. */
  private readonly dwellers: Record<'belowKoi' | 'onWater' | 'onTop', Dweller[]>
  private readonly layout: PondLayout
  private readonly flotsam: Flotsam
  private time: number
  /** Only these rows are in view. */
  private rows: [from: number, to: number]

  /** The pond is the same every time. Only what moves in it is up to chance, and goes on from the earlier scenery. */
  constructor(layout: PondLayout, earlier?: Scenery, chance: () => number = Math.random) {
    this.layout = layout
    this.time = earlier?.time ?? 0
    const { width, height } = layout
    const random = seeded(4711)
    this.floor = new Uint8Array(width * height)
    this.sunny = new Uint8Array(width * height)
    this.ground = new Uint8Array(width * height)
    this.light = new Uint8Array(width * height)
    this.spare = sparing(layout)
    this.toGround = this.spare((x, y, colour) => {
      this.floor[y * width + x] = this.sunny[y * width + x] = colour
    })
    this.cover = this.spare((x, y, colour) => this.above.set(y * width + x, colour))
    this.tiles = [noiseTile(random, 5), noiseTile(random, 7)]
    this.rows = [0, height]
    this.bridge = placeBridge(layout)
    const pads = new LilyPads(layout, this.bridge)
    this.flotsam = new Flotsam(layout, pads.televisions, seeded(815), earlier?.flotsam)
    this.paintWater(noiseTile(random, 4))
    this.paintPebbles(random)
    if (this.bridge) paintBridge(this.bridge, this.toGround, this.cover)
    this.paintBank(random)
    this.dwellers = {
      belowKoi: [new Ripples(layout, chance)],
      onWater: [pads, this.flotsam],
      onTop: [new Reeds(layout, random, this.bridge), new Dragonfly(layout, chance)],
    }
    this.above.forEach((colour, at) => {
      this.fixed.push(at % width, Math.floor(at / width), colour)
    })
    this.moveLight()
  }

  /** Limits the moving light to the rows in view. */
  setView(from: number, to: number) {
    this.rows = [from, to]
  }

  advance(seconds: number, koi: Point[][], kicks: Point[]) {
    const before = this.time
    this.time += seconds
    // The light drifts so slowly that ten steps a second are enough.
    if (Math.floor(before * 10) !== Math.floor(this.time * 10)) this.moveLight()
    const moment = { seconds, time: this.time, koi, kicks }
    const { belowKoi, onWater, onTop } = this.dwellers
    for (const dweller of [...belowKoi, ...onWater, ...onTop]) dweller.advance?.(moment)
  }

  drawBelow(paint: Paint) {
    this.draw(this.dwellers.belowKoi, this.spare(paint))
  }

  drawAbove(paint: Paint) {
    const spared = this.spare(paint)
    this.draw(this.dwellers.onWater, spared)
    for (let at = 0; at < this.fixed.length; at += 3) {
      paint(this.fixed[at], this.fixed[at + 1], this.fixed[at + 2])
    }
    this.draw(this.dwellers.onTop, spared)
  }

  private draw(dwellers: Dweller[], paint: Paint) {
    for (const dweller of dwellers) dweller.draw(paint, this.time)
  }

  /** Deep and shallow water with dotted borders. Around the texts it is always the same. */
  private paintWater(depth: Float32Array) {
    const { width, height, calm: allTexts } = this.layout
    const dots = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5]
    for (let y = 0; y < height; y++) {
      // Farther away, a text makes no difference. A long reel has many rows without any.
      const texts = allTexts.filter((text) => y > text.y - STILL && y < text.y + text.height + STILL)
      for (let x = 0; x < width; x++) {
        const at = y * width + x
        let near = Infinity
        for (const rect of texts) near = Math.min(near, distanceTo(x, y, rect))
        const calm = Math.min(1, Math.max(0, (near - 3) / (STILL - 3)))
        const noise = depth[(Math.floor(y / 2.7) % TILE) * TILE + (Math.floor(x / 2.7) % TILE)]
        const shore = Math.max(0, 1 - y / 60) * 0.9
        const dither = (dots[(y % 4) * 4 + (x % 4)] / 16 - 0.5) * 0.4
        const level = 1.5 + (noise * 1.9 + shore) * calm + (calm ? dither : 0)
        const step = Math.max(0, Math.min(WATER.length - 1, Math.floor(level)))
        this.floor[at] = WATER[step]
        this.sunny[at] = LIT[step]
        this.light[at] = near < QUIET ? 0 : near < QUIET * 3 ? 1 : 2
      }
    }
  }

  private paintPebbles(random: () => number) {
    const { width, height, top } = this.layout
    for (let group = 0; group < (width * height) / 10000; group++) {
      const center = { x: random() * width, y: top + 8 + (group + random()) * (10000 / width) }
      const count = 3 + Math.floor(random() * 5)
      for (let pebble = 0; pebble < count; pebble++) {
        const x = Math.round(center.x + (random() - 0.5) * 36)
        const y = Math.round(center.y + (random() - 0.5) * 20)
        const radius = 1.6 + random() * 3
        if (isNear(x, y, this.layout.calm, QUIET + 3)) continue
        this.stone(x, y, radius * 1.3, radius, PEBBLE, this.toGround)
      }
    }
  }

  /** An oval stone with light from the top left. */
  private stone(x: number, y: number, wide: number, high: number, { dark, middle, light }: typeof STONE, paint: Paint) {
    for (let dy = -Math.ceil(high); dy <= high; dy++) {
      for (let dx = -Math.ceil(wide); dx <= wide; dx++) {
        if ((dx / wide) ** 2 + (dy / high) ** 2 > 1) continue
        const slope = dx / wide + (dy / high) * 1.4
        paint(x + dx, y + dy, slope > 0.75 ? dark : slope < -0.7 ? light : middle)
      }
    }
  }

  /** The bank with stones along the water. */
  private paintBank(random: () => number) {
    const { width, top } = this.layout
    const edge = (x: number) => top - 5 + Math.round(3 * Math.sin(x / 17) + 2.6 * Math.sin(x / 7))
    const onBridge = (x: number) => isNearBridge(x, top, this.bridge, 6)
    for (let x = 0; x < width; x++) {
      const depth = edge(x)
      for (let y = 0; y < depth; y++) {
        if (this.above.has(y * width + x)) continue
        this.cover(x, y, y >= depth - 1 ? BANK_EDGE : BANK)
      }
    }
    for (let x = 3; x < width; x += 7 + random() * 23) {
      const [wide, high] = [4 + random() * 6, 2.7 + random() * 3]
      const at = Math.round(x)
      if (onBridge(at)) continue
      this.stone(at, edge(at) + 1, wide, high, STONE, this.cover)
      x += wide
    }
  }

  /** Bright lines where two drifting patterns meet, like sunlight through small waves. */
  private moveLight() {
    const { floor, sunny, light, ground, time } = this
    const { width } = this.layout
    const [from, to] = this.rows
    const [first, second] = this.tiles
    const [ax, ay] = [Math.floor(time * 1.7), Math.floor(time * 0.9)]
    const [bx, by] = [Math.floor(time * 1.3), Math.floor(time * 1.1)]
    ground.set(floor.subarray(from * width, to * width), from * width)
    for (let y = from; y < to; y++) {
      const rowA = ((y + ay) & (TILE - 1)) * TILE
      const rowB = ((y - by) & (TILE - 1)) * TILE
      for (let x = 0; x < width; x++) {
        const at = y * width + x
        if (!light[at]) continue
        const wave = first[rowA + ((x + ax) & (TILE - 1))]
        const gap = wave - second[rowB + ((x - bx) & (TILE - 1))]
        // Wider where the wave is high, and gone where it is low, so the lines break up.
        const reach = light[at] * 0.075 * (wave + 0.25)
        if (gap < reach && gap > -reach) ground[at] = sunny[at]
      }
    }
  }
}
