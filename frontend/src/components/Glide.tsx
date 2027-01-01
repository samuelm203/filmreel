import { Component, type ReactNode } from 'react'
import type { QueryClient } from '@tanstack/react-query'
import { settled } from '@/lib/settled'

/** How long one block glides, in ms. */
const DURATION = 520
/** How much later than the one before each block starts, in ms. */
const STAGGER = 75
const EASING = 'cubic-bezier(0.5, 0, 0.2, 1)'
/** How long the old page stays at most while the new one loads, in ms. */
const PATIENCE = 1000

const mayMove = () => !matchMedia('(prefers-reduced-motion: reduce)').matches

/** From where a block comes: the nearest edge. Blocks as wide as the window take turns. */
function startOf({ left, top, right, bottom, width }: DOMRect, index: number) {
  if (width > innerWidth * 0.9) return `${index % 2 ? innerWidth : -innerWidth}px 0`
  if (bottom > innerHeight - 2) return `0 ${innerHeight - top}px`
  return left + right < innerWidth ? `${-right}px 0` : `${innerWidth - left}px 0`
}

type Props = { pathname: string; queryClient: QueryClient; children: ReactNode }

/** The blocks of a new page glide over the one before, as on samuelming.ch. */
export class Glide extends Component<Props> {
  private copy?: HTMLElement
  private moves: Animation[] = []

  /** React calls this right before it takes the old page away. */
  getSnapshotBeforeUpdate({ pathname }: Props) {
    if (pathname !== this.props.pathname) this.keep()
    return null
  }

  componentDidUpdate({ pathname }: Props) {
    if (pathname !== this.props.pathname && this.copy) void this.start(this.copy)
  }

  componentWillUnmount() {
    this.end()
  }

  render() {
    return this.props.children
  }

  /** Keeps what is on the screen. */
  private keep() {
    this.end()
    const page = document.querySelector('[data-page]')
    if (!page || !mayMove()) return
    const old = page.cloneNode(true) as HTMLElement
    for (const element of old.querySelectorAll('[id], [name], [loading]')) {
      // Otherwise they would get mixed up with those of the new page, and pictures would load again.
      for (const name of ['id', 'name', 'loading']) element.removeAttribute(name)
    }
    const copy = document.createElement('div')
    copy.className = 'old-page'
    copy.inert = true
    copy.append(old)
    document.body.append(copy)
    copy.scrollTop = scrollY
    this.copy = copy
  }

  private async start(copy: HTMLElement) {
    await settled(this.props.queryClient, PATIENCE)
    if (this.copy !== copy) return
    const blocks = [...document.querySelectorAll('#root [data-page] [data-block]')]
      .map((block) => ({ block, box: block.getBoundingClientRect() }))
      .filter(({ box }) => box.width && box.bottom > 0 && box.top < innerHeight)
    document.documentElement.dataset.gliding = ''
    this.moves = blocks.map(({ block, box }, index) =>
      block.animate([{ translate: startOf(box, index) }, { translate: '0 0' }], {
        duration: DURATION,
        delay: index * STAGGER,
        easing: EASING,
        fill: 'backwards',
      }),
    )
    await Promise.allSettled(this.moves.map(({ finished }) => finished))
    if (this.copy === copy) this.end()
  }

  /** Shows only the new page. */
  private end() {
    this.moves.forEach((move) => move.cancel())
    this.moves = []
    this.copy?.remove()
    this.copy = undefined
    delete document.documentElement.dataset.gliding
  }
}
