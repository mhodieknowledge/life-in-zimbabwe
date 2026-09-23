import Image from 'next/image'
import Link from 'next/link'
import { Icon } from '@/components/ui'

/**
 * The second banner, at the foot.
 *
 * A board of cards ends by running out, which is a weak way to leave
 * somebody. This closes the page the way it opened — a photograph, a
 * sentence, one thing to do — and it is the last chance to offer the
 * thing the whole site is for.
 *
 * Public domain, like the banner at the top. A picture whose licence
 * requires a credit is one this site cannot publish, because it no
 * longer carries a credits page.
 */
export function ClosingHero({ href, label }: { href: string; label: string }) {
  return (
    <section className="liz-closer">
      <Image
        src="/images/banner/everyday.webp"
        alt=""
        fill
        sizes="100vw"
        loading="lazy"
        className="liz-closer__img"
      />
      <div className="liz-closer__scrim" aria-hidden />

      <div className="page liz-closer__inner">
        <h2 className="liz-closer__title">What will your month actually cost?</h2>
        <p className="liz-closer__sub">
          Your household, your shopping, your power — priced from what the shops are charging and
          what the tariff says, not from an average of somebody else.
        </p>
        <Link href={href} className="liz-closer__cta">
          {label}
          <Icon name="arrow_forward" size={19} aria-hidden />
        </Link>
      </div>
    </section>
  )
}
