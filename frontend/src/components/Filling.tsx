/** A second colour that fills a block as far as something is, from 0 to 1. The block needs `relative` and `surface-soft`. */
export function Filling({ share }: { share: number }) {
  return <span aria-hidden className="bg-pale absolute inset-y-0 left-0" style={{ width: `${Math.min(1, share) * 100}%` }} />
}
