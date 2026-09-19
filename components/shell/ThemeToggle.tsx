'use client'

/**
 * Appearance control.
 *
 * Three states, not two. "System" is the default and the honest one — it
 * follows the phone's own setting, which is what most people have already
 * decided. Light and dark are explicit overrides for the minority who want
 * this site to differ from the rest of their device.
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

const OPTIONS: { value: ThemeChoice; label: string; icon: string }[] = [
  { value: 'system', label: 'System', icon: 'smartphone' },
  { value: 'light', label: 'Light', icon: 'sun' },
  { value: 'dark', label: 'Dark', icon: 'moon' },
]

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
  // Rendered as "system" on the server; corrected on mount. Without this the
  // markup would differ between server and client and hydration would warn.
  const [choice, setChoice] = useState<ThemeChoice>('system')
  const [ready, setReady] = useState(false)

  useEffect(() => {
    let stored: string | null = null
    try {
      stored = localStorage.getItem(THEME_KEY)
    } catch {
      // Private browsing, or storage blocked. System preference still works.
    }
    if (stored === 'light' || stored === 'dark') setChoice(stored)
    setReady(true)
    syncThemeColor()
  }, [])

  // A change to the OS setting only matters while we are following it.
  useEffect(() => {
    if (choice !== 'system') return
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = () => syncThemeColor()
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [choice])

  function pick(next: ThemeChoice) {
    setChoice(next)
    applyTheme(next)
    try {
      if (next === 'system') localStorage.removeItem(THEME_KEY)
      else localStorage.setItem(THEME_KEY, next)
    } catch {
      // The choice still applies for this page view.
    }
  }

  return (
    <div
      className={`liz-theme ${compact ? 'liz-theme--compact' : ''}`}
      role="radiogroup"
      aria-label="Appearance"
      // Until the stored choice is read, the highlight would sit on the wrong
      // option for a frame. Hiding it avoids that flicker.
      data-ready={ready ? 'true' : 'false'}
    >
      {OPTIONS.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={choice === o.value}
          aria-label={compact ? o.label : undefined}
          title={compact ? o.label : undefined}
          className="liz-theme__opt"
          onClick={() => pick(o.value)}
        >
          <Icon name={o.icon} size={compact ? 17 : 16} />
          {!compact && <span>{o.label}</span>}
        </button>
      ))}
    </div>
  )
}
