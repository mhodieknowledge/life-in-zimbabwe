import type { Metadata } from 'next'
import type { ReactNode } from 'react'
import Image from 'next/image'
import Link from '@/components/ui/Link'
import {
  APPLIANCES, APPLIANCE_ICON, DEFAULT_PATTERN, DEFAULT_WINDOW, USAGE_PATTERN_MAP,
  suggestionsFor, windowHours, type ClockWindow,
} from '@/lib/calc/appliances'
import { NETWORKS, bundlesForNetwork } from '@/lib/calc/mobile'
import { PRESETS, priceProfile, shelfPage, kindLabel, lineWants } from '@/lib/calc/preset-baskets'
import {
  readPlan, planParams, toProfile, transportMonthly, isSet,
  one, SECTIONS, SECTION_LINES, countedLines, type PlanState, type SP, type Section,
} from '@/lib/calc/plan-state'
import { pickedBasketCost } from '@/lib/calc/basket-pick'
import { planBudget, conversionRates, todaySnapshot } from '@/lib/home-data'
import { searchGroceryItems, shelfItemsByIds } from '@/lib/db/queries'
import { productImage } from '@/lib/taxonomy/product-images'
import { perUnitText } from '@/lib/format'
import { PageHeader, Button, Icon } from '@/components/ui'
import { GoForm } from '@/components/ui/GoButton'
import { Field, TextInput, CarryForward } from '@/components/form'
import { Slider } from '@/components/form/Slider'
import { ApplianceCard } from '@/components/appliance-card'
import { ProductPick } from '@/components/shop/ProductTile'
import { ShelfSearch, ShelfMore, SHELF_FORM } from '@/components/shop/Shelf'
import { RememberSituation } from '@/components/home/RememberSituation'
import { encodeSituation } from '@/lib/situation'

export const dynamic = 'force-dynamic'

/* With anything in the address it is one reader's month: not a page to
   index, and its links lead to endlessly many more. */
export async function generateMetadata({ searchParams }: { searchParams: Promise<SP> }): Promise<Metadata> {
  const sp = await searchParams
  return {
    title: 'Your month',
    description: 'What a month costs you, built from what you actually buy, run and travel.',
    ...(Object.keys(sp).length ? { robots: { index: false, follow: false } } : {}),
  }
}

/**
 * Your month, as a hub rather than a queue.
 *
 * This was a wizard: eleven questions, next, next, next, and an answer
 * at the end most readers never reached. Every question had to be
 * passed through to get to the one you came for, and the total — the
 * thing the whole exercise is about — stayed invisible until the last
 * screen.
 *
 * So the last screen is now the first. The total sits at the top,
 * starting at nothing, and under it one card per part of a month. Open
 * a card, answer that one thing, and you are handed straight back to
 * the total with it counted. Nothing is compulsory and nothing is in a
 * fixed order: somebody who only wants to know what their electricity
 * costs fills in electricity and leaves.
 *
 * The total counts only what has been answered. The engine will happily
 * price a whole household from presets, and a figure that is partly our
 * assumptions wearing the reader's clothes is exactly what this site
 * exists not to produce — so a card nobody has opened contributes
 * nothing, and says so.
 *
 * Panels are this same route with `?open=`, and the plan is the query
 * string, so a month survives a reload, can be sent to somebody, and
 * works with JavaScript off.
 */

const usd = (v: number) => `US$${v.toFixed(2)}`

const hubHref = (plan: PlanState) => `/plan?${planParams(plan).toString()}`

const panelHref = (plan: PlanState, section: Section, extra: Record<string, string> = {}) => {
  const q = planParams(plan)
  q.set('open', section)
  for (const [k, v] of Object.entries(extra)) q.set(k, v)
  return `/plan?${q.toString()}`
}

/**
 * Everything the reader has said, minus the keys a panel re-asks.
 *
 * A panel carries the whole plan through its own form, so answering one
 * section can never quietly drop another. `drop` takes exact keys and,
 * for anything ending in `_`, whole families of them.
 */
