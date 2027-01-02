import { Link } from 'react-router'
import { useYears } from '@/lib/queries'

/** Leads to the year in review in December and January, if there is one. */
export function LookBack() {
  const year = useYears().data?.current
  if (!year) return null
  return (
    <Link
      to={`/years/${year}`}
      data-block
      className="surface-deep block-space group @container flex flex-col justify-between gap-6 focus-visible:outline-offset-[-0.6rem]"
    >
      <p>Year in review</p>
      <p className="text-[min(24cqi,7rem)] leading-none font-extrabold tracking-[-0.09em] [font-stretch:112%] group-hover:underline">
        {year}
      </p>
      <p>Look back</p>
    </Link>
  )
}
