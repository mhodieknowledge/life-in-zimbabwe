import type { ReactNode } from 'react'
import Image from 'next/image'
import Link from '@/components/ui/Link'
import { notFound } from 'next/navigation'
import type { Metadata } from 'next'
import { PRESETS, presetById, type BasketViewLine } from '@/lib/calc/preset-baskets'
import { readPlan, planParams } from '@/lib/calc/plan-state'
import { basketViews, conversionRates } from '@/lib/home-data'
import { productImage } from '@/lib/taxonomy/product-images'
import { soft } from '@/lib/errors'
import { buildSafe, DataPending } from '@/lib/build-safe'
import { Icon } from '@/components/ui'
import { CurrencyToggle, MoneyFigure } from '@/components/home/CurrencyToggle'

/**
 * One basket, all of it, laid out by aisle.
 *
 * The front page shows a basket's total and its three dearest lines.
 * This is the rest: every line as a row, read down like a shopping
 * list, grouped the way a list is shopped (staples, then oil and sugar, then meat, and so on),
 * each group with its own subtotal, so "where does the money go" can be
 * read at a glance rather than added up.
 *
 * The five baskets are one tap apart, each with its total, and the two
 * ways onward are the two things somebody reading a basket wants next:
 * to make it their own month, or to build their own instead.
 *
 * Five pages, built ahead and refreshed with the data like the front
 * page, from one cached pass over the shelf.
 */
/* Collections refresh pages on demand; this timer is only the fallback. */
export const revalidate = 21600
export const dynamicParams = false

export function generateStaticParams() {
  return PRESETS.map((p) => ({ id: p.id }))
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params
  const preset = presetById(id)
  if (!preset) return { title: 'Not found' }
  return {
    title: `${preset.label} basket`,
    description: `A month of groceries and household basics for ${people(preset.people)} in Zimbabwe, priced from today's supermarket shelves.`,
  }
}

const people = ([lo, hi]: [number, number]) => (lo === hi ? `${lo} people` : `${lo}–${hi} people`)

/** A household of the basket's size, for the planner: two adults, the rest children. */
function household([lo]: [number, number]) {
  const adults = Math.min(2, lo)
  return { adults, children: Math.max(0, lo - adults) }
}

export default async function BasketPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const preset = presetById(id)
  if (!preset) notFound()
  return buildSafe(() => renderBasket(id), () => <DataPending title={`${preset.label} basket`} />)
}

async function renderBasket(id: string) {
  const [views, fx] = await Promise.all([basketViews(), soft('baskets:fx', conversionRates)])
  const view = views.find((v) => v.id === id)
  if (!view) throw new Error(`Basket ${id} could not be priced`)

  /* A trolley is paid for at a till, so ZiG is at the supermarkets' rate,
     as on the front page's basket card. */
  const rate = fx?.store?.rate ?? null
  const show = (v: number) => <MoneyFigure usd={v} rate={rate} />

  const planHref = (() => {
    const q = planParams({
      ...readPlan({}),
      ...household(view.people),
      foodItems: view.plan.ids,
      quantities: view.plan.quantities,
      basketId: view.id,
    })
    q.set('open', 'food')
    return `/plan?${q.toString()}`
  })()

  const priced = view.lineCount - view.missing.length
  const asOf = view.asOf
    ? new Date(view.asOf).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
    : null

  return (
    <div className="liz-basketpage">
      <div className="page">
        <nav aria-label="Breadcrumb" className="liz-bp__crumbs">
          <Link href="/">Home</Link>
          <Icon name="chevron_right" size={14} />
          <span aria-current="page">Baskets</span>
        </nav>

        <header className="liz-bp__head">
          <div className="liz-bp__intro">
            <p className="liz-bp__eyebrow">A month&rsquo;s shopping for {people(view.people)}</p>
            <h1 className="liz-bp__title">{view.label}</h1>
          </div>

          <div className="liz-bp__total">
            <div className="liz-bp__total-head">
              <span className="liz-bp__total-label">Total this month</span>
              <CurrencyToggle name="basketpage" disabled={rate == null} />
            </div>
            <p className="liz-bp__figure num">{show(view.total)}</p>
            <p className="liz-bp__meta">
              {priced} of {view.lineCount} items{asOf ? ` · ${asOf}` : ''}
            </p>
          </div>
        </header>

        <nav className="liz-bp__switch" aria-label="Basket type">
          {views.map((v) => (
            <Link
              key={v.id}
              href={`/baskets/${v.id}`}
              className="liz-bp__chip"
              aria-current={v.id === view.id ? 'page' : undefined}
            >
              <span className="liz-bp__chip-label">{v.label.replace(/ basket$/, '')}</span>
              <span className="liz-bp__chip-price num">US${v.total.toFixed(0)}</span>
            </Link>
          ))}
        </nav>

        <div className="liz-bp__actions">
          <Link href={planHref} className="liz-bp__btn liz-bp__btn--primary">
            <Icon name="calculate" size={19} />
            Use this basket in my month
          </Link>
          <Link href="/plan?open=food&pick=manual" className="liz-bp__btn">
            <Icon name="add_circle" size={19} />
            Create your own food basket
          </Link>
        </div>

        {view.missing.length > 0 && (
          <p className="liz-bp__missing">
            <Icon name="info" size={16} />
            <span>Not priced today: {list(view.missing.map((m) => m.toLowerCase()))}</span>
          </p>
        )}

        {view.groups.map((g) => (
          <section key={g.id} className="liz-bp__group" aria-labelledby={`group-${g.id}`}>
            <header className="liz-bp__group-head">
              <h2 id={`group-${g.id}`} className="liz-bp__group-title">{g.label}</h2>
              <span className="liz-bp__group-total num">{show(g.subtotal)}</span>
            </header>
            <ul className="liz-bp__list">
              {g.lines.map((l) => (
                <li key={l.kind}>
                  <Row line={l} show={show} />
                </li>
              ))}
            </ul>
          </section>
        ))}

      </div>
    </div>
  )
}

/** One line of the basket: what it is, what is bought, and what it costs. */
function Row({ line: l, show }: { line: BasketViewLine; show: (v: number) => ReactNode }) {
  if (!l.product) {
    return (
      <div className="liz-brow liz-brow--missing">
        <span className="liz-brow__media liz-brow__media--empty">
          <Icon name="block" size={18} />
        </span>
        <span className="liz-brow__text">
          <span className="liz-brow__kind">{l.label}</span>
          <span className="liz-brow__name">No current price</span>
          <span className="liz-brow__buys">{l.wants}</span>
        </span>
        <span className="liz-brow__cost liz-brow__cost--none">—</span>
      </div>
    )
  }
  return (
    <Link href={`/products?q=${encodeURIComponent(l.product.name)}`} className="liz-brow">
      <span className="liz-brow__media">
        <Image src={productImage(l.product.name)} alt="" fill sizes="56px" loading="lazy" />
      </span>
      <span className="liz-brow__text">
        <span className="liz-brow__kind">{l.label}</span>
        <span className="liz-brow__name">{l.product.name}</span>
        <span className="liz-brow__buys">
          {l.buys}
          {l.note && <span className="liz-brow__note"> · {l.note}</span>}
        </span>
      </span>
      <span className="liz-brow__cost num">{show(l.cost)}</span>
    </Link>
  )
}

function list(xs: string[]): string {
  return xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`
}

