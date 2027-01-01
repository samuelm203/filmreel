import { useState } from 'react'
import { cn } from 'cn'
import { posterUrl, type ReelTitle } from '@/lib/api'
import { displayName } from '@/lib/format'

const colors = ['bg-[#6b2d2a]', 'bg-[#2f5a45]', 'bg-[#34465a]', 'bg-[#7a5220]', 'bg-[#55405c]', 'bg-[#3d3a44]']

/** Font size in percent of the poster's width at which the longest word still fits on one line. */
function nameSize(name: string) {
  const longestWord = Math.max(...name.split(/[\s-]+/).map((word) => word.length))
  return Math.min(16, Math.max(7, 108 / longestWord))
}

const frame = 'aspect-2/3 w-full'

type PosterProps = Pick<ReelTitle, 'id' | 'name' | 'hasPoster'> & { className?: string }

/**
 * The Title's own poster, or a drawn one. It is hidden from screen readers, because the name always stands next to it.
 */
export function Poster({ id, name, hasPoster, className }: PosterProps) {
  const [isBroken, setIsBroken] = useState(false)
  if (!hasPoster || isBroken) return <DrawnPoster id={id} name={displayName({ name })} className={className} />
  return (
    <img
      src={posterUrl(id)}
      alt=""
      loading="lazy"
      onError={() => setIsBroken(true)}
      className={cn(frame, 'bg-soft object-cover', className)}
    />
  )
}

/** Its color depends only on the Title, so it never changes. */
function DrawnPoster({ id, name, className }: { id: number; name: string; className?: string }) {
  return (
    <div
      aria-hidden
      className={cn(
        '@container flex flex-col overflow-hidden text-[#faf4e8]',
        frame,
        colors[id % colors.length],
        className,
      )}
    >
      <div className="flex-1 border-l-[5cqw] border-black/25 p-[8cqw]">
        <p className="strong-text line-clamp-6 leading-none tracking-[-0.05em] wrap-anywhere" style={{ fontSize: `${nameSize(name)}cqw` }}>
          {name}
        </p>
      </div>
    </div>
  )
}
