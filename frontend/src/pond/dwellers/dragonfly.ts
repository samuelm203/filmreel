import { distanceTo, type Point } from '../geometry'
import { tone } from '../palette'
import type { PondLayout } from '../pond-layout'
import { type Dweller, type Moment, type Paint, SHADOW } from './dweller'

const WING = tone(0.6)
const BODY = tone(1)

const DRAGONFLY_SPEED = 52
/** Where the shadow of the dragonfly lies, seen from the dragonfly. */
const DRAGONFLY_SHADOW: Point = { x: 5, y: 8 }

/** Crosses the pond now and then on a line that leads past all texts. */
export class Dragonfly implements Dweller {
  private flight?: Point & { heading: number; left: number }
  /** In how many seconds it comes again. */
  private next = 6

  private readonly layout: PondLayout
  private readonly random: () => number

  constructor(layout: PondLayout, random: () => number) {
    this.layout = layout
    this.random = random
  }

  advance({ seconds, time }: Moment) {
    const { width, height, top, calm, names } = this.layout
    if (!this.flight) {
      this.next -= seconds
      if (this.next > 0) return
      this.next = 14 + this.random() * 16
      for (let attempt = 0; attempt < 30; attempt++) {
        const fromLeft = this.random() < 0.5
        const start = {
          x: fromLeft ? -8 : width + 8,
          y: top + 10 + this.random() * (height - top),
        }
        const heading = (fromLeft ? 0 : Math.PI) + (this.random() - 0.5) * 1.2
        const left = (width + 16) / Math.abs(Math.cos(heading))
        let clear = true
        for (let way = 0; way < left && clear; way += 5) {
          const x = start.x + Math.cos(heading) * way
          const y = start.y + Math.sin(heading) * way
          clear = ![...calm, ...names].some(
            (rect) => distanceTo(x, y, rect) < 8 || distanceTo(x + DRAGONFLY_SHADOW.x, y + DRAGONFLY_SHADOW.y, rect) < 3,
          )
        }
        if (clear) {
          this.flight = { ...start, heading, left }
          return
        }
      }
      return
    }
    // Darts forward and hovers in turns.
    const step = DRAGONFLY_SPEED * seconds * Math.max(0.08, Math.sin(time * 1.7) + 0.35)
    this.flight.x += Math.cos(this.flight.heading) * step
    this.flight.y += Math.sin(this.flight.heading) * step
    this.flight.left -= step
    if (this.flight.left < 0) this.flight = undefined
  }

  draw(paint: Paint, time: number) {
    if (!this.flight) return
    const { x, y, heading } = this.flight
    const dot = (along: number, across: number, colour: number, dx = 0, dy = 0) =>
      paint(
        Math.round(x + Math.cos(heading) * along - Math.sin(heading) * across) + dx,
        Math.round(y + Math.sin(heading) * along + Math.cos(heading) * across) + dy,
        colour,
      )
    const beat = Math.floor(time * 15) % 2
    for (let along = -7; along <= 2; along++) {
      dot(along, 0, SHADOW, DRAGONFLY_SHADOW.x, DRAGONFLY_SHADOW.y)
    }
    for (const side of [-1, 1]) {
      for (let across = 1; across <= 6; across++) {
        dot(1 + across * (beat ? 0.35 : 0.1), across * side, WING)
        dot(-1 - across * (beat ? 0.1 : 0.35), across * side, WING)
      }
    }
    for (let along = -7; along <= 2; along += 0.5) dot(along, 0, BODY)
    dot(3, 1, BODY)
    dot(3, -1, BODY)
  }
}
