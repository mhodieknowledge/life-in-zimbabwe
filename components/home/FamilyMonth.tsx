import Link from 'next/link'
import { Icon } from '@/components/ui'
import { FAMILY_RENT } from '@/data/reference-rent'

/**
 * A standard family's month, in one figure: food and basics, ZESA and
 * rent, for two adults and two children.
 *
 * It is a band rather than a card because it is the answer the cards
 * around it are parts of. The basket card above prices the groceries and
 * the electricity card prices the power; this puts them beside the rent
 * and adds them up, so the figure a household actually recognises (what
 * a month costs) is on the page without anybody having to answer a
 * question first.
 *
 * Whole dollars, and "about": the rent is a mean of asking rents, and
 * cents beside it would claim a precision the sum does not have. The
 * total is the sum of the rounded parts, so it adds up as printed.
 *
 * The rent is the one part not read off our own data, so it says where
 * it came from and on what day, in the band itself rather than on a
 * page nobody opens.
 */
type Part = { id: string; label: string; usd: number; note: string }

const HREF: Record<string, string> = {
  power: '/calculators/electricity',
}

const whole = (v: number) => `US$${Math.round(v).toLocaleString('en-GB')}`

export function FamilyMonth({ month }: { month: { parts: Part[]; basketId: string } }) {
  const parts = month.parts.map((p) => ({ ...p, usd: Math.round(p.usd) }))
  const total = parts.reduce((s, p) => s + p.usd, 0)
  const share = (v: number) => Math.round((v / total) * 100)
  const href = (p: Part) => (p.id === 'food' ? `/baskets/${month.basketId}` : HREF[p.id])
  const readOn = new Date(`${FAMILY_RENT.readOn}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })

  return (
    <section className="liz-familymonth" aria-labelledby="family-month-title">
      <div className="liz-familymonth__glow" aria-hidden="true" />

      <div className="liz-familymonth__head">
        <p className="liz-familymonth__eyebrow">
          <Icon name="group" size={16} />
          A standard family&rsquo;s month
        </p>
        <h2 id="family-month-title" className="liz-familymonth__title">
          About <span className="liz-familymonth__figure num">{whole(total)}</span> a month
        </h2>
        <p className="liz-familymonth__sub">
          What two adults and two children spend on the basics: the groceries and household basket, a
          month of ZESA, and rent for a two- or three-bedroom house.
        </p>
      </div>

      <div
        className="liz-familymonth__bar"
        role="img"
        aria-label={parts.map((p) => `${p.label} ${share(p.usd)}%`).join(', ')}
      >
        {parts.map((p) => (
          <span key={p.id} className={`liz-familymonth__seg liz-familymonth__seg--${p.id}`} style={{ flexGrow: p.usd }} />
        ))}
      </div>

      <ul className="liz-familymonth__parts">
        {parts.map((p) => {
          const body = (
            <>
              <span className={`liz-familymonth__dot liz-familymonth__dot--${p.id}`} aria-hidden="true" />
              <span className="liz-familymonth__label">{p.label}</span>
              <span className="liz-familymonth__usd num">{whole(p.usd)}</span>
              <span className="liz-familymonth__note">
                {p.note} · {share(p.usd)}%
              </span>
            </>
          )
          const to = href(p)
          return (
            <li key={p.id} className="liz-familymonth__part" data-part={p.id}>
              {to ? (
                <Link href={to} className="liz-familymonth__link">
                  {body}
                </Link>
              ) : (
                <span className="liz-familymonth__link">{body}</span>
              )}
            </li>
          )
        })}
      </ul>

      <div className="liz-familymonth__foot">
        <Link href="/plan" className="liz-familymonth__cta">
          Work out your own month
          <Icon name="arrow_forward" size={18} />
        </Link>
        <p className="liz-familymonth__source">
          Food and electricity are today&rsquo;s prices. Rent is the mean asking rent of the{' '}
          {FAMILY_RENT.listings} two- and three-bedroom houses listed in Harare&rsquo;s high-density suburbs
          on{' '}
          <a href={FAMILY_RENT.source.url} target="_blank" rel="noopener noreferrer">
            {FAMILY_RENT.source.name}
          </a>{' '}
          on {readOn}; it varies a great deal by suburb.
        </p>
      </div>
    </section>
  )
}
