const ROWS = ['0001000', '0001000', '1111111', '0111110', '0011100', '0110110', '0100010']

const SHAPE = ROWS.flatMap((row, y) => [...row].map((pixel, x) => (pixel === '1' ? `M${x} ${y}h1v1h-1z` : ''))).join('')

export function PixelStar({ isFilled, className }: { isFilled: boolean; className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 7 7" shapeRendering="crispEdges" fill="currentColor" className={className}>
      <path d={SHAPE} opacity={isFilled ? 1 : 0.3} />
    </svg>
  )
}
