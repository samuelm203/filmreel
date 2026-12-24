import { overlaps, seeded, type Point } from '../geometry'
import { tone } from '../palette'
import type { PondLayout } from '../pond-layout'
import { type Dweller, type Moment, type Paint, SHADOW } from './dweller'

const LEAF = { vein: tone(0.2), middle: tone(0.29), rim: tone(0.4), light: tone(0.56) }
const FLOWER = { petal: tone(1), inner: tone(0.78), heart: tone(0.5) }

/** Where the shadow of a lily pad lies, seen from the leaf. */
const PAD_SHADOW: Point = { x: 2, y: 3 }

interface Pad extends Point {
  radius: number
  turn: number
  /** How much it rocks because of a koi below. */
  rocking: number
  /** Its pixels relative to the middle: x, y and colour in turns. The shadow stays in place. */
  leaf: number[]
  shadow: number[]
}

/** Works out the pixels of a round leaf with a notch, and of the flower on it. */
const shapePad = (radius: number, turn: number, flower: boolean) => {
  const leaf: number[] = []
  const shadow: number[] = []
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      const distance = Math.hypot(dx, dy)
      const angle = (Math.atan2(dy, dx) + turn + Math.PI * 16) % (Math.PI * 2)
      if (distance > radius + 0.3 || (angle < 0.5 && distance > 1.5)) continue
      let colour = LEAF.middle
      if (distance > radius - 1) colour = dx + dy < -radius * 0.5 ? LEAF.light : LEAF.rim
      else if (distance > 2 && angle % 0.9 < 1.05 / distance) colour = LEAF.vein
      leaf.push(dx, dy, colour)
      shadow.push(dx + PAD_SHADOW.x, dy + PAD_SHADOW.y, SHADOW)
    }
  }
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

/** A pond this large, in pond pixels, has one leaf. */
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
      const radius = [12, 8, 16][index % 3]
      for (let attempt = 0; attempt < 40; attempt++) {
        const x = Math.round(random() * width)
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

const placePads = (layout: PondLayout): Pad[] => {
  const { calm, names } = layout
  const isTaken = (x: number, y: number, radius: number) => {
    const size = radius * 2 + 7
    const area = { x: x - radius - 2, y: y - radius - 2, width: size, height: size }
    return [...calm, ...names].some((rect) => overlaps(area, rect))
  }
  return scatter(layout, isTaken).map(({ x, y, radius, index }) => ({
    x,
    y,
    radius,
    turn: index * 2.1,
    rocking: 0,
    ...shapePad(radius, index * 2.1, index % 4 === 1),
  }))
}

/** Lily pads. They rock while a koi swims below. */
export class LilyPads implements Dweller {
  private readonly pads: Pad[]

  constructor(layout: PondLayout) {
    this.pads = placePads(layout)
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

  private drawPad({ x, y, turn, rocking, leaf, shadow }: Pad, paint: Paint, time: number) {
    const left = x + Math.round(Math.sin(time * 2.3 + turn) * rocking * 1.4)
    const top = y + Math.round(Math.cos(time * 2.9 + turn) * rocking * 1.2)
    for (let at = 0; at < shadow.length; at += 3) {
      paint(x + shadow[at], y + shadow[at + 1], shadow[at + 2])
    }
    for (let at = 0; at < leaf.length; at += 3) {
      paint(left + leaf[at], top + leaf[at + 1], leaf[at + 2])
    }
  }
}
