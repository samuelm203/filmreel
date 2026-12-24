import { useRef } from 'react'
import { PixelStar } from '@/components/PixelStar'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

const choices = [1, 2, 3, 4, 5]

const starName = (stars: number) => (stars === 1 ? '1 star' : `${stars} stars`)

/** A Rating to look at. */
export function Stars({ rating, className }: { rating: number; className?: string }) {
  return (
    <span role="img" aria-label={`Rated ${rating} out of 5 stars`} className={cn('flex flex-wrap gap-1', className)}>
      {choices.map((stars) => (
        <PixelStar key={stars} isFilled={stars <= rating} className="size-3.5" />
      ))}
    </span>
  )
}

type RatingInputProps = {
  /** Keeps the radio buttons of different inputs apart. */
  name: string
  /** Tells screen readers which of several inputs this is. */
  context: string
  rating: number | null
  disabled?: boolean
  onChange: (rating: number | null) => void
}

/** Stars to choose from, as radio buttons, so arrow keys work as usual. */
export function RatingInput({ name, context, rating, disabled, onChange }: RatingInputProps) {
  const first = useRef<HTMLInputElement>(null)

  return (
    <div className="mt-2 flex flex-wrap items-center gap-x-3">
      <fieldset disabled={disabled} className="min-w-0">
        <legend className="sr-only">Rating {context}</legend>
        <div className="-ml-2.5 flex flex-wrap">
          {choices.map((stars) => (
            <label key={stars} className="relative cursor-pointer p-2.5 has-focus-visible:outline-3">
              <input
                ref={stars === 1 ? first : undefined}
                type="radio"
                name={name}
                value={stars}
                checked={rating === stars}
                onChange={() => onChange(stars)}
                // Covers the star, so that it takes the clicks without being seen.
                className="absolute inset-0 cursor-pointer opacity-0"
              />
              <PixelStar isFilled={rating !== null && stars <= rating} className="size-6" />
              <span className="sr-only">{starName(stars)}</span>
            </label>
          ))}
        </div>
      </fieldset>
      {rating !== null && (
        <Button
          type="button"
          size="sm"
          variant="ghost"
          disabled={disabled}
          onClick={() => {
            // This button is about to disappear.
            first.current?.focus()
            onChange(null)
          }}
        >
          Remove rating
        </Button>
      )}
    </div>
  )
}
