import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import Link from 'next/link'
import { cityRanking, homeCities } from '@/lib/home-data'
import { LIFESTYLES, TENURES, type Lifestyle, type Tenure } from '@/lib/calc/budget'
import { formatRange } from '@/lib/calc/range'
import { PageHeader, Card, Icon, Button, Disclosure } from '@/components/ui'
import { Field, StepActions, Select, TextInput } from '@/components/form'

export const revalidate = 300

export const metadata: Metadata = {
  title: 'Compare two cities',
  description: 'Pick two Zimbabwean cities and see what the same household spends in each, line by line.',
}

/**
 * Choosing, and only choosing.
 *
 * This page used to do both jobs: the form at the top, the answer
 * underneath it. That put the thing the reader came for halfway down
 * the screen, behind four selects they had already filled in, and it
 * meant the comparison had no address of its own — the result was a
 * query string on a form rather than a page you could send to the
 * person you are moving with.
 *
 * So this asks, and `/compare/[from]/[to]` answers. Submitting redirects
 * there, which also means every link already in the wild —
 * `/compare?from=x&to=y` from a city page, from the front page, from a
 * two-year-old message — lands on the new page rather than breaking.
 */

type SP = Record<string, string | string[] | undefined>

function one(sp: SP, k: string): string | undefined {
  const v = sp[k]
  return Array.isArray(v) ? v[0] : v
}

const HOUSEHOLDS = [
  { value: '1:0', label: 'Just me', phrase: 'one person', adults: 1, children: 0 },
  { value: '2:0', label: 'Me and my partner', phrase: 'a couple', adults: 2, children: 0 },
  { value: '2:2', label: 'Family with children', phrase: 'a family of four', adults: 2, children: 2 },
]

const money = (v: number) => `US$${Math.round(v).toLocaleString()}`
const bare = (v: number) => Math.round(v).toLocaleString()

export default async function ComparePage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams

  const cities = await homeCities()
  const options = cities.map((c) => ({ value: c.id, label: c.name }))
  const valid = (id: string | undefined) => (id && options.some((o) => o.value === id) ? id : undefined)

  const fallbackA = options[0]?.value ?? 'harare-city'
  const fallbackB = options[1]?.value ?? 'bulawayo-city'

  const fromId = valid(one(sp, 'from')) ?? fallbackA
  const askedTo = valid(one(sp, 'to'))
  const toId = askedTo === fromId ? undefined : askedTo
  const toIdFinal = toId ?? (fromId === fallbackB ? fallbackA : fallbackB)

  const picked = HOUSEHOLDS.find((h) => h.value === one(sp, 'household')) ?? HOUSEHOLDS[2]
  const lifestyleRaw = (one(sp, 'lifestyle') ?? 'balanced') as Lifestyle
  const lifestyle = LIFESTYLES.some((l) => l.id === lifestyleRaw) ? lifestyleRaw : 'balanced'
  const tenure: Tenure | undefined = TENURES.some((t) => t.id === one(sp, 'tenure'))
    ? (one(sp, 'tenure') as Tenure)
    : undefined
  const rentRaw = Number(one(sp, 'housingMonthly'))
  const housingMonthly = Number.isFinite(rentRaw) && rentRaw > 0 ? rentRaw : undefined

  /* Both cities named — the answer lives on its own page. Anything
     arriving with only one, or with neither, stays here and asks.
     `edit=1` is how the result page sends a reader back to change
     something: without it this would redirect them straight to the
     answer they just left. */
  if (one(sp, 'edit') !== '1' && valid(one(sp, 'from')) && askedTo && askedTo !== fromId) {
    const q = new URLSearchParams({ household: picked.value, lifestyle })
    if (tenure) q.set('tenure', tenure)
    if (housingMonthly != null) q.set('housingMonthly', String(housingMonthly))
    redirect(`/compare/${fromId}/${askedTo}?${q.toString()}`)
  }

  return (
    <div className="page page-narrow" style={{ paddingBottom: 44 }}>
      <PageHeader eyebrow="Compare" title="Here, or there?" />

      <p className="t-sm" style={{ color: 'var(--text-2)', marginTop: 8, maxWidth: '54ch' }}>
        Pick two cities and the household you are pricing for. We run the same engine over both and
        show you what differs — and what our evidence will not settle.
      </p>

      <form method="get" style={{ marginTop: 22 }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          <div className="liz-cmp-pickers">
            <Field label="Living in" htmlFor="from">
              <Select id="from" name="from" defaultValue={fromId} options={options} />
            </Field>
            <div className="liz-cmp-pickers__arrow" aria-hidden>
              <Icon name="arrow_forward" size={18} />
            </div>
            <Field label="Thinking about" htmlFor="to">
              <Select id="to" name="to" defaultValue={toIdFinal} options={options} />
            </Field>
          </div>

          <div className="liz-cmp-pickers liz-cmp-pickers--pair">
            <Field label="Who is moving?" htmlFor="household">
              <Select
                id="household"
                name="household"
                defaultValue={picked.value}
                options={HOUSEHOLDS.map((h) => ({ value: h.value, label: h.label }))}
              />
            </Field>
            <Field label="How you like to live" htmlFor="lifestyle">
              <Select
                id="lifestyle"
                name="lifestyle"
                defaultValue={lifestyle}
                options={LIFESTYLES.map((l) => ({ value: l.id, label: l.label }))}
              />
            </Field>
          </div>

          {/* Housing travels with the reader. An owner is not a tenant in
              the other place either, and somebody living with family does
              not start paying rent by moving. */}
          <div className="liz-cmp-pickers liz-cmp-pickers--pair">
            <Field label="Your home" htmlFor="tenure">
              <Select
                id="tenure"
                name="tenure"
                defaultValue={tenure ?? 'rent'}
                options={TENURES.map((t) => ({ value: t.id, label: t.label }))}
              />
            </Field>
            <Field label="Rent or bond you would pay" htmlFor="housingMonthly">
              <TextInput
                id="housingMonthly"
                type="number"
                name="housingMonthly"
                min={0}
                step="any"
                inputMode="decimal"
                prefix="US$"
                placeholder="leave blank for each city's band"
                defaultValue={housingMonthly ?? ''}
              />
            </Field>
          </div>
        </div>

        <StepActions submitLabel="Compare these two" />
      </form>

      {/* Still shopping around ------------------------------------- */}
      <section style={{ marginTop: 34 }}>
        <Disclosure label="Every city we can price, cheapest first" tone="quiet">
          <AllCities household={picked} lifestyle={lifestyle} fromId={fromId} />
        </Disclosure>
      </section>
    </div>
  )
}