function carry(plan: PlanState, drop: string[] = []): Record<string, string> {
  const q = planParams(plan)
  for (const k of [...q.keys()]) {
    if (drop.includes(k) || drop.some((d) => d.endsWith('_') && k.startsWith(d))) q.delete(k)
  }
  return Object.fromEntries(q.entries())
}

export default async function PlanPage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams
  const plan = readPlan(sp)
  const open = one(sp, 'open')

  if (open === 'household') return <HouseholdPanel plan={plan} />
  if (open === 'food') return <FoodPanel plan={plan} sp={sp} />
  if (open === 'power') return <PowerPanel plan={plan} />
  if (open === 'transport') return <TransportPanel plan={plan} />
  if (open === 'connect') return <ConnectPanel plan={plan} />

  return <Hub plan={plan} />
}

/* ------------------------------------------------------------------ */
/* The hub                                                             */
/* ------------------------------------------------------------------ */

const SECTION_META: Record<Section, { label: string; icon: string }> = {
  household: { label: 'Who lives there', icon: 'group' },
  food: { label: 'Food', icon: 'shopping_basket' },
  power: { label: 'Electricity', icon: 'bolt' },
  transport: { label: 'Transport', icon: 'directions_bus' },
  connect: { label: 'Phone and internet', icon: 'wifi' },
}

async function Hub({ plan }: { plan: PlanState }) {
  const answered = SECTIONS.filter((s) => s !== 'household' && isSet(plan, s))
  const fuel = await pumpPrice(plan)

  const [budget, fx] = await Promise.all([
    answered.length ? planBudget(toProfile(plan, fuel)) : null,
    conversionRates(),
  ])

  /* Only the lines the reader actually supplied the answer behind.
     The rest of the engine's output is its presets, and a preset has
     no business inside somebody's own total. */
  const counted = countedLines(plan)
  const lines = (budget?.categories ?? [])
    .filter((c) => counted.has(c.id) && !c.missing && c.range.typical > 0)
    .sort((a, b) => b.range.typical - a.range.typical)

  const total = lines.reduce((sum, c) => sum + c.range.typical, 0)
  const biggest = lines[0]?.range.typical ?? 0

  /**
   * The total in ZiG, converted line by line.
   *
   * A trolley is paid for at the till, and a till runs on the shop's
   * own rate; a ZESA token is bought at the government's, because that
   * is what the utility charges at. Putting the whole month through one
   * rate would be the mistake this platform exists to avoid, so each
   * line is converted at the rate it is actually paid at and the ZiG
   * figure is the sum of those.
   */
  const gov = fx.government?.rate ?? null
  const shop = fx.store?.rate ?? null
  const rateFor = (id: string) => (id === 'food' || id === 'essentials' ? shop ?? gov : gov)
  const convertible = lines.every((c) => rateFor(c.id) != null)
  const zig = lines.length && convertible
    ? lines.reduce((sum, c) => sum + c.range.typical * (rateFor(c.id) as number), 0)
    : null

  const valueFor = (s: Section): string | null => {
    if (!isSet(plan, s)) return null
    if (s === 'household') {
      const kids = plan.children ? ` · ${plan.children} child${plan.children === 1 ? '' : 'ren'}` : ''
      return `${plan.adults} adult${plan.adults === 1 ? '' : 's'}${kids}`
    }
    const mine = (budget?.categories ?? []).filter(
      (c) => SECTION_LINES[s].includes(c.id) && counted.has(c.id) && !c.missing,
    )
    if (!mine.length) return 'Added'
    return usd(mine.reduce((sum, c) => sum + c.range.typical, 0))
  }

  return (
    <div className="page page-narrow liz-hub">
      <PageHeader eyebrow="Your month" title="What it comes to" />

      <section className="liz-tot">
        <p className="liz-tot__usd num">{usd(total)}</p>
        {zig != null && <p className="liz-tot__zig num">ZiG {Math.round(zig).toLocaleString()}</p>}
      </section>

      <ul className="liz-hcards">
        {SECTIONS.map((s) => {
          const value = valueFor(s)
          return (
            <li key={s}>
              <Link href={panelHref(plan, s)} className="liz-hcard" data-set={value ? '' : undefined}>
                <span className="liz-hcard__icon" aria-hidden>
                  <Icon name={SECTION_META[s].icon} size={20} />
                </span>
                <span className="liz-hcard__text">
                  <span className="liz-hcard__label">{SECTION_META[s].label}</span>
                  <span className="liz-hcard__value num">{value ?? 'Add'}</span>
                </span>
                <Icon name="chevron_right" size={18} aria-hidden />
              </Link>
            </li>
          )
        })}
      </ul>

      {lines.length > 0 && (
        <details className="liz-viz">
          <summary className="liz-viz__open">
            <Icon name="bar_chart" size={18} aria-hidden />
            Visualise my monthly consumption
            <Icon name="expand_more" size={18} aria-hidden />
          </summary>

          <div className="liz-bars">
            {lines.map((c) => (
              <div key={c.id} className="liz-bar">
                <span className="liz-bar__label">{c.label}</span>
                <span className="liz-bar__row">
                  <span className="liz-bar__track" aria-hidden>
                    <span
                      className="liz-bar__fill"
                      style={{ width: `${biggest > 0 ? Math.max(4, (c.range.typical / biggest) * 100) : 0}%` }}
                    />
                  </span>
                  <span className="liz-bar__value num">{usd(c.range.typical)}</span>
                </span>
              </div>
            ))}
          </div>
        </details>
      )}

      {lines.length > 0 && (
        <RememberSituation
          value={encodeSituation({
            adults: plan.adults,
            children: plan.children,
            lifestyle: 'balanced',
            housingMonthly: null,
          })}
        />
      )}
    </div>
  )
}

