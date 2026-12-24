import type { Rect } from './geometry'
import type { Pond } from './koi'

/** A pond pixel is this share of the pond width, but never smaller than the minimum in px. */
const PIXEL_SHARE = 1 / 480
const MIN_PIXEL = 2

/** Height of the bank along the upper edge, in pond pixels. */
const BANK = 16

/** Where everything on the page is, in px and seen from the upper left corner of the pond. */
export interface PondPage {
  width: number
  height: number
  /** Texts, lists and forms. */
  calm: Rect[]
  /** The Titles on the reel. */
  names: Rect[]
}

/** What the pond has to know about the page. Lengths are in pond pixels. */
export interface PondLayout {
  width: number
  height: number
  /** Size of a pond pixel in px. */
  pixel: number
  /** The bank ends and the water starts here. */
  top: number
  /** Nothing in the pond may cover these, and the water around them is still. */
  calm: Rect[]
  /** Koi swim and flotsam drifts below these, but nothing else may touch them. */
  names: Rect[]
  /** Where koi may swim. */
  waters: Pond
}

export function layOut(page: PondPage): PondLayout {
  const pixel = Math.max(MIN_PIXEL, Math.round(page.width * PIXEL_SHARE))
  const scale = ({ x, y, width, height }: Rect): Rect => ({
    x: x / pixel,
    y: y / pixel,
    width: width / pixel,
    height: height / pixel,
  })
  const width = Math.ceil(page.width / pixel)
  const height = Math.ceil(page.height / pixel)
  const calm = page.calm.map(scale)
  return {
    width,
    height,
    pixel,
    top: BANK,
    calm,
    names: page.names.map(scale),
    waters: { width, height, top: BANK, obstacles: calm },
  }
}
