import type { Point } from '../geometry'
import { shade } from '../palette'

/** Takes the number of a colour in the palette. */
export type Paint = (x: number, y: number, colour: number) => void

export interface Moment {
  /** Since the last moment, and since the beginning. */
  seconds: number
  time: number
  /** The nose, back and tail of every koi. */
  koi: Point[][]
  /** Where a koi has just stirred the water. */
  kicks: Point[]
}

/**
 * Something that lives in the pond besides the koi. It looks for a place that suits it, but does
 * not have to spare the texts pixel by pixel: the scenery never lets it paint over them.
 */
export interface Dweller {
  advance?(moment: Moment): void
  draw(paint: Paint, time: number): void
}

/** The colour of all shadows on the water. */
export const SHADOW = shade(0.3)
