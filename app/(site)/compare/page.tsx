import type { Metadata } from 'next'
import { cityComparison, cityRanking, homeCities } from '@/lib/home-data'
import { LIFESTYLES, TENURES, type Lifestyle, type Tenure } from '@/lib/calc/budget'
import { formatRange } from '@/lib/calc/range'
import { COMPARABILITY_LABEL, type Comparability } from '@/lib/calc/comparability'
import type { CompareLine } from '@/lib/calc/compare'
import { PageHeader, Card, Icon, Button, SectionHeader, Chip, Disclosure, type ChipTone } from '@/components/ui'
import { Field, StepActions, Select, TextInput } from '@/components/form'

export const revalidate = 300

export const metadata: Metadata = {
  title: 'Compare two cities',
  description: 'Price the same household in two Zimbabwean cities and see, line by line, what actually differs.',
}

/**
 * Two cities the reader chose, not ten this page ranked.
 *
 * The version before this one put every city in a league table, cheapest
 * first, for a household the reader picked from three. Two things were
 * wrong with it and neither was the arithmetic.
 *
 * A ranking answers "where is it cheapest". Almost nobody arrives with
 * that question — they arrive with "we are in Harare, my job offer is in
 * Bulawayo, are we better or worse off", which is a comparison between
 * two named places and the household they actually have. A table of ten
 * makes them do the subtraction.
 *
 * And a league table is the most confident format a page can use. It
 * implies the order is knowable and the gaps are real. Here rent is
 * about two-thirds of the total and every rent figure is a compiled
 * band, so ranking Kadoma above Kwekwe by nine dollars was a claim the
 * data could not carry. Worse, most lines are held nationally: two
 * cities came out identical on food, power and mobile, and an identical
 * number reads as a measured finding rather than as an absence of local
 * data.
 *
 * So this page asks for both cities, prices the same household through
 * the whole engine twice, and shows every line with two labels: whether
 * the two sides can honestly be compared, and whether the line can
 * differ between cities at all. The ranking survives, at the bottom,
 * under its own caveat, for the reader who genuinely is shopping around.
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
/** A difference, signed the way a person reads it. */
const signed = (v: number) => (v > 0 ? `+US$${bare(v)}` : v < 0 ? `−US$${bare(-v)}` : 'US$0')

const VERDICT_TONE: Record<Comparability, ChipTone> = {
  comparable: 'positive',
  partial: 'caution',
  incomparable: 'neutral',
}

/**
 * The chip a line carries.
 *
 * Nothing at all when the line was priced in both cities on comparable
 * evidence — a badge on every row is a badge on none.
 */
function lineChip(l: CompareLine): { label: string; tone: ChipTone; icon: string } | null {
  if (l.verdict === 'incomparable') return { label: 'Not comparable', tone: 'neutral', icon: 'block' }
  if (l.scope === 'national') return { label: 'One national figure', tone: 'neutral', icon: 'public' }
  if (l.scope === 'yours') return { label: 'Your figure', tone: 'neutral', icon: 'person' }
  if (l.verdict === 'partial') return { label: 'Indicative', tone: 'caution', icon: 'help' }
  return null
}

