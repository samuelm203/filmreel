import { isNear, type Point } from '../geometry'
import { tone } from '../palette'
import type { PondLayout } from '../pond-layout'
import { type Bridge, isNearBridge } from './bridge'
import type { Dweller, Paint } from './dweller'

const [DARK, MIDDLE, LIGHT] = [tone(0.14), tone(0.4), tone(0.52)]

interface Blade extends Point {
  length: number
  lean: number
  head: boolean
}

/** Clumps that stand in the water along the bank and sway. */
export class Reeds implements Dweller {
  private readonly blades: Blade[] = []

  constructor(layout: PondLayout, random: () => number, bridge?: Bridge) {
    const { width, top, calm } = layout
    const clumps = [0.02, 0.44, 0.52, 0.72, 0.9, 0.97]
    for (const clump of clumps) {
      const count = 5 + Math.floor(random() * 4)
      for (let blade = 0; blade < count; blade++) {
        // All blades of a clump grow from nearly the same place and lean apart.
        const spread = ((blade + random() * 0.6) / count) * 2 - 1
        const x = Math.round(clump * width + spread * 5)
        const y = top + 9 + Math.round(random() * 4)
        const length = 15 + random() * 11 - Math.abs(spread) * 4
        const lean = spread * 15
        const head = Math.abs(spread) < 0.7 && random() < 0.45
        const free = !isNearBridge(x, y, bridge, 4) && !isNearBridge(x + lean, y - length, bridge, 4)
        if (free && !isNear(x, y, calm, 3)) this.blades.push({ x, y, length, lean, head })
      }
    }
    this.blades.sort((a, b) => a.y - b.y)
  }

  draw(paint: Paint, time: number) {
    for (const blade of this.blades) this.drawBlade(blade, paint, time)
  }

  private drawBlade({ x, y, length, lean, head }: Blade, paint: Paint, time: number) {
    const sway = Math.sin(time * 0.9 + x * 0.12) * 1.6
    for (let step = 0; step < length; step++) {
      const share = step / length
      const px = Math.round(x + (lean + sway) * share * share)
      const tip = head && share > 0.68
      paint(px, y - step, tip ? DARK : share > 0.45 ? LIGHT : MIDDLE)
      if (tip ? share < 0.94 : share < 0.55) paint(px + 1, y - step, DARK)
    }
  }
}