/** The pump price the reader's litres are bought at, if one is held. */
async function pumpPrice(plan: PlanState): Promise<number | null> {
  if (plan.transportMode !== 'fuel') return null
  const today = await todaySnapshot()
  return today.fuel.find((f) => f.id === plan.fuelType)?.price ?? null
}

/* ------------------------------------------------------------------ */
/* Shared panel furniture                                              */
/* ------------------------------------------------------------------ */

function Panel({
  plan,
  title,
  crumb = 'Your month',
  crumbHref,
  figure,
  wide,
  children,
}: {
  plan: PlanState
  title: string
  crumb?: string
  crumbHref?: string
  figure?: string | null
  wide?: boolean
  children: ReactNode
}) {
  return (
    <div className={`page ${wide ? '' : 'page-narrow'} liz-cfg`}>
      <PageHeader breadcrumb={[{ label: crumb, href: crumbHref ?? hubHref(plan) }]} title={title} />
      {figure && <p className="liz-cfg__figure num">{figure}</p>}
      {children}
    </div>
  )
}

/**
 * A bottom sheet, with no JavaScript in it.
 *
 * A nested choice — which ready-made basket, which bundle — is a small
 * decision, and sending somebody to a new page and back for it loses
 * their place for no gain. The sheet is a checkbox and a sibling
 * selector: the trigger is a `<label>` anywhere on the page pointing at
 * the same id.
 *
 * The checkbox carries no name, so a sheet can sit inside a form
 * without submitting anything of its own.
 */
function Sheet({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <>
      <input type="checkbox" id={id} className="liz-sheet__switch" />
      <div className="liz-sheet">
        <label className="liz-sheet__scrim" htmlFor={id} aria-label="Close" />
        <div className="liz-sheet__panel" role="group" aria-label={title}>
          <span className="liz-sheet__grip" aria-hidden />
          <div className="liz-sheet__head">
            <h2 className="liz-sheet__title">{title}</h2>
            <label className="liz-sheet__x" htmlFor={id} aria-label="Close">
              <Icon name="close" size={20} />
            </label>
          </div>
          <div className="liz-sheet__body">{children}</div>
        </div>
      </div>
    </>
  )
}

function DoneBar({ children }: { children: ReactNode }) {
  return <div className="liz-cfg__done">{children}</div>
}

/* ------------------------------------------------------------------ */
/* Who lives there                                                     */
/* ------------------------------------------------------------------ */

