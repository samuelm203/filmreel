import { distanceTo, type Point } from '../geometry'
import { accentTone, fixed, tone } from '../palette'
import type { PondLayout } from '../pond-layout'
import { type Paint, SHADOW } from './dweller'

export interface Bridge {
  /** Points along the middle, close together, each with its direction and distance from the start. */
  path: (Point & { heading: number; way: number })[]
  /** Half the width with both edges. */
  half: number
}

/** A curved bridge, or none where a text or a poster is in the way. */
export const placeBridge = ({ width, calm, names }: PondLayout): Bridge | undefined => {
  const half = 11
  // From the bank to the right edge, steep at first and then flatter.
  const place = (share: number): Point => ({
    x: width * (0.585 + 0.45 * share),
    y: width * 0.165 * share ** 0.68 - 14,
  })

  const count = width * 3
  const path: Bridge['path'] = []
  let way = 0
  for (let step = 0; step < count; step++) {
    const point = place(step / count)
    const next = place((step + 1) / count)
    path.push({ ...point, way, heading: Math.atan2(next.y - point.y, next.x - point.x) })
    way += Math.hypot(next.x - point.x, next.y - point.y)
  }
  const end = path[path.length - 1].y + half + 1
  const texts = [...calm, ...names].filter((text) => text.y < end)
  const free = path.every(({ x, y }) => texts.every((text) => distanceTo(x, y, text) > half + 1))
  return free ? { path, half } : undefined
}

export const isNearBridge = (x: number, y: number, bridge: Bridge | undefined, distance: number): boolean =>
  !!bridge &&
  // Most of a long pond lies far below the bridge.
  y < bridge.path[bridge.path.length - 1].y + bridge.half + distance &&
  bridge.path.some((point) => Math.hypot(point.x - x, point.y - y) < bridge.half + distance)

const FILM = { base: fixed('#241c20'), edge: tone(0.5), hole: tone(0.95) }

/** By letter in the pictures below. */
const PAINTS: Record<string, number> = {
  w: fixed('#fffaf0'),
  r: fixed('#ed4b24'),
  k: fixed('#1d1719'),
  a: accentTone(0),
  b: accentTone(0.45),
  l: tone(0.95),
  m: tone(0.7),
  n: tone(0.42),
  o: tone(0.18),
}

/** What the frames show, in turns: a sunset, a koi, a house by night, mountains, a water lily and a sailing boat. */
const FRAMES = [
  [
    'aaaaaaaaaaaaaaaaa',
    'aaaaaaaaaaaaaaaaa',
    'aaaaaaawwwaaaaaaa',
    'aaaaawwwwwwwaaaaa',
    'aaaaawwwwwwwaaaaa',
    'aaaawwwwwwwwwaaaa',
    'aaaawwwwwwwwwaaaa',
    'bbbbbbbbbbbbbbbbb',
    'bbbbbwwwwwwwbbbbb',
    'bbbbbbbbbbbbbbbbb',
    'bbbbbbwwwwwbbbbbb',
    'bbbbbbbbbbbbbbbbb',
    'bbbbbbbbbbbbbbbbb',
  ],
  [
    'mmmmmmmmmmmmmmmmm',
    'mmmmmmmmmmmmmmmmm',
    'mmmmmmmmwwmmmmmmm',
    'mwwmmmmwwwmmmmmmm',
    'mmwwmmwwrrrwwmmmm',
    'mmmwwwwrrrrwwwrmm',
    'mmmmwwwwrrwwwrrkm',
    'mmmwwwwwwwwwwwrrm',
    'mmwwmmwwwwwwwwmmm',
    'mwwmmmmmwwmmmmmmm',
    'mmmmmmmmmwwmmmmmm',
    'mmmmmmmmmmmmmmmmm',
    'mmmmmmmmmmmmmmmmm',
  ],
  [
    'ooooooooooooooooo',
    'ooloooooooooowwoo',
    'ooooooooooooowwoo',
    'oooooooollooooooo',
    'oooooooooooolooooo',
    'oolooornoooooooooo',
    'ooooorrrrnoooooolo',
    'oooorrrrrrrooooooo',
    'ooorrrrrrrrroooooo',
    'oooowwwwwwwoooooo',
    'oooowaawkkwoooooo',
    'nnnnwaawkkwnnnnnn',
    'nnnnnnnnnnnnnnnnn',
  ],
  [
    'lllllllllllllllll',
    'llllllllllllaalll',
    'llllllllllllaalll',
    'lllllwwllllllllll',
    'llllwwwwlllllllll',
    'lllnwwwwnlllwllll',
    'llnnnwwnnnlwwwlll',
    'lnnnnnnnnnnnwnnll',
    'nnnnnnnnnnnnnnnnl',
    'nnnnnnnnnnnnnnnnn',
    'ooooooooooooooooo',
    'ooooooooooooooooo',
    'ooooooooooooooooo',
  ],
  [
    'rrrrrrrrrrrrrrrrr',
    'rrrrrrrrwrrrrrrrr',
    'rrrrwrrwwwrrwrrrr',
    'rrrrwwrwwwrwwrrrr',
    'rrwrwwwwlwwwwrwrr',
    'rrwwwwlwlwlwwwwrr',
    'rrrwwllwlwllwwrrr',
    'rrrrwwllallwwrrrr',
    'rrrrrwwwwwwwrrrrr',
    'nnnnnnnnnnnnnnnnn',
    'nmmmmmmmmmmmmmmmn',
    'nnnnnnnnnnnnnnnnn',
    'nnnnnnnnnnnnnnnnn',
  ],
  [
    'wwwwwwwwwwwwwwwww',
    'wwwwwwwwkwwwwwwww',
    'wwwwwwwakrwwwwwww',
    'wwwwwwaakrrwwwwww',
    'wwwwwwaakrrrwwwww',
    'wwwwwaaakrrrwwwww',
    'wwwwwaaakrrrrwwww',
    'wwwwwwwwkwwwwwwww',
    'nnnkkkkkkkkkkknnn',
    'nnnnkkkkkkkkknnnn',
    'nnmmmmnnnnmmmmnnn',
    'nnnnnnnnnnnnnnnnn',
    'nnnnnnmmmmnnnnnnn',
  ],
]
/** How long a frame is, and the dark bar after it. */
const FRAME = 17
const BAR = 3
/** From one hole to the next. It fits the frames, so that every frame has its holes in the same places. */
const HOLES = 4

/** A strip of film: holes along both edges and one frame after the other between them. */
export const paintBridge = (bridge: Bridge, ground: Paint, cover: Paint) => {
  const { path, half } = bridge
  for (const { x, y, heading, way } of path) {
    const frame = FRAMES[Math.floor(way / (FRAME + BAR)) % FRAMES.length]
    const along = Math.floor(way % (FRAME + BAR))
    for (let offset = -half; offset <= half; offset += 0.5) {
      const [px, py] = [Math.round(x - Math.sin(heading) * offset), Math.round(y + Math.cos(heading) * offset)]
      ground(px + 5, py + 10, SHADOW)
      const from = Math.abs(offset)
      const isHole = from > half - 3.6 && from < half - 1.2 && along % HOLES < 2
      const picture = frame[Math.floor(offset + frame.length / 2)]?.[along]
      cover(px, py, from > half - 0.8 ? FILM.edge : isHole ? FILM.hole : picture ? PAINTS[picture] : FILM.base)
    }
  }
}
