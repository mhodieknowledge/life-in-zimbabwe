'use client'

/**
 * ZIMSTAT's headline figures, one at a time.
 *
 * A carousel rather than a row that scrolls sideways: a sideways row
 * shows a figure and a half and asks the reader to go looking for the
 * rest, where this shows one figure whole — large enough to read at a
 * glance, with the sentence that makes it mean something under it —
 * and moves on by itself.
 *
 * It advances every seven seconds and stops the moment a reader shows
 * interest: a pointer over it, focus inside it, or a swipe. It does not
 * move at all for anyone who has asked their system for reduced motion,
 * and it never moves while the tab is hidden. Without JavaScript the
 * first slide simply stands, which is a complete statement on its own.
 */
import Link from '@/components/ui/Link'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Icon } from '@/components/ui'

export type StatSlide = {
  id: string
  eyebrow: string
  figure: string
  title: string
  sub: string
  /** A small trend line, drawn server-side as a path in a 120×36 box. */
  spark?: string
}

const INTERVAL = 7000

export function StatCarousel({ slides }: { slides: StatSlide[] }) {
  const [i, setI] = useState(0)
  const [paused, setPaused] = useState(false)
  const [still, setStill] = useState(false)
  const start = useRef<number | null>(null)
  const n = slides.length

  const go = useCallback((to: number) => setI(((to % n) + n) % n), [n])

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    const set = () => setStill(mq.matches)
    set()
    mq.addEventListener('change', set)
    return () => mq.removeEventListener('change', set)
  }, [])

  useEffect(() => {
    if (paused || still || n < 2) return
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') setI((x) => (x + 1) % n)
    }, INTERVAL)
    return () => window.clearInterval(id)
  }, [paused, still, n])

  if (!n) return null

  return (
    <section
      className="liz-car"
      aria-roledescription="carousel"
      aria-label="Official statistics"
      onPointerEnter={() => setPaused(true)}
      onPointerLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setPaused(false) }}
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight') { e.preventDefault(); go(i + 1) }
        if (e.key === 'ArrowLeft') { e.preventDefault(); go(i - 1) }
      }}
    >
      <div className="page liz-car__inner">
        <div
          className="liz-car__viewport"
          onPointerDown={(e) => { start.current = e.clientX }}
          onPointerUp={(e) => {
            if (start.current == null) return
            const dx = e.clientX - start.current
            start.current = null
            if (Math.abs(dx) > 40) { setPaused(true); go(dx < 0 ? i + 1 : i - 1) }
          }}
        >
          <div className="liz-car__track" style={{ transform: `translateX(-${i * 100}%)` }} aria-live={paused ? 'polite' : 'off'}>
            {slides.map((s, k) => (
              <article
                key={s.id}
                className="liz-car__slide"
                role="group"
                aria-roledescription="slide"
                aria-label={`${k + 1} of ${n}`}
                aria-hidden={k !== i}
              >
                <p className="liz-car__eyebrow">{s.eyebrow}</p>
                <div className="liz-car__row">
                  <p className="liz-car__figure num">{s.figure}</p>
                  {s.spark && (
                    <svg className="liz-car__spark" viewBox="0 0 120 36" aria-hidden>
                      <path d={s.spark} fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  )}
                </div>
                <h2 className="liz-car__title">{s.title}</h2>
                <p className="liz-car__sub">{s.sub}</p>
              </article>
            ))}
          </div>
        </div>

        <div className="liz-car__bar">
          <div className="liz-car__dots" role="group" aria-label="Choose a figure">
            {slides.map((s, k) => (
              <button
                key={s.id}
                type="button"
                className="liz-car__dot"
                aria-label={`Show figure ${k + 1} of ${n}`}
                aria-current={k === i ? 'true' : undefined}
                onClick={() => { setPaused(true); go(k) }}
              />
            ))}
          </div>

          <div className="liz-car__nav">
            <button type="button" className="liz-car__btn" aria-label="Previous figure" onClick={() => { setPaused(true); go(i - 1) }}>
              <Icon name="chevron_left" size={22} />
            </button>
            <button type="button" className="liz-car__btn" aria-label="Next figure" onClick={() => { setPaused(true); go(i + 1) }}>
              <Icon name="chevron_right" size={22} />
            </button>
          </div>
        </div>

        <Link href="/data" className="liz-car__more">
          See the statistics
          <Icon name="arrow_forward" size={18} aria-hidden />
        </Link>
      </div>
    </section>
  )
}
