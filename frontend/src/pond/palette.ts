import { NATURAL_COLOURS } from './koi-figure'

/** The colours of a scheme that the pond is mixed from, as #rrggbb. */
export interface SchemeColours {
  water: string
  light: string
  bank: string
  accent: string
}

/** Mixes two colours given as #rrggbb. */
const mix = (from: string, to: string, share: number) =>
  '#' +
  [1, 3, 5]
    .map((at) => {
      const [a, b] = [from, to].map((colour) => parseInt(colour.slice(at, at + 2), 16))
      return Math.round(a + (b - a) * share)
        .toString(16)
        .padStart(2, '0')
    })
    .join('')

/** Turns #rrggbb into the number that a canvas keeps for an opaque pixel. */
const toPixel = (colour: string) => {
  const [red, green, blue] = [1, 3, 5].map((at) => parseInt(colour.slice(at, at + 2), 16))
  return ((255 << 24) | (blue << 16) | (green << 8) | red) >>> 0
}

/**
 * How to mix every colour in the pond. Whatever is in the pond names its colours once with the
 * functions below and then only knows their numbers in this list, which have to fit in a byte. So
 * the scheme can change without drawing anything anew.
 */
const RECIPES: ((scheme: SchemeColours) => string)[] = []
const add = (recipe: (scheme: SchemeColours) => string) => RECIPES.push(recipe) - 1

export const fixed = (colour: string) => add(() => colour)
/** Water with a share of the light colour. */
export const tone = (share: number) => add(({ water, light }) => mix(water, light, share))
export const shade = (share: number) => add(({ water }) => mix(water, '#000000', share))
/** Water with a share of the white of the koi. */
export const milky = (share: number) => add(({ water }) => mix(water, NATURAL_COLOURS.white, share))
/** The colour of the bank with a share of water. */
export const bankTone = (share: number) => add(({ water, bank }) => mix(bank, water, share))

/** The accent colour with a share of water. */
export const accentTone = (share: number) => add(({ water, accent }) => mix(accent, water, share))

/** The pixel for every number, for one scheme. */
export const mixPalette = (scheme: SchemeColours) => Uint32Array.from(RECIPES, (recipe) => toPixel(recipe(scheme)))
