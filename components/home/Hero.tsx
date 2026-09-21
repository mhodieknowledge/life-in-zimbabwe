import Image from 'next/image'
import { Button } from '@/components/ui'

/**
 * The front door.
 *
 * Three photographs of ordinary Zimbabwean places, cross-fading. The
 * rotation is CSS — no timer, no state, no JavaScript at all — so it
 * costs nothing on a phone and stops dead under prefers-reduced-motion,
 * where the first frame simply stays put.
 *
 * Only the first image is preloaded. The other two are lazy, because a
 * hero that costs three full-size downloads before the headline paints is
 * a worse hero than one photograph.
 */
const FRAMES = [
  { src: '/images/home/hero/harare-skyline.webp', alt: 'The centre of Harare' },
  { src: '/images/home/hero/bulawayo-street.webp', alt: 'A street in central Bulawayo, shops along both sides' },
  { src: '/images/home/hero/market-day.webp', alt: 'Traders at a produce market in Harare' },
]

export function Hero({ ctaHref, ctaLabel }: { ctaHref: string; ctaLabel: string }) {
  return (
    <section className="liz-vhero">
      <div className="liz-vhero__img">
        {FRAMES.map((f, i) => (
          <span key={f.src} className="liz-vhero__frame" style={{ ['--i' as string]: i }}>
            <Image
              src={f.src}
              /* One of the three is the page's photograph as far as a
                 screen reader is concerned; the other two are the same
                 idea again and would just be noise in the reading. */
              alt={i === 0 ? f.alt : ''}
              aria-hidden={i > 0 || undefined}
              fill
              priority={i === 0}
              loading={i === 0 ? 'eager' : 'lazy'}
              sizes="100vw"
            />
          </span>
        ))}
      </div>
      <div className="liz-vhero__scrim" aria-hidden="true" />

      <div className="page liz-vhero__inner">
        <div className="liz-vhero__copy anim-rise">
          <h1 className="t-display">Know what life in Zimbabwe will really cost you.</h1>
          <p className="t-body liz-vhero__sub">
            Rent. Food. Transport. Electricity. Everyday life — worked out around your household,
            your city, and the way you live.
          </p>

          <div className="liz-vhero__actions">
            <Button href={ctaHref} variant="filled" size="lg" trailingIcon="arrow_forward">
              {ctaLabel}
            </Button>
          </div>

          {/* The question box is deliberately second and deliberately
              quieter. Asking is a real way in, but the product is the
              worked-out month, not a chat window. */}
          <div className="liz-vhero__prompt">
            <label className="liz-vhero__label" htmlFor="liz-hero-ask">
              Or just ask Life in Zim
            </label>
            <form method="get" action="/ask" className="liz-vhero__box">
              <input
                id="liz-hero-ask"
                type="search"
                name="q"
                maxLength={500}
                placeholder="Can a family of 4 live on US$1,500 in Harare?"
              />
              <Button type="submit" variant="filled" icon="auto_awesome">Ask</Button>
            </form>
          </div>
        </div>
      </div>
    </section>
  )
}
