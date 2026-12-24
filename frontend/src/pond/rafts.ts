import type { Point, Rect } from './geometry'

/** Something that floats. Its place is seen from the pond, in px like everything here. */
type Raft = Rect & {
  element: HTMLElement
  /** From 0 to 1, how much it rocks because of a koi below. */
  rocking: number
  isPushed: boolean
  /** The side on which the koi pushed. */
  side: 1 | -1
}

/** Rafts further than this from the screen keep still, because nobody sees them. */
const MARGIN = 80

/** Lets posters float: they drift slowly, and rock whenever a koi swims below. Their texts stay still. */
export class Rafts {
  private readonly parent: HTMLElement
  private rafts: Raft[] = []

  constructor(parent: HTMLElement) {
    this.parent = parent
  }

  measure(area: DOMRect) {
    const known = new Map(this.rafts.map((raft) => [raft.element, raft]))
    this.rafts = [...this.parent.querySelectorAll<HTMLElement>('[data-pond=raft]')].map((element) => {
      const { transform } = element.style
      element.style.transform = ''
      const { left, top, width, height } = element.getBoundingClientRect()
      element.style.transform = transform
      const { rocking = 0, isPushed = false, side = 1 } = known.get(element) ?? {}
      return { element, x: left - area.left, y: top - area.top, width, height, rocking, isPushed, side }
    })
  }

  /** Moves on, given places along the koi, and returns where a raft has just stirred the water. */
  drift(seconds: number, time: number, koi: Point[]): Point[] {
    const screenTop = -this.parent.getBoundingClientRect().top
    const splashes: Point[] = []
    this.rafts.forEach((raft, index) => {
      const { element, x, y, width, height } = raft
      if (y > screenTop + innerHeight + MARGIN || y + height < screenTop - MARGIN) return
      const below = koi.find((point) => point.x > x + 6 && point.x < x + width - 6 && point.y > y + 6 && point.y < y + height - 6)
      if (below && !raft.isPushed) {
        raft.side = below.x < x + width / 2 ? -1 : 1
        splashes.push({ x: raft.side < 0 ? x - 4 : x + width + 4, y: y + height * 0.8 })
      }
      raft.isPushed = !!below
      raft.rocking += ((below ? 1 : 0) - raft.rocking) * Math.min(1, seconds * (below ? 2.4 : 0.7))

      // Every raft is at another point of the same movement.
      const own = index * 1.7
      const { rocking, side } = raft
      const right = Math.sin(time * 0.7 + own) * 2 + Math.sin(time * 2.3 + own) * 3 * rocking
      const down = Math.cos(time * 0.9 + own) * 2.5 - 7 * rocking
      const turn = Math.sin(time * 0.6 + own) * 0.8 + (side * 2.4 + Math.sin(time * 2.6 + own) * 1.6) * rocking
      element.style.transform = `translate(${right.toFixed(2)}px, ${down.toFixed(2)}px) rotate(${turn.toFixed(2)}deg)`
    })
    return splashes
  }

  rest() {
    for (const { element } of this.rafts) element.style.transform = ''
  }
}