function HouseholdPanel({ plan }: { plan: PlanState }) {
  return (
    <Panel plan={plan} title="Who lives there?">
      <form method="get" action="/plan" className="liz-cfg__form">
        <CarryForward values={carry(plan, ['adults', 'children'])} />

        <Slider name="adults" label="Adults" min={1} max={12} defaultValue={plan.adults} unit="adult" units="adults" />
        <Slider name="children" label="Children" min={0} max={12} defaultValue={plan.children} unit="child" units="children" />

        <DoneBar>
          <Button type="submit" variant="filled" size="lg" full>Done</Button>
        </DoneBar>
      </form>
    </Panel>
  )
}

/* ------------------------------------------------------------------ */
/* Food                                                                */
/* ------------------------------------------------------------------ */

/**
 * Two ways in, then one list to check.
 *
 * Nobody assembles a month of groceries out of a catalogue of five
 * thousand items — that is a blank page with a search box on it. So
 * there are four ready-made baskets to start from, and the shelf for
 * anyone who would rather pick their own. Both land on the same
 * review: every item, what it costs, a way to drop one and a way to
 * add more.
 */
async function FoodPanel({ plan, sp }: { plan: PlanState; sp: SP }) {
  if (one(sp, 'pick') === 'manual') return <ShelfPanel plan={plan} sp={sp} />

  const items = plan.foodItems ?? []
  const [resolved, presets] = await Promise.all([
    items.length ? shelfItemsByIds(items) : Promise.resolve([]),
    Promise.all(
      PRESETS.map(async (p) => ({ preset: p, out: await priceProfile(p, plan.adults, plan.children) })),
    ),
  ])

  const priced = resolved.length
    ? await pickedBasketCost(
        resolved.map((i) => ({ itemId: i.id, name: i.name, unit: i.unit })),
        plan.adults,
        plan.children,
        'USD',
        plan.quantities,
      )
    : null

  const without = (dropId: string) => {
    const q = planParams({ ...plan, foodItems: items.filter((i) => i !== dropId) })
    q.set('open', 'food')
    return `/plan?${q.toString()}`
  }

  const baskets = (
    <Sheet id="sheet-baskets" title={items.length ? 'Start again from a basket' : 'Choose a basket'}>
      <ul className="liz-presets">
        {presets.map(({ preset, out }) =>
          out ? (
            <li key={preset.id}>
              <Link
                href={`/plan?${(() => {
                  const q = planParams({ ...plan, foodItems: out.ids, quantities: out.quantities, basketId: preset.id })
                  q.set('open', 'food')
                  return q.toString()
                })()}`}
                className="liz-preset"
              >
                <span className="liz-preset__head">
                  <span className="liz-preset__label">{preset.label}</span>
                  <span className="liz-preset__price num">{usd(out.priced.typical)}</span>
                </span>
                {/* The kinds, not the brands. What distinguishes these
                    baskets is that one has meat in it and one does not;
                    "cou choice oldfshnd brown sugar 500" says nothing
                    about that and takes three lines to say it. */}
                <span className="liz-preset__items">
                  {preset.lines.slice(0, 4).map((l) => `${kindLabel(l.kind).toLowerCase()} ${lineWants(l)}`).join(', ')}
                  {preset.lines.length > 4 && `, and ${preset.lines.length - 4} more`}
                  {(() => {
                    const gaps = out.lines.filter((l) => !l.product).length
                    return gaps ? ` · ${gaps} not priced today` : ''
                  })()}
                </span>
              </Link>
            </li>
          ) : null,
        )}
      </ul>
    </Sheet>
  )

  if (!priced) {
    return (
      <Panel plan={plan} title="Food">
        <div className="liz-ways">
          <label className="liz-way" htmlFor="sheet-baskets">
            <Icon name="shopping_basket" size={26} aria-hidden />
            <span className="liz-way__label">Choose from a basket</span>
          </label>
          <Link href={panelHref(plan, 'food', { pick: 'manual' })} className="liz-way">
            <Icon name="add_circle" size={26} aria-hidden />
            <span className="liz-way__label">Add manually</span>
          </Link>
        </div>
        {baskets}
      </Panel>
    )
  }

  return (
    <Panel plan={plan} title="Your food" figure={usd(priced.typical)}>
      {/* The quantity is the one thing in this list that is ours rather
          than the shop's: how much of something a household gets
          through in a month is an assumption, and a coarse one — the
          aisle a product sits in cannot tell a loaf of bread from a
          packet of salt. So it is shown as a number the reader can
          change, and a line they have set is priced on their figure. */}
      <form method="get" action="/plan" className="liz-cfg__form">
        <CarryForward values={carry(plan, ['q_'])} />

        <ul className="liz-goods liz-goods--edit">
          {priced.lines.map((l) => (
            <li key={l.itemId}>
              <span className="liz-good">
                <span className="liz-good__media">
                  <Image src={productImage(l.name)} alt="" fill sizes="40px" loading="lazy" />
                </span>
                <span className="liz-good__text">
                  <span className="liz-good__name">{l.name}</span>
                  <span className="liz-good__qtyin">
                    {/* Empty means "use ours", and ours is the
                        placeholder. Prefilling the derived figure would
                        turn every line into the reader's own the moment
                        they pressed Done, and their food would then stop
                        moving when the household did. */}
                    <input
                      type="number"
                      name={`q_${l.itemId}`}
                      defaultValue={l.mine ? l.quantity : ''}
                      placeholder={String(l.quantity)}
                      min={0}
                      step="any"
                      inputMode="decimal"
                      aria-label={`How much ${l.name} a month`}
                    />
                    <span className="liz-good__qty">
                      {l.pack ? `× ${l.pack}` : ''} at {usd(l.unitPrice)}
                    </span>
                  </span>
                </span>
                <span className="liz-good__cost num">{usd(l.monthly)}</span>
                {/* Inside the quantities form, so it submits a form of
                    its own, rendered below: a link here made every
                    subset of a basket a URL for crawlers to walk. */}
                <button type="submit" form={`drop-${l.itemId}`} className="liz-gobtn liz-good__drop" aria-label={`Remove ${l.name}`}>
                  <Icon name="close" size={16} aria-hidden />
                </button>
              </span>
            </li>
          ))}
        </ul>

        {priced.unpriced.length > 0 && (
          <p className="liz-cfg__note">No current price for {priced.unpriced.join(', ')}.</p>
        )}

        <div className="liz-cfg__actions">
          <Button href={panelHref(plan, 'food', { pick: 'manual' })} variant="tonal" icon="add">
            Add more
          </Button>
          <label className="liz-btn liz-btn--tonal liz-btn--label" htmlFor="sheet-baskets">
            <Icon name="swap_horiz" size={19} />
            Another basket
          </label>
        </div>

        <DoneBar>
          <Button type="submit" variant="filled" size="lg" full>Done</Button>
        </DoneBar>
      </form>

      {priced.lines.map((l) => (
        <GoForm key={l.itemId} id={`drop-${l.itemId}`} href={without(l.itemId)} />
      ))}

      {baskets}
    </Panel>
  )
}

