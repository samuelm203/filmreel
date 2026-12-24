import { useState } from 'react'
import { currentScheme, pickScheme, schemes, type Scheme } from '@/lib/scheme'

export function SchemePicker() {
  const [picked, setPicked] = useState(currentScheme)

  function pick(scheme: Scheme) {
    pickScheme(scheme)
    setPicked(scheme)
  }

  return (
    <div role="group" aria-label="Colour scheme" className="pixel-text flex flex-wrap gap-x-6">
      {schemes.map((scheme) => (
        <button
          key={scheme}
          type="button"
          aria-pressed={scheme === picked}
          onClick={() => pick(scheme)}
          className="min-h-11 decoration-3 underline-offset-4 hover:underline aria-pressed:font-extrabold aria-pressed:underline"
        >
          {scheme}
        </button>
      ))}
    </div>
  )
}
