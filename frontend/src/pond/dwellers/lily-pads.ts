import { overlaps, seeded, type Point, type Rect } from '../geometry'
import { tone } from '../palette'
import type { PondLayout } from '../pond-layout'
import { type Bridge, isNearBridge } from './bridge'
import { type Drawing, paintDrawing, shadowOf } from './drawing'
import type { Dweller, Moment, Paint } from './dweller'
import { paintPicture, shapeTelevision, TELEVISION_RADIUS } from './television'

const LEAF = { vein: tone(0.2), middle: tone(0.29), rim: tone(0.4), light: tone(0.56) }
const FLOWER = { petal: tone(1), inner: tone(0.78), heart: tone(0.5) }

/** Where the shadow of a lily pad lies, seen from the leaf. */
const PAD_SHADOW: Point = { x: 2, y: 3 }

interface Pad extends Point {
  radius: number
  turn: number
  /** How much it rocks because of a koi below. */
  rocking: number
  /** The shadow does not rock. */
  leaf: Drawing
  shadow: Drawing
  /** Only a television set has one. */
  television?: { index: number; slope: number }
}

/** Works out the pixels of a round leaf with a notch, and of the flower on it. */
const shapePad = (radius: number, turn: number, flower: boolean) => {
  const leaf: Drawing = []
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      const distance = Math.hypot(dx, dy)
      const angle = (Math.atan2(dy, dx) + turn + Math.PI * 16) % (Math.PI * 2)
      if (distance > radius + 0.3 || (angle < 0.5 && distance > 1.5)) continue
      let colour = LEAF.middle
      if (distance > radius - 1) colour = dx + dy < -radius * 0.5 ? LEAF.light : LEAF.rim
      else if (distance > 2 && angle % 0.9 < 1.05 / distance) colour = LEAF.vein
      leaf.push(dx, dy, colour)
    }
  }
  const shadow = shadowOf(leaf, PAD_SHADOW.x, PAD_SHADOW.y)
  if (flower) {
    for (let dy = -6; dy <= 6; dy++) {
      for (let dx = -6; dx <= 6; dx++) {
        const distance = Math.hypot(dx, dy)
        const reach = 3.4 + 2.8 * Math.abs(Math.cos(Math.atan2(dy, dx) * 4))
        if (distance > reach) continue
        leaf.push(dx + 1, dy - 1, distance < 1.6 ? FLOWER.heart : distance < 3.3 ? FLOWER.inner : FLOWER.petal)
      }
    }
  }
  return { leaf, shadow }
}

/** How far a television set drifts to each side, in pond pixels. */
const DRIFT = 5

/** A pond this large, in pond pixels, has one leaf or television set. */
const WATER_PER_PAD = 14000
/** Pads are placed band by band, so that those further up stay when the page grows. */
const BAND = 64

/** Looks for free water all over the pond, always the same for the same page. */
const scatter = ({ width, height, top }: PondLayout, isTaken: (x: number, y: number, radius: number) => boolean) => {
  const found: { x: number; y: number; radius: number; index: number }[] = []
  const perBand = (width * BAND) / WATER_PER_PAD
  for (let band = 0; top + 24 + band * BAND < height - 16; band++) {
    const random = seeded(99 + band * 7)
    for (let index = Math.floor(band * perBand); index < Math.floor((band + 1) * perBand); index++) {
      const radius = isTelevision(index) ? TELEVISION_RADIUS + DRIFT : [12, 8, 16][index % 3]
      for (let attempt = 0; attempt < 40; attempt++) {
        // Leaves may reach over the edge of the page, but half a television set is hard to make out.
        const margin = isTelevision(index) ? radius : 0
        const x = Math.round(margin + random() * (width - margin * 2))
        const y = Math.round(top + 24 + (band + random()) * BAND)
        const isClose = found.slice(-8).some((other) => Math.hypot(other.x - x, other.y - y) < other.radius + radius + 14)
        if (y > height - 16 || isTaken(x, y, radius) || isClose) continue
        found.push({ x, y, radius, index })
        break
      }
    }
  }
  return found
}

/** Every second one is a television set. */
const isTelevision = (index: number) => index % 2 === 0

const placePads = (layout: PondLayout, bridge?: Bridge): Pad[] => {
  const { calm, names } = layout
  const isTaken = (x: number, y: number, radius: number) => {
    const size = radius * 2 + 7
    const area = { x: x - radius - 2, y: y - radius - 2, width: size, height: size }
    return isNearBridge(x, y, bridge, radius + 5) || [...calm, ...names].some((rect) => overlaps(area, rect))
  }
  return scatter(layout, isTaken).map(({ x, y, radius, index }) => {
    const pad = { x, y, radius, turn: index * 2.1, rocking: 0 }
    if (!isTelevision(index)) return { ...pad, ...shapePad(radius, pad.turn, index % 4 === 1) }
    const set = index / 2
    const { slope, ...shape } = shapeTelevision(set)
    return { ...pad, ...shape, television: { index: set, slope } }
  })
}

/** Lily pads and television sets. They rock while a koi swims below, and the sets drift around their place. */
export class LilyPads implements Dweller {
  private readonly pads: Pad[]

  constructor(layout: PondLayout, bridge?: Bridge) {
    this.pads = placePads(layout, bridge)
  }

  /** The water that the television sets need for themselves. */
  get televisions(): Rect[] {
    return this.pads
      .filter(({ television }) => television)
      .map(({ x, y, radius }) => ({ x: x - radius, y: y - radius, width: radius * 2, height: radius * 1.6 }))
  }

  advance({ seconds, koi }: Moment) {
    for (const pad of this.pads) {
      const touched = koi.some((body) => body.some(({ x, y }) => Math.hypot(x - pad.x, y - pad.y) < pad.radius + 3))
      pad.rocking += ((touched ? 1 : 0) - pad.rocking) * Math.min(1, seconds * (touched ? 3 : 0.8))
    }
  }

  draw(paint: Paint, time: number) {
    for (const pad of this.pads) this.drawPad(pad, paint, time)
  }

  private drawPad({ x, y, turn, rocking, leaf, shadow, television }: Pad, paint: Paint, time: number) {
    const drift = television ? DRIFT : 0
    const placeX = x + Math.round(Math.sin(time * 0.23 + turn) * drift)
    const placeY = y + Math.round(Math.cos(time * 0.31 + turn) * drift * 0.5)
    const left = placeX + Math.round(Math.sin(time * 2.3 + turn) * rocking * 1.4)
    const top = placeY + Math.round(Math.cos(time * 2.9 + turn) * rocking * 1.2)
    paintDrawing(shadow, placeX, placeY, paint)
    paintDrawing(leaf, left, top, paint)
    if (television) paintPicture(television.index, television.slope, left, top, paint, time)
  }
}
