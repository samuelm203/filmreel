import type { Point, Rect } from './geometry'
import { Koi } from './koi'
import { NATURAL_COLOURS, type KoiPart, type Variety } from './koi-figure'
import { fixed, milky, mixPalette, shade } from './palette'
import { layOut, type PondLayout, type PondPage } from './pond-layout'
import { Rafts } from './rafts'
import { Scenery } from './scenery'
import { schemeColours, whenColoursChange } from './scheme-colours'

/** Drawn beyond the screen, in px, so that fast scrolling shows no gap. */
const MARGIN = 240

/** Time between two pictures, in ms. The pond is pixel art, so it need not be smoother. */
const FRAME_TIME = 30

/** How long the page has to keep its shape before the pond is laid out anew, in ms. */
const SETTLING_TIME = 80

/** The koi in the pond, in turns. A long reel has more of them, so that there are always some in view. */
const SCHOOL: Variety[] = ['tancho', 'showa', 'kohaku', 'tancho', 'darkShowa', 'sanke', 'tancho']
const WATER_PER_KOI = 55_000
const FEWEST_KOI = 4
const MOST_KOI = 32

/** The numbers of the colours in the palette. */
const KOI_COLOURS: Record<KoiPart, number> = {
  shadow: shade(0.38),
  fin1: milky(0.45),
  fin2: milky(0.57),
  fin3: milky(0.7),
  fin4: milky(0.84),
  white: fixed(NATURAL_COLOURS.white),
  whiteShade: fixed(NATURAL_COLOURS.whiteShade),
  red: fixed(NATURAL_COLOURS.red),
  redShade: fixed(NATURAL_COLOURS.redShade),
  redLight: fixed(NATURAL_COLOURS.redLight),
  ink: fixed(NATURAL_COLOURS.ink),
  inkShade: fixed(NATURAL_COLOURS.inkShade),
}

/**
 * Lets koi swim behind the content of an element, for decoration only. The content says with the attribute data-pond
 * what it is: "calm" for texts, which nothing covers, "name" for a Title, which koi and flotsam pass below, and "raft"
 * for what floats on the water. With reduced motion everything keeps still. Returns how to stop.
 */
