import type { Metadata } from 'next'
import { cityRanking } from '@/lib/home-data'
import { LIFESTYLES, type Lifestyle } from '@/lib/calc/budget'
import { formatRange } from '@/lib/calc/range'
import { PageHeader, Card, Icon, Button, SectionHeader } from '@/components/ui'
import { Field, ChoiceCards, StepActions } from '@/components/form'

export const revalidate = 300

export const metadata: Metadata = {
  title: 'Which city is cheaper',
  description: 'See what the same household spends in each Zimbabwean city, cheapest first.',
}

/**
 * One question: where is it cheaper to live?
 *
 * This page used to offer three comparison modes — by rate basis, by city,
 * by household archetype — rendered as a matrix of columns with rows like
 * "COICOP 04.1" and a headline spread between the official and cash
 * exchange rate. It was built for someone auditing the engine, not for
 * someone deciding where to live, and nobody without the vocabulary could
 * read it.
 *
 * Now: pick your household, see the cities ranked cheapest first, with
 * the four lines that actually differ underneath. Everything runs through
 * the same engine as the planner, so this page and a plan can never
 * disagree.
 */

type SP = Record<string, string | string[] | undefined>

function one(sp: SP, k: string): string | undefined {
  const v = sp[k]
  return Array.isArray(v) ? v[0] : v
}

const HOUSEHOLDS = [
  /* `label` is how it is offered; `phrase` is how it reads inside a
     sentence — "what just me spends a month" is not English. */
  { value: '1:0', label: 'Just me', phrase: 'one person', adults: 1, children: 0 },
  { value: '2:0', label: 'Me and my partner', phrase: 'a couple', adults: 2, children: 0 },
  { value: '2:2', label: 'Family with children', phrase: 'a family of four', adults: 2, children: 2 },
]

const money = (v: number) => `US$${Math.round(v).toLocaleString()}`
const bare = (v: number) => Math.round(v).toLocaleString()

export default async function ComparePage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams
  const householdValue = one(sp, 'household') ?? '2:2'
  const picked = HOUSEHOLDS.find((h) => h.value === householdValue) ?? HOUSEHOLDS[2]

  const lifestyleRaw = (one(sp, 'lifestyle') ?? 'balanced') as Lifestyle
  const lifestyle = LIFESTYLES.some((l) => l.id === lifestyleRaw) ? lifestyleRaw : 'balanced'

  /* Cached: this is ten cities through the whole budget engine, and the
     page offers nine combinations of household and tier. See
     lib/home-data.ts for why the cache lives there rather than here. */
  const { ranked, unpriced } = await cityRanking(picked.adults, picked.children, lifestyle)

  const cheapest = ranked[0]
  const dearest = ranked[ranked.length - 1]
  const gap = cheapest && dearest ? dearest.range.typical - cheapest.range.typical : 0

  return (
    <div className="page page-narrow" style={{ paddingBottom: 44 }}>
      <PageHeader
        eyebrow="Compare"
        title="Where is it cheaper to live?"
      />

      {/* Who we are pricing for ------------------------------------- */}
      <form method="get" style={{ marginTop: 18 }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
          <Field label="Who is moving?" group>
            <ChoiceCards
              name="household"
              value={picked.value}
              columns={1}
              options={HOUSEHOLDS.map((h) => ({ value: h.value, label: h.label }))}
            />
          </Field>

          <Field label="How you like to live" group>
            <ChoiceCards
              name="lifestyle"
              value={lifestyle}
              columns={1}
              options={LIFESTYLES.map((l) => ({ value: l.id, label: l.label, sub: l.hint }))}
            />
          </Field>
        </div>

        <StepActions submitLabel="Show me" />
      </form>

      {/* The answer -------------------------------------------------- */}
      {ranked.length > 0 && (
        <section style={{ marginTop: 36 }}>
          <SectionHeader
            title={`What ${picked.phrase} spends a month`}
            subtitle={
              gap > 20
                ? `${cheapest.name} works out about ${money(gap)} a month cheaper than ${dearest.name}.`
                : 'The cities we can price come out close to each other.'
            }
          />

          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {ranked.map((c, i) => (
              <Card key={c.cityId} variant="outlined" padding={18}>
                <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
                    <span className="liz-cityrow__rank">{i + 1}</span>
                    <span style={{ fontSize: 17, fontWeight: 680 }}>{c.name}</span>
                    {i === 0 && ranked.length > 1 && <span className="liz-cityrow__tag">Cheapest</span>}
                  </div>
                  <span className="t-metric-sm num">{formatRange(c.range, money, bare)}</span>
                </div>

                <div className="liz-comparebars">
                  {c.breakdown.map((b) => (
                    <div key={b.label} className="liz-comparebar">
                      <span className="liz-comparebar__label">{b.label}</span>
                      <span className="liz-comparebar__value num">{formatRange(b.range, money, bare)}</span>
                    </div>
                  ))}
                </div>

                <div style={{ marginTop: 14 }}>
                  <Button href={`/plan?cityId=${c.cityId}&household=${picked.value}&lifestyle=${lifestyle}&step=area`} variant="text" size="sm" trailingIcon="arrow_forward">
                    Plan for {c.name}
                  </Button>
                </div>
              </Card>
            ))}
          </div>

          <Card variant="outlined" padding={16} style={{ marginTop: 18 }}>
            <div style={{ display: 'flex', gap: 10 }}>
              <Icon name="info" size={18} style={{ color: 'var(--text-3)', flexShrink: 0, marginTop: 2 }} />
              <p className="t-sm" style={{ color: 'var(--text-2)' }}>
                Rent is the biggest difference between cities and the hardest thing to pin down,
                so treat these as a guide rather than a quote.
                {unpriced.length > 0 && (
                  <>
                    {' '}We have no rent for {unpriced.map((u) => u.name).join(', ')} yet, so they are
                    not listed — a total without rent would not be a cost of living.
                  </>
                )}
              </p>
            </div>
          </Card>
        </section>
      )}
    </div>
  )
}
