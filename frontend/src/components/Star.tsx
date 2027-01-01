const SHAPE = 'M12 1.5l3.2 7 7.3.8-5.5 5 1.6 7.4L12 17.9l-6.6 3.8L7 14.3 1.5 9.3l7.3-.8z'

export function Star({ isFilled, className }: { isFilled: boolean; className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 24 24" className={className}>
      {/* The edge of an empty one needs a contrast of 3:1 on every surface. */}
      <path d={SHAPE} fill={isFilled ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2" opacity={isFilled ? 1 : 0.75} />
    </svg>
  )
}
