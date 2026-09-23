import Image from 'next/image'
import { Button } from '@/components/ui'

/**
 * The front door.
 *
 * One photograph, public domain. There were three, cross-fading, and
 * every one of them was reused under a licence that requires the
 * photographer to be named — which is a page of credits this site no
 * longer carries. A picture whose licence we cannot honour is not a
 * picture we can publish, so the rotation went and what is left is an
 * image that asks nothing of anybody.
 */
export function Hero({ ctaHref, ctaLabel }: { ctaHref: string; ctaLabel: string }) {
  return (
    <section className="liz-vhero">
      <div className="liz-vhero__img">
        <span className="liz-vhero__frame">
          <Image
            src="/images/banner/skyline.webp"
            alt="Harare from above"
            fill
            priority
            sizes="100vw"
          />
        </span>
      </div>
      <div className="liz-vhero__scrim" aria-hidden="true" />

      <div className="page liz-vhero__inner">
        <div className="liz-vhero__copy anim-rise">
          <h1 className="t-display">The intelligence layer for everyday life in Zimbabwe.</h1>
          <p className="t-body liz-vhero__sub">
            Life in Zim brings together the signals that shape how people live, spend and plan —
            turning fragmented information into a clearer understanding of the country and the
            realities of its households.
          </p>

          <div className="liz-vhero__actions">
            <Button href={ctaHref} variant="filled" size="lg" trailingIcon="arrow_forward">
              {ctaLabel}
            </Button>
          </div>
        </div>
      </div>
    </section>
  )
}
