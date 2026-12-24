import { useEffect, useRef } from 'react'
import { startProgress } from '@/pond/progress'

/** How far something is, from 0 to 100, as a koi that swims to the end. The number itself has to stand next to it. */
export function ProgressBar({ percentage }: { percentage: number }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    if (canvas.current) return startProgress(canvas.current, percentage / 100)
  }, [percentage])
  return <canvas ref={canvas} aria-hidden className="h-13.5 w-full [image-rendering:pixelated]" />
}
