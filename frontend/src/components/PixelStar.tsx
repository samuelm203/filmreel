const ROWS = ['0001000', '0001000', '1111111', '0111110', '0011100', '0110110', '0100010']
/** Only its edge, which is legible without looking filled. */
const EDGE_ROWS = ['0001000', '0001000', '1110111', '0100010', '0011100', '0110110', '0100010']

const toPath = (rows: string[]) =>
  rows.flatMap((row, y) => [...row].map((pixel, x) => (pixel === '1' ? `M${x} ${y}h1v1h-1z` : ''))).join('')

const SHAPE = toPath(ROWS)
const EDGE = toPath(EDGE_ROWS)

export function PixelStar({ isFilled, className }: { isFilled: boolean; className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 7 7" shapeRendering="crispEdges" fill="currentColor" className={className}>
      {/* The edge needs a contrast of 3:1 on every surface. */}
      <path d={isFilled ? SHAPE : EDGE} opacity={isFilled ? 1 : 0.65} />
    </svg>
  )
}
