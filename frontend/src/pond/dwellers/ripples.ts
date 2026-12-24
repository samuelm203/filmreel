import { isNear, type Point } from '../geometry'
import { tone } from '../palette'
import type { PondLayout } from '../pond-layout'
import type { Dweller, Moment, Paint } from './dweller'

const RIPPLE = tone(0.27)

const RIPPLE_TIME = 5

/** Rings on the water, from strong beats of the koi and now and then on their own. */
export class Ripples implements Dweller {
  private ripples: (Point & { age: number })[] = []

  private readonly layout: PondLayout
  private readonly random: () => number

  constructor(layout: PondLayout, random: () => number) {
    this.layout = layout
    this.random = random
  }

  advance({ seconds, kicks }: Moment) {
    for (const { x, y } of kicks) this.addRipple(x, y)
    if (this.random() < seconds * 0.12) {
      this.addRipple(this.random() * this.layout.width, this.random() * this.layout.height)
    }
    this.ripples.forEach((ripple) => (ripple.age += seconds))
    this.ripples = this.ripples.filter(({ age }) => age < RIPPLE_TIME)
  }

  draw(paint: Paint) {
    for (const ripple of this.ripples) this.drawRipple(ripple, paint)
  }

  private addRipple(x: number, y: number) {
    if (isNear(x, y, this.layout.calm, 20) || y < this.layout.top + 14) return
    this.ripples.push({ x, y, age: 0 })
  }

  private drawRipple({ x, y, age }: Point & { age: number }, paint: Paint) {
    for (const radius of [age * 6, age * 6 - 8]) {
      // Thins out as it grows, until only a few dots are left.
      const dots = Math.round(radius * 4.4 * (1 - age / RIPPLE_TIME))
      for (let dot = 0; dot < dots; dot++) {
        const angle = (dot / dots) * Math.PI * 2
        const left = Math.round(x + Math.cos(angle) * radius)
        const top = Math.round(y + Math.sin(angle) * radius * 0.7)
        if (!isNear(left, top, this.layout.calm, 3)) paint(left, top, RIPPLE)
      }
    }
  }
}
