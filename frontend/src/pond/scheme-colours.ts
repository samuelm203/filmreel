import type { SchemeColours } from './palette'

/** Reads the colours of the current scheme as #rrggbb, with the help of an element whose own colour nobody sees. */
export function schemeColours(helper: HTMLCanvasElement): SchemeColours {
  const read = (name: string) => {
    helper.style.color = `var(${name})`
    return toHex(getComputedStyle(helper).color)
  }
  return { water: read('--deep'), light: read('--on-deep'), bank: read('--soft'), accent: read('--vivid') }
}

const pen = document.createElement('canvas').getContext('2d')

/** A canvas turns every way to write an opaque colour into #rrggbb. */
export function toHex(colour: string): string {
  if (!pen) return '#000000'
  pen.fillStyle = colour
  return String(pen.fillStyle)
}

/** Calls back when another scheme is picked or the device changes between light and dark. Returns how to stop. */
export function whenColoursChange(callback: () => void): () => void {
  const dark = matchMedia('(prefers-color-scheme: dark)')
  const scheme = new MutationObserver(callback)
  dark.addEventListener('change', callback)
  scheme.observe(document.documentElement, { attributes: true, attributeFilter: ['data-scheme'] })
  return () => {
    dark.removeEventListener('change', callback)
    scheme.disconnect()
  }
}
