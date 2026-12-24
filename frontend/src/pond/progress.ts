import { KoiFigure, NATURAL_COLOURS, poseOn } from './koi-figure'
import { schemeColours, toHex, whenColoursChange } from './scheme-colours'

const PIXEL = 2
const HEIGHT = 27
/** So that the head of the koi shows even before anything is finished. */
const SHORTEST = 14
const FRAME_TIME = 60

const figure = new KoiFigure('kohaku')

/** Draws a channel of water in which a koi has swum as far as the share says, from 0 to 1. Returns how to stop. */
export function startProgress(canvas: HTMLCanvasElement, share: number): () => void {
  const context = canvas.getContext('2d')
  if (!context) return () => {}
  let colours = { ink: '', fin: '', water: '' }

  function readColours() {
    const { accent, water } = schemeColours(canvas)
    canvas.style.color = ''
    colours = { ink: toHex(getComputedStyle(canvas).color), fin: accent, water }
  }

  function draw(time: number) {
    if (!context) return
    const { width } = canvas
    const tip = Math.max(SHORTEST, Math.round(width * share))
    const rect = (colour: string, opacity: number, x: number, y: number, wide: number, high: number) => {
      context.fillStyle = colour
      context.globalAlpha = opacity
      context.fillRect(x, y, wide, high)
    }
    context.clearRect(0, 0, width, HEIGHT)
    rect(colours.ink, 0.22, 0, 2, width, HEIGHT - 4)
    for (let x = 0; x < width; x += 22) rect(colours.ink, 0.3, (x + Math.floor(time * 4)) % width, 6 + ((x * 7) % 15), 7, 1)
    rect(colours.water, 1, 0, 2, tip, HEIGHT - 4)

    const path = (behind: number) => ({
      x: tip - 2 - behind,
      y: 13 + Math.sin(time * 1.2 - behind / 9) * (0.2 + behind / 60),
    })
    figure.draw(poseOn(path, time * 1.8, 0.15), (x, y, part) => {
      if (part === 'shadow') return
      if (part === 'fin1' || part === 'fin2' || part === 'fin3' || part === 'fin4') {
        rect(colours.fin, 0.5 + Number(part[3]) * 0.12, x, y, 1, 1)
      } else rect(NATURAL_COLOURS[part], 1, x, y, 1, 1)
    })
    context.globalAlpha = 1
  }

  const stillness = matchMedia('(prefers-reduced-motion: reduce)')
  // The reel can be long, and a koi that nobody sees need not swim.
  let isSeen = false
  const sight = new IntersectionObserver((entries) => {
    isSeen = entries.at(-1)!.isIntersecting
  })
  let last = 0
  let frame = requestAnimationFrame(function tick(now) {
    frame = requestAnimationFrame(tick)
    if (!isSeen || stillness.matches || now - last < FRAME_TIME) return
    last = now
    draw(now / 1000)
  })
  const redraw = () => draw(last / 1000)
  const sizes = new ResizeObserver(() => {
    canvas.width = Math.ceil(canvas.getBoundingClientRect().width / PIXEL)
    canvas.height = HEIGHT
    redraw()
  })
  const forgetColours = whenColoursChange(() => {
    readColours()
    redraw()
  })
  readColours()
  sizes.observe(canvas)
  sight.observe(canvas)

  return () => {
    cancelAnimationFrame(frame)
    sizes.disconnect()
    sight.disconnect()
    forgetColours()
  }
}