/** The shelf, for picking your own. */
async function ShelfPanel({ plan, sp }: { plan: PlanState; sp: SP }) {
  const query = (one(sp, 'q') ?? '').trim()
  const chosen = plan.foodItems ?? []

  /* Products in their packs: a reader ticks the 2 kg bag of sugar, not
     sugar in general. The first page is rendered here and the rest
     arrives as the reader scrolls (ShelfMore). A search that finds
     nothing priced still says which catalogue items it knows, so a gap
     reads as a gap. */
  const page = await shelfPage(query.length >= 2 ? query : '', 0, SHELF_PAGE)
  const shelf: { itemId: string; name: string; pack: string | undefined; perUnit: string | null; price: number | null }[] = page.items.length
    ? page.items.map((p) => ({ itemId: p.id, name: p.name, pack: p.pack, perUnit: perUnitText(p.unitPrice, p.unit, p.packQty), price: p.median }))
    : query.length >= 2
      ? (await searchGroceryItems(query, 12)).map((h) => ({ itemId: h.id, name: h.name, pack: undefined, perUnit: null, price: null }))
      : []

  /* Anything already chosen that this page is not showing has to travel
     as a hidden field, or a search for "rice" quietly deletes the other
     twelve things in the basket. */
  const shown = new Set(shelf.map((i) => i.itemId))
  const offscreen = chosen.filter((id) => !shown.has(id))

  return (
    <Panel plan={plan} title="Add what you buy" crumb="Food" crumbHref={panelHref(plan, 'food')} wide>
      <form method="get" action="/plan" className="liz-search liz-search--shelf">
        <CarryForward values={{ ...carry(plan, []), open: 'food', pick: 'manual' }} />
        <ShelfSearch initial={query} />
      </form>

      <form method="get" action="/plan" className="liz-cfg__form" id={SHELF_FORM}>
        <CarryForward values={{ ...carry(plan, ['foodItems', 'q_']), open: 'food' }} />

        <div className="liz-picks">
          {shelf.map((i) => (
            <ProductPick
              key={i.itemId}
              name={i.name}
              pack={i.pack}
              perUnit={i.perUnit}
              price={i.price}
              inputName="foodItems"
              value={i.itemId}
              checked={chosen.includes(i.itemId)}
            />
          ))}
          <ShelfMore
            key={query}
            query={query.length >= 2 ? query : ''}
            start={page.items.length}
            more={page.items.length > 0 && page.more}
            chosen={chosen}
            offscreen={offscreen}
          />
        </div>

        {shelf.length === 0 && <p className="liz-cfg__note">Nothing on the shelf matches “{query}”.</p>}

        <DoneBar>
          <Button type="submit" variant="filled" size="lg" full>Done</Button>
        </DoneBar>
      </form>
    </Panel>
  )
}

