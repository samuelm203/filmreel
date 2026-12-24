import { type Paint, SHADOW } from './dweller'

/** Pixels seen from the middle of a thing: x, y and colour in turns, which is fast to draw. */
export type Drawing = number[]

/** Turns rows of letters into pixels. Letters without a colour stay clear. The rows start at the given corner. */
export const fromRows = (rows: string[], colours: Record<string, number>, left: number, top: number): Drawing =>
  rows.flatMap((row, y) => [...row].flatMap((letter, x) => (letter in colours ? [left + x, top + y, colours[letter]] : [])))

/** Leans a drawing by moving its columns up or down. Turning it would break up its pixels. */
export const lean = (drawing: Drawing, slope: number): Drawing =>
  drawing.map((value, at) => (at % 3 === 1 ? value + Math.round(drawing[at - 1] * slope) : value))

export const shadowOf = (drawing: Drawing, x: number, y: number): Drawing =>
  drawing.map((value, at) => (at % 3 === 0 ? value + x : at % 3 === 1 ? value + y : SHADOW))

export const paintDrawing = (drawing: Drawing, x: number, y: number, paint: Paint) => {
  for (let at = 0; at < drawing.length; at += 3) paint(x + drawing[at], y + drawing[at + 1], drawing[at + 2])
}
