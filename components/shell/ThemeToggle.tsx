'use client'

/**
 * Appearance control.
 *
 * A switch. It was three radio buttons — System, Light, Dark — which is
 * the honest model and the wrong control: nobody arrives wanting to
 * think about whether they are following their phone. The switch shows
 * where you are and flips you to the other one.
 *
 * "System" survives as the starting position rather than as a button.
 * Until somebody touches the switch there is nothing in storage and the
 * page follows the device; the first flip writes an explicit choice,
 * and from then on this site is wherever they put it.
 *
 * The token layer does the actual work: `data-theme` on <html> overrides the
 * `prefers-color-scheme` media query. This component only sets that
 * attribute and remembers the choice.
 *
 * The flash of the wrong theme is prevented in app/layout.tsx by a script
 * that runs before first paint, not here — a React effect would run after
 * the page has already been painted.
 */
import { useEffect, useState } from 'react'
import { Icon } from '@/components/ui/Icon'

export type ThemeChoice = 'system' | 'light' | 'dark'

export const THEME_KEY = 'liz-theme'

/** Keep the browser chrome (iOS status bar, Android address bar) in step. */
function syncThemeColor() {
  const bg = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim()
  if (!bg) return
  let meta = document.querySelector('meta[name="theme-color"]:not([media])')
  if (!meta) {
    meta = document.createElement('meta')
    meta.setAttribute('name', 'theme-color')
    document.head.appendChild(meta)
  }
  meta.setAttribute('content', bg)
}

export function applyTheme(choice: ThemeChoice) {
  const root = document.documentElement
  if (choice === 'system') root.removeAttribute('data-theme')
  else root.setAttribute('data-theme', choice)
  syncThemeColor()
}

export function ThemeToggle({ compact = false }: { compact?: boolean }) {
  /* Rendered light on the server and corrected on mount: the server
     cannot know the device preference, and markup that differed between
     the two would warn on hydration. */
  const [dark, setDark] = useState(false)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    let stored: string | null = null
    try {
      stored = localStorage.getItem(THEME_KEY)
    } catch {
      // Private browsing, or storage blocked. System preference still works.
    }
    setDark(
      stored === 'dark' ||
        (stored !== 'light' && window.matchMedia('(prefers-color-scheme: dark)').matches),
    )
    setReady(true)
    syncThemeColor()
  }, [])

  /* While no explicit choice is stored we are still following the
     device, so a change out there has to move the switch. */
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = () => {
      let stored: string | null = null
      try {
        stored = localStorage.getItem(THEME_KEY)
      } catch {
        /* ignore */
      }
      if (stored !== 'light' && stored !== 'dark') {
        setDark(mq.matches)
        syncThemeColor()
      }
    }
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])

  function flip() {
    const next = !dark
    setDark(next)
    applyTheme(next ? 'dark' : 'light')
    try {
      localStorage.setItem(THEME_KEY, next ? 'dark' : 'light')
    } catch {
      // The choice still applies for this page view.
    }
  }

  return (
    <button
      type="button"
      role="switch"
      aria-checked={dark}
      aria-label="Dark mode"
      title={dark ? 'Switch to light' : 'Switch to dark'}
      className={`liz-switch ${compact ? 'liz-switch--compact' : ''}`}
      data-ready={ready ? 'true' : 'false'}
      onClick={flip}
    >
      <span className="liz-switch__track" aria-hidden>
        <span className="liz-switch__ico liz-switch__ico--sun"><Icon name="sun" size={13} /></span>
        <span className="liz-switch__ico liz-switch__ico--moon"><Icon name="moon" size={13} /></span>
        <span className="liz-switch__knob" />
      </span>
    </button>
  )
}
