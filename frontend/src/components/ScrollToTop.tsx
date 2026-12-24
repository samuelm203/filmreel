import { useLayoutEffect } from 'react'
import { useLocation, useNavigationType } from 'react-router'

/** Opens a followed link at the top of its page. Going back keeps the position the browser restores. */
export function ScrollToTop() {
  const { pathname } = useLocation()
  const navigationType = useNavigationType()
  useLayoutEffect(() => {
    if (navigationType !== 'POP') window.scrollTo(0, 0)
  }, [pathname, navigationType])
  return null
}
