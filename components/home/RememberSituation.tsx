'use client'

import { useEffect } from 'react'
import { SITUATION_COOKIE, SITUATION_MAX_AGE } from '@/lib/situation'

/**
 * Remember the plan just produced, so the front page can open on it.
 *
 * Rendered by the planner's result screen. It writes one cookie and
 * nothing else — no round trip, no store, no server action. Without
 * JavaScript the plan still works exactly as it did; the only thing lost
 * is the homepage recognising you next time, which is the right thing to
 * degrade.
 */
export function RememberSituation({ value }: { value: string }) {
  useEffect(() => {
    try {
      document.cookie =
        `${SITUATION_COOKIE}=${encodeURIComponent(value)}; path=/; max-age=${SITUATION_MAX_AGE}; samesite=lax`
    } catch {
      /* Cookies blocked. The plan on screen is unaffected. */
    }
  }, [value])

  return null
}

/**
 * Forget it again.
 *
 * Offered wherever the remembered situation is shown, because a product
 * that quietly keeps your household on the front page should be as easy
 * to switch off as it was to switch on.
 */
export function ForgetSituation({ label = 'Not you?' }: { label?: string }) {
  return (
    <button
      type="button"
      className="liz-forget"
      onClick={() => {
        try {
          document.cookie = `${SITUATION_COOKIE}=; path=/; max-age=0; samesite=lax`
        } catch {
          /* nothing to clear */
        }
        window.location.reload()
      }}
    >
      {label}
    </button>
  )
}