export default async function ComparePage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams

  const cities = await homeCities()
  const options = cities.map((c) => ({ value: c.id, label: c.name }))

  const fallbackA = options[0]?.value ?? 'harare-city'
  const fallbackB = options[1]?.value ?? 'bulawayo-city'
  const valid = (id: string | undefined) => (id && options.some((o) => o.value === id) ? id : undefined)

  const fromId = valid(one(sp, 'from')) ?? fallbackA
  /* Two identical cities is a question with no answer, so the second
     picker lands somewhere else rather than erroring. */
  const toId = valid(one(sp, 'to')) === fromId ? undefined : valid(one(sp, 'to'))
  const toIdFinal = toId ?? (fromId === fallbackB ? fallbackA : fallbackB)

  const householdValue = one(sp, 'household') ?? '2:2'
  const picked = HOUSEHOLDS.find((h) => h.value === householdValue) ?? HOUSEHOLDS[2]

  const lifestyleRaw = (one(sp, 'lifestyle') ?? 'balanced') as Lifestyle
  const lifestyle = LIFESTYLES.some((l) => l.id === lifestyleRaw) ? lifestyleRaw : 'balanced'

  /* Housing travels with the reader.
   *
   * The comparison used to price both cities as though the reader were
   * a tenant with no rent of their own, which sets two compiled bands
   * against each other and calls the gap a finding. Somebody who owns,
   * or who would pay the same rent either way, needs the opposite
   * answer: that housing is not what differs for them. */
  const tenure: Tenure | undefined = TENURES.some((t) => t.id === one(sp, 'tenure'))
    ? (one(sp, 'tenure') as Tenure)
    : undefined
  const rentRaw = Number(one(sp, 'housingMonthly'))
  const housingMonthly = Number.isFinite(rentRaw) && rentRaw > 0 ? rentRaw : undefined

  const cmp = await cityComparison(fromId, toIdFinal, {
    adults: picked.adults,
    children: picked.children,
    lifestyle,
    ...(tenure ? { tenure } : {}),
    ...(housingMonthly != null ? { housingMonthly } : {}),
  })

  return (
    <div className="page page-narrow" style={{ paddingBottom: 44 }}>
      <PageHeader
        eyebrow="Compare"
        title="Here, or there?"
      />

      <p className="t-sm" style={{ color: 'var(--text-2)', marginTop: 8, maxWidth: '54ch' }}>
        Price the same household in two cities and see, line by line, what actually differs — and
        what we cannot tell you.
      </p>

      {/* Who and where ---------------------------------------------- */}
      <form method="get" style={{ marginTop: 18 }}>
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

          {/* Housing travels with the reader rather than being assumed
              fresh in each city. An owner is not a tenant in the other
              place either. */}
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

        <StepActions submitLabel="Compare" />
      </form>

      {cmp && (
        <>
          {/* The headline ------------------------------------------- */}
          <section style={{ marginTop: 34 }}>
            <Card variant="filled" padding={22}>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
                <Chip tone={VERDICT_TONE[cmp.verdict]} icon={cmp.verdict === 'comparable' ? 'check' : 'info'}>
                  {COMPARABILITY_LABEL[cmp.verdict]}
                </Chip>
                <Chip icon="group">{picked.label}</Chip>
                <Chip icon="tune">{LIFESTYLES.find((l) => l.id === lifestyle)?.label}</Chip>
              </div>

              {cmp.totalDifference == null ? (
                <>
                  <p className="t-metric" style={{ lineHeight: 1.1 }}>No total to compare</p>
                  <p className="t-sm" style={{ color: 'var(--text-2)', marginTop: 10 }}>
                    A category big enough to change the answer is missing on one side, so subtracting
                    one total from the other would be arithmetic on a hole. The lines below still
                    stand on their own.
                  </p>
                </>
              ) : (
                <>
                  <p className="t-metric num" style={{ lineHeight: 1.1 }}>
                    {cmp.decisive
                      ? `${money(Math.abs(cmp.totalDifference))} ${cmp.totalDifference < 0 ? 'less' : 'more'}`
                      : 'Too close to call'}
                  </p>
                  <p className="t-sm" style={{ color: 'var(--text-2)', marginTop: 10 }}>
                    {cmp.decisive ? (
                      <>
                        {picked.phrase.charAt(0).toUpperCase() + picked.phrase.slice(1)} living the same
                        way would spend about {money(Math.abs(cmp.totalDifference))} a month{' '}
                        {cmp.totalDifference < 0 ? 'less' : 'more'} in {cmp.b.name} than in {cmp.a.name}.
                      </>
                    ) : (
                      <>
                        The two come out {money(Math.abs(cmp.totalDifference))} a month apart, and the
                        rent bands underneath that gap are wide enough to move it by {money(cmp.noiseBand)}{' '}
                        on their own. So we cannot tell you which is cheaper — not that they cost the
                        same, but that our evidence will not separate them.
                      </>
                    )}
                  </p>

                  <div className="liz-cmp-totals">
                    <div>
                      <span className="liz-cmp-totals__label">{cmp.a.name}</span>
                      <span className="liz-cmp-totals__value num">
                        {formatRange(cmp.a.budget.total, money, bare)}
                      </span>
                    </div>
                    <div>
                      <span className="liz-cmp-totals__label">{cmp.b.name}</span>
                      <span className="liz-cmp-totals__value num">
                        {formatRange(cmp.b.budget.total, money, bare)}
                      </span>
                    </div>
                  </div>
                </>
              )}
            </Card>
          </section>

          {/* What can differ at all --------------------------------- */}
          {cmp.national.length > 0 && (
            <section style={{ marginTop: 18 }}>
              <Card variant="outlined" padding={16}>
                <div style={{ display: 'flex', gap: 10 }}>
                  <Icon name="public" size={18} style={{ color: 'var(--text-3)', flexShrink: 0, marginTop: 2 }} />
                  <p className="t-sm" style={{ color: 'var(--text-2)' }}>
                    {cmp.local.length > 0 ? (
                      <>
                        Only <strong>{cmp.local.join(' and ').toLowerCase()}</strong>{' '}
                        {cmp.local.length === 1 ? 'is' : 'are'} priced city by city here.
                      </>
                    ) : (
                      <>Nothing on this comparison is priced city by city.</>
                    )}{' '}
                    {cmp.national.join(', ')} {cmp.national.length === 1 ? 'is' : 'are'} held as one
                    national figure and applied to both, so {cmp.national.length === 1 ? 'it comes' : 'they come'}{' '}
                    out identical. That is the shape of our data, not a finding that the two cities
                    charge the same.{' '}
                    <a href="/contribute" className="liz-link">Local prices you send in change this.</a>
                  </p>
                </div>
              </Card>
            </section>
          )}

          {/* Line by line ------------------------------------------- */}
          <section style={{ marginTop: 32 }}>
            <SectionHeader
              title="Line by line"
              subtitle={`${cmp.a.name} against ${cmp.b.name}, same household in both.`}
            />

            <div className="liz-cmplines">
              {cmp.lines.map((l) => {
                const chip = lineChip(l)
                const showWhy = l.verdict === 'incomparable' || (l.verdict === 'partial' && l.major)
                return (
                  <div key={l.id} className="liz-cmpline">
                    <div className="liz-cmpline__head">
                      <span className="liz-cmpline__name">{l.label}</span>
                      {chip && <Chip tone={chip.tone} icon={chip.icon} size="sm">{chip.label}</Chip>}
                    </div>

                    <div className="liz-cmpline__cells">
                      <div className="liz-cmpline__cell">
                        <span className="liz-cmpline__label">{cmp.a.name}</span>
                        <span className="liz-cmpline__value num">
                          {l.a && !l.a.missing ? formatRange(l.a.range, money, bare) : '—'}
                        </span>
                      </div>
                      <div className="liz-cmpline__cell">
                        <span className="liz-cmpline__label">{cmp.b.name}</span>
                        <span className="liz-cmpline__value num">
                          {l.b && !l.b.missing ? formatRange(l.b.range, money, bare) : '—'}
                        </span>
                      </div>
                      <div className="liz-cmpline__cell liz-cmpline__cell--diff">
                        <span className="liz-cmpline__label">Difference</span>
                        <span
                          className="liz-cmpline__value num"
                          data-dir={
                            l.difference == null || Math.abs(l.difference) < 1
                              ? 'flat'
                              : l.difference < 0
                                ? 'down'
                                : 'up'
                          }
                        >
                          {l.difference == null ? 'Not shown' : signed(l.difference)}
                        </span>
                      </div>
                    </div>

                    {showWhy && <p className="liz-cmpline__why">{l.reason}</p>}
                  </div>
                )
              })}
            </div>

            {cmp.excluded.length > 0 && (
              <Card variant="outlined" padding={16} style={{ marginTop: 16 }}>
                <div style={{ display: 'flex', gap: 10 }}>
                  <Icon name="info" size={18} style={{ color: 'var(--text-3)', flexShrink: 0, marginTop: 2 }} />
                  <p className="t-sm" style={{ color: 'var(--text-2)' }}>
                    {cmp.excluded.join(' and ')} {cmp.excluded.length === 1 ? 'is' : 'are'} left out of
                    both totals rather than counted as zero, so the real cost in both cities is higher
                    than the figures above — by an amount we cannot yet say.
                  </p>
                </div>
              </Card>
            )}

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 20 }}>
              <Button
                href={`/plan?cityId=${cmp.a.cityId}&household=${picked.value}&lifestyle=${lifestyle}${tenure ? `&tenure=${tenure}` : ''}${housingMonthly ? `&housingMonthly=${housingMonthly}` : ''}&step=result`}
                variant="tonal"
                size="sm"
                trailingIcon="arrow_forward"
              >
                Plan for {cmp.a.name}
              </Button>
              <Button
                href={`/plan?cityId=${cmp.b.cityId}&household=${picked.value}&lifestyle=${lifestyle}${tenure ? `&tenure=${tenure}` : ''}${housingMonthly ? `&housingMonthly=${housingMonthly}` : ''}&step=result`}
                variant="tonal"
                size="sm"
                trailingIcon="arrow_forward"
              >
                Plan for {cmp.b.name}
              </Button>
            </div>
          </section>
        </>
      )}

      {/* Still shopping around ------------------------------------- */}
      <section style={{ marginTop: 40 }}>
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
 * Kept because someone with no city in mind is a real reader, removed
 * from the default view because the order is not as knowable as a
 * numbered list makes it look. Each row links back into the comparison
 * above rather than being an answer in itself.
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
        {ranked.map((c, i) => (
          <a
            key={c.cityId}
            className="liz-cityrow"
            href={`/compare?from=${fromId}&to=${c.cityId}&household=${household.value}&lifestyle=${lifestyle}`}
          >
            <span className="liz-cityrow__rank">{i + 1}</span>
            <span className="liz-cityrow__name">{c.name}</span>
            <span className="t-sm num" style={{ fontWeight: 620 }}>{formatRange(c.range, money, bare)}</span>
            <Icon name="arrow_forward" size={18} style={{ color: 'var(--text-3)' }} />
          </a>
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
