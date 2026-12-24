/** The same numbers every time, so that the pond stays the same when it is drawn again. */
export const seeded = (seed: number) => () => {
  seed = (seed * 16807) % 2147483647
  return seed / 2147483647
}

/** All lengths are in pond pixels, all times in seconds. */
export interface Point {
  x: number
  y: number
}

export interface Rect extends Point {
  width: number
  height: number
}

export const inside = ({ x, y }: Point, rect: Rect, margin: number) =>
  x > rect.x - margin && x < rect.x + rect.width + margin && y > rect.y - margin && y < rect.y + rect.height + margin

export const move = ({ x, y }: Point, heading: number, distance: number): Point => ({
  x: x + Math.cos(heading) * distance,
  y: y + Math.sin(heading) * distance,
})

/** Like Math.hypot, which is much slower. */
const length = (x: number, y: number) => Math.sqrt(x * x + y * y)

export const distanceTo = (x: number, y: number, rect: Rect) =>
  length(Math.max(rect.x - x, 0, x - rect.x - rect.width), Math.max(rect.y - y, 0, y - rect.y - rect.height))

/** Whether a place is closer than the distance to one of the rects. */
export const isNear = (x: number, y: number, rects: Rect[], distance: number) =>
  rects.some((rect) => distanceTo(x, y, rect) < distance)

export const overlaps = (a: Rect, b: Rect) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
