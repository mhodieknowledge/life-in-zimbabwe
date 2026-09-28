'use client'

/**
 * Two things the app router does not do for you.
 *
 * It does not close the menu. The menu is a native popover so that it
 * works with JavaScript switched off, and a popover knows nothing about
 * routing — so tapping a destination navigated underneath a menu that
 * stayed open over the top of it. Without JS every navigation is a fresh
 * document and the popover starts closed, so this is only ever needed
 * where JS is running, which is exactly where it runs.
 *
 * And it does not say that anything is happening. Several pages are
 * rendered per request against the database, so a tap can sit for a
 * second or more with nothing on screen changing at all — long enough for
 * somebody to decide the link is broken and tap it again. A spinner
 * floating at the top of the page is the smallest honest answer to "did
 * that work". It was a three-pixel line first, which is the sort of
 * feedback you only notice once you know it is there.
 *
 * The bar starts on a click rather than on a router event, because the
 * app router exposes no navigation-start event; it ends when the path or
 * the query actually changes, which is the real completion.
 */
import { useEffect, useRef, useState } from 'react'
import { usePathname, useSearchParams } from 'next/navigation'

function closeMenu() {
  const menu = document.getElementById('liz-menu')
  try {
    if (menu?.matches(':popover-open')) menu.hidePopover()
  } catch {
    /* A browser without popovers never opened it. */
  }
}

export function RouteFeedback() {
  const pathname = usePathname()
  const search = useSearchParams()
  const [busy, setBusy] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  /* Arriving somewhere ends the wait — and closes the menu, whether the
     navigation came from a tile in it or from anywhere else. */
  useEffect(() => {
    setBusy(false)
    if (timer.current) clearTimeout(timer.current)

    closeMenu()
  }, [pathname, search])

  useEffect(() => {
    function onClick(e: MouseEvent) {
      /* Anything that is not a plain left click is the browser's business:
         a new tab, a download, a context menu. */
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return

      const link = (e.target as Element | null)?.closest?.('a')
      if (!(link instanceof HTMLAnchorElement)) return
      if (link.target && link.target !== '_self') return
      if (link.hasAttribute('download')) return

      const url = new URL(link.href, location.href)
      if (url.origin !== location.origin) return

      /* Closed here rather than only on arrival, because tapping the page
         you are already on is not a navigation and nothing downstream
         would fire — the menu would simply stay open over the page it had
         just been asked to show. */
      closeMenu()

      /* A jump within this same page changes nothing worth a progress
         bar, and would leave it running with no navigation to end it. */
      if (url.pathname === location.pathname && url.search === location.search) return

      /* Held back a moment: most routes are now pre-built and prefetched,
         and the rest render in tens of milliseconds, so almost every
         navigation lands before this fires. It is for a genuinely slow
         connection, where a flash of it would be worse than none. */
      if (timer.current) clearTimeout(timer.current)
      timer.current = setTimeout(() => setBusy(true), 350)
    }

    document.addEventListener('click', onClick, true)
    return () => {
      document.removeEventListener('click', onClick, true)
      if (timer.current) clearTimeout(timer.current)
    }
  }, [])

  return (
    <div className={`liz-spin${busy ? ' is-on' : ''}`} role="status" aria-live="polite">
      <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden>
        <circle className="liz-spin__track" cx="12" cy="12" r="9" fill="none" strokeWidth="3" />
        <circle className="liz-spin__arc" cx="12" cy="12" r="9" fill="none" strokeWidth="3" strokeLinecap="round" />
      </svg>
      <span>Loading</span>
    </div>
  )
}