/**
 * The old ranking, demoted and caveated.
 *
 * Kept because somebody with no city in mind is a real reader, removed
 * from the default view because the order is not as knowable as a
 * numbered list makes it look. Each row starts a comparison rather than
 * being an answer in itself.
 */
async function AllCities({
  household,
  lifestyle,
  fromId,
}: {
  household: (typeof HOUSEHOLDS)[number]
  lifestyle: Lifestyle
  fromId: string
}) {
  const { ranked, unpriced } = await cityRanking(household.adults, household.children, lifestyle)

  return (
    <Card variant="filled" padding={18}>
      <p className="t-sm" style={{ color: 'var(--text-2)', marginBottom: 14 }}>
        What {household.phrase} spends a month, on what we can price. Rent drives almost all of the
        spread and every rent figure here is a compiled band, so read the order as a rough grouping
        rather than a league table — cities within about {money(50)} of each other are not
        meaningfully apart.
      </p>

      <div style={{ display: 'flex', flexDirection: 'column' }}>
        {/* A city cannot be compared with itself, so the one already
            chosen is not offered as the other side. */}
        {ranked.filter((c) => c.cityId !== fromId).map((c, i) => (
          <Link
            key={c.cityId}
            className="liz-cityrow"
            href={`/compare/${fromId}/${c.cityId}?household=${household.value}&lifestyle=${lifestyle}`}
          >
            <span className="liz-cityrow__rank">{i + 1}</span>
            <span className="liz-cityrow__name">{c.name}</span>
            <span className="t-sm num" style={{ fontWeight: 620 }}>{formatRange(c.range, money, bare)}</span>
            <Icon name="arrow_forward" size={18} style={{ color: 'var(--text-3)' }} />
          </Link>
        ))}
      </div>

      {unpriced.length > 0 && (
        <p className="t-xs" style={{ color: 'var(--text-3)', marginTop: 14 }}>
          No rent is held for {unpriced.map((u) => u.name).join(', ')}, so {unpriced.length === 1 ? 'it is' : 'they are'} not
          listed — a total without rent would not be a cost of living.
        </p>
      )}
    </Card>
  )
}
