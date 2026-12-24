import { useEffect, useRef, type ReactNode } from 'react'
import { startPond } from '@/pond/pond'

/** The water that everything on a page floats on. What the pond has to know of the content is said there with data-pond. */
export function Pond({ children }: { children: ReactNode }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const water = useRef<HTMLElement>(null)
  useEffect(() => {
    if (canvas.current && water.current) return startPond(canvas.current, water.current)
  }, [])

  return (
    <main ref={water} className="relative isolate flex-1 overflow-clip px-[max(1rem,3vw)] pt-19 pb-20">
      <canvas ref={canvas} aria-hidden className="absolute top-0 left-0 -z-10 [image-rendering:pixelated]" />
      {children}
    </main>
  )
}
