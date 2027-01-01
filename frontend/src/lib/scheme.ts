export const schemes = ['blue', 'burgundy', 'green', 'rust', 'violet'] as const

export type Scheme = (typeof schemes)[number]

// index.html knows it and the schemes as well, because it sets the scheme before anything is drawn.
const KEY = 'scheme'

/** The scheme on the page. Without a choice, or with one from another version, it is the first. */
export const currentScheme = (): Scheme =>
  schemes.find((scheme) => scheme === document.documentElement.dataset.scheme) ?? schemes[0]

/** Shows a scheme and remembers it on this device. */
export function pickScheme(scheme: Scheme) {
  document.documentElement.dataset.scheme = scheme
  try {
    localStorage.setItem(KEY, scheme)
  } catch {
    // Without storage the choice lasts until the page is left.
  }
}