export function startPond(canvas: HTMLCanvasElement, parent: HTMLElement): () => void {
  const context = canvas.getContext('2d')
  if (!context) return () => {}

  let page = ''
  let layout: PondLayout | undefined
  let scenery: Scenery | undefined
  let koi: Koi[] = []
  let palette = new Uint32Array()
  /** What is drawn: only the rows around the screen, because browsers limit how large a canvas may be. */
  let image: ImageData | undefined
  let pixels = new Uint32Array()
  /** The number in the palette for every pixel of the image. */
  let picture = new Uint8Array()
  const rafts = new Rafts(parent)

  function measure() {
    const area = parent.getBoundingClientRect()
    if (!area.width || !area.height) return
    const rects = (kind: string): Rect[] =>
      [...parent.querySelectorAll(`[data-pond=${kind}]`)]
        .map((element) => element.getBoundingClientRect())
        .filter(({ width, height }) => width && height)
        .map(({ left, top, width, height }) => ({ x: left - area.left, y: top - area.top, width, height }))
    const next: PondPage = { width: area.width, height: area.height, calm: rects('calm'), names: rects('name') }
    rafts.measure(area)
    const shape = JSON.stringify(next)
    if (shape === page) return
    page = shape

    layout = layOut(next)
    const { waters, width, height } = layout
    const count = Math.max(FEWEST_KOI, Math.min(MOST_KOI, Math.round((width * height) / WATER_PER_KOI)))
    koi = koi.slice(0, count)
    koi.forEach((one) => one.setPond(waters))
    while (koi.length < count) koi.push(new Koi(waters, SCHOOL[koi.length % SCHOOL.length]))
    scenery = new Scenery(layout, scenery)
    image = undefined
    draw()
  }

  function draw() {
    if (!layout || !scenery) return
    const { width, height, pixel } = layout
    const rows = Math.min(height, Math.ceil((innerHeight + MARGIN * 2) / pixel))
    if (!image || image.height < rows) {
      canvas.width = width
      canvas.height = rows
      canvas.style.width = `${width * pixel}px`
      canvas.style.height = `${rows * pixel}px`
      image = context!.createImageData(width, rows)
      pixels = new Uint32Array(image.data.buffer)
      picture = new Uint8Array(width * rows)
    }
    const above = -parent.getBoundingClientRect().top - MARGIN
    const from = Math.max(0, Math.min(height - image.height, Math.floor(above / pixel)))
    const to = from + image.height
    scenery.setView(from, to)
    const paint = (x: number, y: number, colour: number) => {
      if (x >= 0 && x < width && y >= from && y < to) picture[(y - from) * width + x] = colour
    }
    picture.set(scenery.ground.subarray(from * width, to * width))
    scenery.drawBelow(paint)
    koi.forEach((one) => one.draw((x, y, part) => paint(x, y, KOI_COLOURS[part]), from, to))
    scenery.drawAbove(paint)
    for (let at = 0; at < picture.length; at++) pixels[at] = palette[picture[at]]
    context!.putImageData(image, 0, 0)
    canvas.style.transform = `translateY(${from * pixel}px)`
  }

  function advance(seconds: number, time: number) {
    if (!layout || !scenery) return
    const { pixel } = layout
    const kicks = koi.map((one) => one.swim(seconds, koi)).filter((kick): kick is Point => !!kick)
    const bodies = koi.map(({ body }) => body)
    const inPx = ({ x, y }: Point) => ({ x: x * pixel, y: y * pixel })
    const splashes = rafts.drift(
      seconds,
      time,
      bodies.flatMap((body) => body.map(inPx)),
    )
    kicks.push(...splashes.map(({ x, y }) => ({ x: x / pixel, y: y / pixel })))
    scenery.advance(seconds, bodies, kicks)
  }

  function readPalette() {
    palette = mixPalette(schemeColours(canvas))
    draw()
  }

  let last = 0
  let frame = 0
  function tick(now: number) {
    frame = requestAnimationFrame(tick)
    if (now - last < FRAME_TIME) return
    // After a pause, such as in a hidden tab, everything goes on where it was.
    const seconds = Math.min(now - last, 100) / 1000
    last = now
    advance(seconds, now / 1000)
    draw()
  }

  const stillness = matchMedia('(prefers-reduced-motion: reduce)')
  function startOrRest() {
    cancelAnimationFrame(frame)
    frame = 0
    if (stillness.matches) rafts.rest()
    else frame = requestAnimationFrame(tick)
  }
  // Only the part around the screen is drawn, which has to follow even when nothing moves.
  const follow = () => {
    if (!frame) draw()
  }

  let settling = 0
  const sizes = new ResizeObserver(() => {
    clearTimeout(settling)
    settling = window.setTimeout(measure, page ? SETTLING_TIME : 0)
  })
  const watch = () => {
    sizes.disconnect()
    for (const element of [parent, ...parent.querySelectorAll('[data-pond]')]) sizes.observe(element)
  }
  const content = new MutationObserver(watch)

  const forgetColours = whenColoursChange(readPalette)
  readPalette()
  measure()
  watch()
  content.observe(parent, { childList: true, subtree: true })
  stillness.addEventListener('change', startOrRest)
  addEventListener('scroll', follow, { passive: true })
  addEventListener('resize', follow)
  startOrRest()

  return () => {
    cancelAnimationFrame(frame)
    clearTimeout(settling)
    sizes.disconnect()
    content.disconnect()
    forgetColours()
    stillness.removeEventListener('change', startOrRest)
    removeEventListener('scroll', follow)
    removeEventListener('resize', follow)
  }
}
