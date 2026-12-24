import type { Point } from './geometry'
import { mixPalette, tone, type SchemeColours } from './palette'

/** A pixel is as large as one of the pond. */
const PIXEL_SHARE = 1 / 480
const MIN_PIXEL = 2

/** How many pixels the waves behind the edge take up. Further behind, the water is calm. */
export const WAVES = 40

const CALM = tone(0)
const CREST = tone(0.6)
const SLOPE = tone(0.24)
const RIPPLE = tone(0.36)
const LAST_RIPPLE = tone(0.18)

/** The number of the colour this far behind the edge of the water, in pixels. */
function colourAt(behind: number, even: boolean) {
  if (behind < 3) return CREST
  if (behind < 7) return SLOPE
  if (behind >= 15 && behind < 18) return RIPPLE
  if (behind >= 28 && behind < 30 && even) return LAST_RIPPLE
  return CALM
}

/** Pixel water that covers the window, either except for a hole around a point or only around it. */
export class WaterRing {
  private readonly context: CanvasRenderingContext2D
  private readonly pixels: Uint32Array
  private readonly image: ImageData
  private readonly palette: Uint32Array
  /** How far every pixel is from the centre, in pixels. */
  private readonly distances: Float32Array
  /** How large the hole has to be until no water is left, in pixels. */
  readonly reach: number
  /** How far a flood has to come until all of the window is calm water, in pixels. */
  readonly floodReach: number

  /** The centre is in px, seen from the upper left corner of the window. */
  constructor(context: CanvasRenderingContext2D, centre: Point, colours: SchemeColours) {
    const size = Math.max(MIN_PIXEL, Math.round(innerWidth * PIXEL_SHARE))
    const width = Math.ceil(innerWidth / size)
    const height = Math.ceil(innerHeight / size)
    context.canvas.width = width
    context.canvas.height = height
    this.context = context
    this.image = context.createImageData(width, height)
    this.pixels = new Uint32Array(this.image.data.buffer)
    this.palette = mixPalette(colours)
    this.distances = Float32Array.from({ length: width * height }, (_, at) =>
      Math.hypot((at % width) - centre.x / size, Math.floor(at / width) - centre.y / size),
    )
    this.reach = this.distances.reduce((most, distance) => Math.max(most, distance), 0) + 1
    this.floodReach = this.reach + WAVES
  }

  /** Leaves a hole of this radius. With minus WAVES all of the water is still calm. */
  draw(radius: number) {
    this.paint((distance) => distance - radius)
  }

  /** Covers the window around the point as far as this radius. */
  flood(radius: number) {
    this.paint((distance) => radius - distance)
  }

  /** Is told how far behind the edge of the water a pixel is that is this far from the centre. */
  private paint(howFarBehind: (distance: number) => number) {
    const { distances, pixels, palette, image } = this
    for (let at = 0; at < pixels.length; at++) {
      const behind = howFarBehind(distances[at])
      const even = (at + Math.floor(at / image.width)) % 2 === 0
      pixels[at] = behind < 0 ? 0 : palette[colourAt(behind, even)]
    }
    this.context.putImageData(image, 0, 0)
  }
}
