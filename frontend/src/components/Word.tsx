import { cn } from 'cn'
import { OUTLINES } from '@/lib/outlines'

/** A word in big letters, stretched over its place. It is only a picture, so the word also has to be in the page as text. */
export function Word({ word, transform, className }: { word: keyof typeof OUTLINES; transform?: string; className?: string }) {
  return (
    // Takes its size from its place and never gives it one.
    <span aria-hidden className={cn('relative block min-h-0 min-w-0', className)}>
      <svg viewBox="0 0 1000 1000" preserveAspectRatio="none" className="absolute inset-0 size-full fill-current">
        <path d={OUTLINES[word]} transform={transform} />
      </svg>
    </span>
  )
}
