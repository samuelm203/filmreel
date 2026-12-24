import { useEffect, useRef } from 'react'

/** Moves the focus to the heading of the page, so that screen readers go on there. */
export function focusHeading() {
  document.querySelector('h1')?.focus({ preventScroll: true })
}

/**
 * For the heading of a page, which needs tabIndex -1: names the tab after it, and takes the focus when a link has led here.
 * The reel keeps the name of the site, which ScrollToTop sets for every page first.
 */
export function useHeading(name?: string) {
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    if (name) document.title = `${name} – filmreel`
  }, [name])
  useEffect(() => {
    // Right after the site was opened, nobody has used it yet and the browser reads out the page itself.
    const wasUsed = navigator.userActivation?.hasBeenActive
    if (wasUsed && document.activeElement === document.body) heading.current?.focus({ preventScroll: true })
  }, [])
  return heading
}
