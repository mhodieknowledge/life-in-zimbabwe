'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { Button, Icon } from '@/components/ui'
import { SITUATION_COOKIE, parseSituation, planHref, householdLine, type Situation } from '@/lib/situation'

/**
 * The front page's two personal touches, read in the browser.
 *
 * The homepage used to read the situation cookie on the server, which
 * made the whole page render per request for the sake of one button
 * label and one sentence — every visitor paid for a database round trip
 * so that a returning one could see "See your month". Reading the cookie
 * here lets the page itself be built once and served from cache, and the
 * two lines change a moment after it arrives.
 */
function useRemembered(): Situation | null {
  const [s, setS] = useState<Situation | null>(null)
  useEffect(() => {
    try {
      const raw = document.cookie
        .split('; ')
        .find((c) => c.startsWith(`${SITUATION_COOKIE}=`))
        ?.slice(SITUATION_COOKIE.length + 1)
      setS(parseSituation(raw ? decodeURIComponent(raw) : null))
    } catch {
      /* Cookies blocked: the page reads as it does to a first visit. */
    }
  }, [])
  return s
}

export function PlanButton() {
  const s = useRemembered()
  return (
    <Button href={s ? planHref(s) : '/plan'} variant="filled" size="lg" trailingIcon="arrow_forward">
      {s ? 'See your month' : 'Build your monthly picture'}
    </Button>
  )
}

export function MonthCard() {
  const s = useRemembered()
  return (
    <Link href={s ? planHref(s) : '/plan'} className="liz-card liz-monthcard">
      <span className="liz-monthcard__text">
        <span className="liz-monthcard__eyebrow">Your month</span>
        <span className="liz-monthcard__title">Build your personal monthly picture</span>
        <span className="liz-monthcard__sub">
          {s
            ? `Picking up where you left off — ${householdLine(s.adults, s.children)}.`
            : 'Your home, your household, your shopping, your power — worked out line by line.'}
        </span>
      </span>
      <span className="liz-monthcard__go" aria-hidden>
        <Icon name="arrow_forward" size={20} />
      </span>
    </Link>
  )
}

/**
 * Links shared before the currency switch moved into the page carry
 * `?basket=zwg` or `?power=zwg`. Honour them, and keep the address bar
 * in step with the switches so a link copied now carries the choice too.
 */
export function FxFromUrl({ names }: { names: string[] }) {
  useEffect(() => {
    const url = new URL(window.location.href)
    for (const name of names) {
      if (url.searchParams.get(name) === 'zwg') {
        const el = document.querySelector<HTMLInputElement>(`input[name="${name}"][value="zwg"]`)
        if (el && !el.disabled) el.checked = true
      }
    }

    function onChange(e: Event) {
      const t = e.target
      if (!(t instanceof HTMLInputElement) || !names.includes(t.name)) return
      const next = new URL(window.location.href)
      if (t.value === 'zwg') next.searchParams.set(t.name, 'zwg')
      else next.searchParams.delete(t.name)
      window.history.replaceState(window.history.state, '', next)
    }
    document.addEventListener('change', onChange)
    return () => document.removeEventListener('change', onChange)
  }, [names])

  return null
}