/** The first page of the picker's shelf; the rest loads as the reader scrolls. */
const SHELF_PAGE = 48

/* ------------------------------------------------------------------ */
/* Electricity                                                         */
/* ------------------------------------------------------------------ */

const GROUPS = [
  { key: 'essential', label: 'Around the house', icon: 'home' },
  { key: 'kitchen', label: 'Kitchen and laundry', icon: 'restaurant' },
  { key: 'comfort', label: 'Heating, water and air', icon: 'water_drop' },
]

/**
 * The bill calculator's own appliance picker, used here.
 *
 * The planner asked about electricity in its own way and got its own
 * answer, so one house could produce two different bills depending on
 * which page you asked. There is one picker now, and one arithmetic
 * behind it.
 */
function PowerPanel({ plan }: { plan: PlanState }) {
  const on = new Set(plan.appliances ?? [])

  return (
    <Panel plan={plan} title="What do you run?" wide>
      <form method="get" action="/plan" className="liz-cfg__form">
        <CarryForward values={carry(plan, ['on_', 'h_', 'w_'])} />
        {/* Marks the question as answered even when the answer is
            "nothing", so an empty house does not read as an unopened
            card and quietly get the preset one back. */}
        <input type="hidden" name="on_none" value="0" />

        {GROUPS.map((g) => (
          <section key={g.key} className="liz-apgroup">
            <h2 className="liz-ugroup">
              <Icon name={g.icon} size={15} />
              {g.label}
            </h2>
            <div className="liz-apgrid">
              {APPLIANCES.filter((a) => a.group === g.key).map((a) => {
                /* The window is the answer and the hours are arithmetic
                   on it, so a stored window wins. Where the reader has
                   stated hours and no window — a suggestion tapped, or
                   a hand-made link — the tile must show that total
                   rather than a default window contradicting it. */
                const stated = plan.applianceHours[a.id]
                const win: ClockWindow | null =
                  parseWindow(plan.applianceWindows[a.id]) ??
                  (stated == null ? DEFAULT_WINDOW[a.id] ?? null : null)
                const preset = USAGE_PATTERN_MAP.get(DEFAULT_PATTERN[a.id])?.hoursPerDay ?? 2

                return (
                  <ApplianceCard
                    key={a.id}
                    id={a.id}
                    label={a.label}
                    icon={APPLIANCE_ICON[a.id]}
                    style={a.usageStyle}
                    suggestions={suggestionsFor(a.id)}
                    defaultOn={on.has(a.id)}
                    defaultHours={stated ?? (a.usageStyle === 'clock' && win ? windowHours(win) : preset)}
                    defaultWindow={win}
                  />
                )
              })}
            </div>
          </section>
        ))}

        <DoneBar>
          <Button type="submit" variant="filled" size="lg" full>Done</Button>
        </DoneBar>
      </form>
    </Panel>
  )
}

