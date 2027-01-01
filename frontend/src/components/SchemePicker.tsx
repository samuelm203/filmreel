import { useState } from 'react'
import { cn } from 'cn'
import { currentScheme, pickScheme, schemes, type Scheme } from '@/lib/scheme'

export function SchemePicker({ className }: { className: string }) {
  const [picked, setPicked] = useState(currentScheme)

  function pick(scheme: Scheme) {
    pickScheme(scheme)
    setPicked(scheme)
  }

  return (
    <div role="group" aria-label="Colour scheme" className={cn('flex flex-wrap gap-x-5', className)}>
      {schemes.map((scheme) => (
        <button
          key={scheme}
          type="button"
          aria-pressed={scheme === picked}
          onClick={() => pick(scheme)}
          className="min-h-11 text-left text-[color-mix(in_oklab,var(--ink)_82%,var(--surface))] transition-colors hover:text-(--ink) focus-visible:text-(--ink) aria-pressed:text-(--ink)"
        >
          {scheme}
        </button>
      ))}
    </div>
  )
}