/** "20-6" back into a window, ignoring anything that is not two hours. */
function parseWindow(raw: string | undefined): ClockWindow | null {
  if (!raw) return null
  const m = raw.match(/^(\d{1,2})-(\d{1,2})$/)
  if (!m) return null
  const from = Number(m[1])
  const to = Number(m[2])
  if (from > 23 || to > 23) return null
  return { from, to }
}

/* ------------------------------------------------------------------ */
/* Transport                                                           */
/* ------------------------------------------------------------------ */

/**
 * Two ways of knowing, both things a person can answer.
 *
 * A fare and the days you go in is arithmetic. Litres a day at the
 * pump price is arithmetic. What this asked before — mode, distance
 * band, frequency, vehicle class — was a model asking to be fed, and
 * what came out was less certain than either.
 */
async function TransportPanel({ plan }: { plan: PlanState }) {
  const today = await todaySnapshot()
  const monthly = transportMonthly(plan, await pumpPrice(plan))

  return (
    <Panel plan={plan} title="Getting around" figure={monthly != null ? usd(monthly) : null}>
      <form method="get" action="/plan" className="liz-cfg__form">
        <CarryForward
          values={carry(plan, [
            'transportMode', 'farePerDay', 'daysPerWeek',
            'litresPerDay', 'fuelType', 'transportMonthly',
          ])}
        />

        <div className="liz-modes">
          <label className="liz-mode">
            <input type="radio" name="transportMode" value="fare" defaultChecked={plan.transportMode !== 'fuel'} />
            <Icon name="directions_bus" size={22} aria-hidden />
            <span>I pay fares</span>
          </label>
          <label className="liz-mode">
            <input type="radio" name="transportMode" value="fuel" defaultChecked={plan.transportMode === 'fuel'} />
            <Icon name="local_gas_station" size={22} aria-hidden />
            <span>I drive</span>
          </label>
          <label className="liz-mode">
            <input type="radio" name="transportMode" value="given" defaultChecked={plan.transportMode === 'given'} />
            <Icon name="payments" size={22} aria-hidden />
            <span>I know the total</span>
          </label>
        </div>

        <fieldset className="liz-block">
          <legend className="liz-block__title">Fares</legend>
          <Field label="What you spend in a day">
            <TextInput
              type="number" name="farePerDay" min={0} step="any" inputMode="decimal" prefix="US$"
              defaultValue={plan.farePerDay ?? ''}
            />
          </Field>
          <Field label="Days a week you travel">
            <TextInput
              type="number" name="daysPerWeek" min={0} max={7} step={1} inputMode="numeric"
              defaultValue={plan.daysPerWeek ?? 5}
            />
          </Field>
        </fieldset>

        <fieldset className="liz-block">
          <legend className="liz-block__title">Fuel</legend>
          <Field label="Litres you put in a day">
            <TextInput
              type="number" name="litresPerDay" min={0} step="any" inputMode="decimal"
              defaultValue={plan.litresPerDay ?? ''}
            />
          </Field>

          {/* The fuel calculator lands here: it works out a month from
              a distance and a consumption figure, and this is where
              that figure goes rather than being recomputed from a band
              that does not match the car. */}
          {today.fuel.length > 0 && (
            <div className="liz-modes liz-modes--sm">
              {today.fuel.map((f) => (
                <label key={f.id} className="liz-mode">
                  <input
                    type="radio" name="fuelType" value={f.id}
                    defaultChecked={plan.fuelType === f.id}
                  />
                  <span>{f.name}</span>
                  <span className="liz-mode__at num">{usd(f.price)} a litre</span>
                </label>
              ))}
            </div>
          )}
        </fieldset>

        <fieldset className="liz-block">
          <legend className="liz-block__title">Or the month, if you know it</legend>
          <Field label="What getting around costs you a month">
            <TextInput
              type="number" name="transportMonthly" min={0} step="any" inputMode="decimal" prefix="US$"
              defaultValue={plan.transportGiven ?? ''}
            />
          </Field>
        </fieldset>

        <DoneBar>
          <Button type="submit" variant="filled" size="lg" full>Done</Button>
        </DoneBar>
      </form>
    </Panel>
  )
}

/* ------------------------------------------------------------------ */
/* Phone and internet                                                  */
/* ------------------------------------------------------------------ */

/**
 * A network, a bundle, and a line for the home.
 *
 * Econet is the only network whose bundles are collected, so a NetOne
 * or Telecel subscriber is asked what they spend rather than shown
 * Econet's ladder with another name on it. Presenting one network's
 * tariff as another's is precisely the kind of quiet substitution this
 * platform is built to refuse.
 */
async function ConnectPanel({ plan }: { plan: PlanState }) {
  const bundles = await bundlesForNetwork('econet')
  const chosen = bundles.find((b) => b.itemId === plan.bundleItemId) ?? null

  return (
    <Panel plan={plan} title="Phone and internet">
      <form method="get" action="/plan" className="liz-cfg__form">
        <CarryForward
          values={carry(plan, ['network', 'bundleItemId', 'phoneCount', 'mobileMonthly', 'internetMonthly'])}
        />

        <fieldset className="liz-block">
          <legend className="liz-block__title">Your network</legend>
          <div className="liz-nets">
            {NETWORKS.filter((n) => n.id !== 'other').map((n) => (
              <label key={n.id} className="liz-net">
                <input
                  type="radio" name="network" value={n.id}
                  defaultChecked={(plan.network ?? 'econet') === n.id}
                />
                <span>{n.label}</span>
              </label>
            ))}
          </div>

          <label className="liz-pickrow" htmlFor="sheet-bundles">
            <span className="liz-pickrow__label">Data bundle</span>
            <span className="liz-pickrow__value num">
              {chosen ? `${chosen.name} · ${usd(chosen.price)}` : 'Choose'}
            </span>
            <Icon name="chevron_right" size={18} aria-hidden />
          </label>

          <Field label="Phones in the house">
            <TextInput
              type="number" name="phoneCount" min={1} max={12} step={1} inputMode="numeric"
              defaultValue={plan.phoneCount}
            />
          </Field>

          <Field label="Or what you spend on data a month">
            <TextInput
              type="number" name="mobileMonthly" min={0} step="any" inputMode="decimal" prefix="US$"
              defaultValue={plan.mobileMonthly ?? ''}
            />
          </Field>
        </fieldset>

        <fieldset className="liz-block">
          <legend className="liz-block__title">Home internet</legend>
          <Field label="What you pay a month">
            <TextInput
              type="number" name="internetMonthly" min={0} step="any" inputMode="decimal" prefix="US$"
              defaultValue={plan.internetMonthly ?? ''}
            />
          </Field>
        </fieldset>

        <DoneBar>
          <Button type="submit" variant="filled" size="lg" full>Done</Button>
        </DoneBar>

        <Sheet id="sheet-bundles" title="Bundles, as Econet prices them">
          <div className="liz-bundles">
            {bundles.map((b) => (
              <label key={b.itemId} className="liz-bundle">
                <input
                  type="radio" name="bundleItemId" value={b.itemId}
                  defaultChecked={plan.bundleItemId === b.itemId}
                />
                <span className="liz-bundle__mark" aria-hidden />
                <span className="liz-bundle__body">
                  <span className="liz-bundle__name">{b.name}</span>
                </span>
                <span className="liz-bundle__price num">{usd(b.price)}</span>
              </label>
            ))}
          </div>
          <label className="liz-sheet__done" htmlFor="sheet-bundles">Done</label>
        </Sheet>
      </form>
    </Panel>
  )
}
