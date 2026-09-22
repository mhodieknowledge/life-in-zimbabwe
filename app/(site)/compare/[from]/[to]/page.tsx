import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { Suspense } from 'react'
import { cityComparison, comparisonSummary } from '@/lib/home-data'
import { LIFESTYLES, TENURES, type Lifestyle, type Tenure } from '@/lib/calc/budget'
import { formatRange } from '@/lib/calc/range'
import { COMPARABILITY_LABEL, type Comparability } from '@/lib/calc/comparability'
import type { CompareLine } from '@/lib/calc/compare'
import { locations } from '@/lib/db/queries'
import { PageHeader, SectionHeader, Card, Chip, Button, Icon, type ChipTone } from '@/components/ui'

export const revalidate = 300

/**
 * Two cities, side by side, on a page of their own.
 *
 * The comparison used to live under the form that produced it, which
 * meant the answer began halfway down the screen behind four selects
 * the reader had already filled in. Choosing and reading are different
 * activities: /compare asks, this page answers, and the answer has a
 * URL somebody can send to the person they are moving with.
 *
 * The table is the page. Everything else — the verdict, the summary,
 * the actions — sits around it, because the one thing a reader came for
 * is the line-by-line and they should not have to hunt for it.
 *
 * On the summary: a model writes it, from the figures this page already
 * computed, and every numeral it produces is checked against those
 * figures before it is shown. It never looks anything up. A cost-of-
 * living number that arrived from a search engine could not be traced
 * to an observation with a date and a source, which is the whole
 * promise of the platform.
 */

type Params = { from: string; to: string }
type SP = Record<string, string | string[] | undefined>

const one = (sp: SP, k: string) => (Array.isArray(sp[k]) ? (sp[k] as string[])[0] : (sp[k] as string | undefined))

const HOUSEHOLDS = [
  { value: '1:0', label: 'Just me', phrase: 'one person', adults: 1, children: 0 },
  { value: '2:0', label: 'Me and my partner', phrase: 'a couple', adults: 2, children: 0 },
  { value: '2:2', label: 'Family with children', phrase: 'a family of four', adults: 2, children: 2 },
]

const money = (v: number) => `US$${Math.round(v).toLocaleString()}`
const bare = (v: number) => Math.round(v).toLocaleString()
const signed = (v: number) => (v > 0 ? `+US$${bare(v)}` : v < 0 ? `−US$${bare(-v)}` : 'US$0')

const VERDICT_TONE: Record<Comparability, ChipTone> = {
  comparable: 'positive',
  partial: 'caution',
  incomparable: 'neutral',
}

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { from, to } = await params
  const cities = await locations('city')
  const a = cities.find((c) => c.id === from)?.name
  const b = cities.find((c) => c.id === to)?.name
  if (!a || !b) return { title: 'Compare two cities' }
  return {
    title: `${a} or ${b}?`,
    description: `What the same household spends in ${a} and in ${b}, line by line, from collected prices.`,
  }
}

/** The chip a row carries, or nothing when the row is plainly sound. */
function rowChip(l: CompareLine): { label: string; tone: ChipTone; icon: string } | null {
  if (l.verdict === 'incomparable') return { label: 'Not held', tone: 'neutral', icon: 'block' }
  if (l.scope === 'national') return { label: 'National', tone: 'neutral', icon: 'public' }
  if (l.scope === 'yours') return { label: 'Yours', tone: 'neutral', icon: 'person' }
  if (l.verdict === 'partial') return { label: 'Indicative', tone: 'caution', icon: 'help' }
  return null
}

export default async function ComparisonPage({
  params,
  searchParams,
}: {
  params: Promise<Params>
  searchParams: Promise<SP>
}) {
  const { from, to } = await params
  const sp = await searchParams

  const cities = await locations('city')
  const valid = (id: string) => cities.some((c) => c.id === id)
  if (!valid(from) || !valid(to) || from === to) notFound()

  const picked = HOUSEHOLDS.find((h) => h.value === one(sp, 'household')) ?? HOUSEHOLDS[2]
  const lifestyleRaw = (one(sp, 'lifestyle') ?? 'balanced') as Lifestyle
  const lifestyle = LIFESTYLES.some((l) => l.id === lifestyleRaw) ? lifestyleRaw : 'balanced'
  const tenure = TENURES.some((t) => t.id === one(sp, 'tenure')) ? (one(sp, 'tenure') as Tenure) : undefined
  const rentRaw = Number(one(sp, 'housingMonthly'))
  const housingMonthly = Number.isFinite(rentRaw) && rentRaw > 0 ? rentRaw : undefined

  const cmp = await cityComparison(from, to, {
    adults: picked.adults,
    children: picked.children,
    lifestyle,
    ...(tenure ? { tenure } : {}),
    ...(housingMonthly != null ? { housingMonthly } : {}),
  })
  if (!cmp) notFound()

  const q = new URLSearchParams({ household: picked.value, lifestyle })
  if (tenure) q.set('tenure', tenure)
  if (housingMonthly != null) q.set('housingMonthly', String(housingMonthly))
  const planFor = (cityId: string) => `/plan?cityId=${cityId}&${q.toString()}&step=result`

  return (
    <div className="page" style={{ paddingBottom: 48 }}>
      <PageHeader
        breadcrumb={[{ label: 'Compare', href: '/compare' }]}
        eyebrow="Side by side"
        title={`${cmp.a.name} or ${cmp.b.name}?`}
        chips={
          <>
            <Chip tone={VERDICT_TONE[cmp.verdict]} icon={cmp.verdict === 'comparable' ? 'check' : 'info'}>
              {COMPARABILITY_LABEL[cmp.verdict]}
            </Chip>
            <Chip icon="group">{picked.label}</Chip>
            <Chip icon="tune">{LIFESTYLES.find((l) => l.id === lifestyle)?.label}</Chip>
            {tenure && <Chip icon="home_work">{TENURES.find((t) => t.id === tenure)?.label}</Chip>}
          </>
        }
        action={
          <Button href={`/compare?edit=1&from=${from}&to=${to}&${q.toString()}`} variant="outlined" icon="tune">
            Change
          </Button>
        }
      />

      {/* The verdict -------------------------------------------------
        *
        * Two columns on anything wider than a phone: the answer and
        * its caveat on the left, the two monthly figures on the
        * right. Stacked, the sentence ran to about half the card's
        * width and left the other half empty, which read as though
        * something had failed to load. */}
      <section style={{ marginTop: 22 }}>
        <Card variant="filled" padding={22}>
          <div className="liz-verdict">
            <div className="liz-verdict__call">
              {cmp.totalDifference == null ? (
                <>
                  <p className="t-metric" style={{ lineHeight: 1.1 }}>No total to compare</p>
                  <p className="t-sm liz-verdict__why">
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
                  <p className="t-sm liz-verdict__why">
                    {cmp.decisive ? (
                      <>
                        {picked.phrase.charAt(0).toUpperCase() + picked.phrase.slice(1)} living the
                        same way would spend about {money(Math.abs(cmp.totalDifference))} a month{' '}
                        {cmp.totalDifference < 0 ? 'less' : 'more'} in {cmp.b.name} than in{' '}
                        {cmp.a.name}.
                      </>
                    ) : (
                      <>
                        The two come out {money(Math.abs(cmp.totalDifference))} a month apart, and the
                        rent bands underneath that gap are wide enough to move it by{' '}
                        {money(cmp.noiseBand)} on their own. We cannot tell you which is cheaper — not
                        that they cost the same, but that our evidence will not separate them.
                      </>
                    )}
                  </p>
                </>
              )}
            </div>

            <div className="liz-verdict__totals">
              {[cmp.a, cmp.b].map((side) => (
                <div key={side.cityId} className="liz-verdict__total">
                  <span className="liz-verdict__city">{side.name}</span>
                  <span className="liz-verdict__figure num">
                    {formatRange(side.budget.total, money, bare)}
                  </span>
                  <span className="liz-verdict__unit">a month</span>
                </div>
              ))}
            </div>
          </div>
        </Card>
      </section>

      {/* What a model makes of it ------------------------------------ */}
      <Suspense fallback={null}>
        <SummaryPanel
          from={from}
          to={to}
          household={{
            adults: picked.adults,
            children: picked.children,
            lifestyle,
            ...(tenure ? { tenure } : {}),
            ...(housingMonthly != null ? { housingMonthly } : {}),
          }}
        />
      </Suspense>

      {/* The table --------------------------------------------------- */}
      <section style={{ marginTop: 32 }}>
        <SectionHeader
          title="Line by line"
          subtitle={`The same household in both, priced through the same engine.`}
        />

        <div className="liz-cmptable" role="table" aria-label={`${cmp.a.name} compared with ${cmp.b.name}`}>
          <div className="liz-cmptable__head" role="row">
            <span role="columnheader">Category</span>
            <span role="columnheader">{cmp.a.name}</span>
            <span role="columnheader">{cmp.b.name}</span>
            <span role="columnheader">Difference</span>
          </div>

          {cmp.lines.map((l) => {
            const chip = rowChip(l)
            const why = l.verdict === 'incomparable' || (l.verdict === 'partial' && l.major)
            return (
              <div key={l.id} className="liz-cmptable__row" role="row">
                <span className="liz-cmptable__cat" role="cell">
                  <span className="liz-cmptable__name">{l.label}</span>
                  {chip && (
                    <Chip tone={chip.tone} icon={chip.icon} size="sm">
                      {chip.label}
                    </Chip>
                  )}
                  {why && <span className="liz-cmptable__why">{l.reason}</span>}
                </span>

                <span className="liz-cmptable__v num" role="cell" data-label={cmp.a.name}>
                  {l.a && !l.a.missing ? formatRange(l.a.range, money, bare) : '—'}
                </span>
                <span className="liz-cmptable__v num" role="cell" data-label={cmp.b.name}>
                  {l.b && !l.b.missing ? formatRange(l.b.range, money, bare) : '—'}
                </span>
                <span
                  className="liz-cmptable__d num"
                  role="cell"
                  data-label="Difference"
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
            )
          })}
        </div>

        {cmp.national.length > 0 && (
          <Card variant="outlined" padding={16} style={{ marginTop: 16 }}>
            <div style={{ display: 'flex', gap: 10 }}>
              <Icon name="public" size={18} style={{ color: 'var(--text-3)', flexShrink: 0, marginTop: 2 }} />
              <p className="t-sm" style={{ color: 'var(--text-2)' }}>
                {cmp.local.length > 0 ? (
                  <>
                    Only <strong>{cmp.local.join(' and ').toLowerCase()}</strong>{' '}
                    {cmp.local.length === 1 ? 'is' : 'are'} priced city by city.
                  </>
                ) : (
                  <>Nothing on this comparison is priced city by city.</>
                )}{' '}
                {cmp.national.join(', ')} {cmp.national.length === 1 ? 'is' : 'are'} held as one national
                figure and applied to both, so {cmp.national.length === 1 ? 'it comes' : 'they come'} out
                identical. That is the shape of our data, not a finding that the two cities charge the
                same. <a href="/contribute" className="liz-link">Local prices you send in change this.</a>
              </p>
            </div>
          </Card>
        )}

        {cmp.excluded.length > 0 && (
          <Card variant="outlined" padding={16} style={{ marginTop: 12 }}>
            <div style={{ display: 'flex', gap: 10 }}>
              <Icon name="info" size={18} style={{ color: 'var(--text-3)', flexShrink: 0, marginTop: 2 }} />
              <p className="t-sm" style={{ color: 'var(--text-2)' }}>
                {cmp.excluded.join(' and ')} {cmp.excluded.length === 1 ? 'is' : 'are'} left out of both
                totals rather than counted as zero, so the real cost in both cities is higher than the
                figures above — by an amount we cannot yet say.
              </p>
            </div>
          </Card>
        )}

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 22 }}>
          <Button href={planFor(cmp.a.cityId)} variant="tonal" trailingIcon="arrow_forward">
            Plan for {cmp.a.name}
          </Button>
          <Button href={planFor(cmp.b.cityId)} variant="tonal" trailingIcon="arrow_forward">
            Plan for {cmp.b.name}
          </Button>
          <Button href={`/compare/${to}/${from}?${q.toString()}`} variant="text" icon="swap_horiz">
            Swap them round
          </Button>
        </div>
      </section>
    </div>
  )
}

/**
 * The summary, in its own boundary.
 *
 * Streamed so the table is on screen while a model is still writing,
 * and rendered only if the draft passes the grounding check — a
 * sentence carrying a figure nobody computed is discarded rather than
 * shown.
 */
async function SummaryPanel({
  from,
  to,
  household,
}: {
  from: string
  to: string
  household: Parameters<typeof comparisonSummary>[2]
}) {
  const summary = await comparisonSummary(from, to, household)
  if (!summary) return null

  return (
    <section style={{ marginTop: 16 }}>
      <Card variant="outlined" padding={20}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
          <Icon name="auto_awesome" size={16} style={{ color: 'var(--primary)' }} />
          <span className="t-label">What this means</span>
        </div>
        <p className="t-body" style={{ color: 'var(--text-1)', maxWidth: '68ch' }}>{summary.text}</p>
        <p className="t-xs" style={{ color: 'var(--text-3)', marginTop: 12 }}>
          Written from the figures in the table below, and checked against them — every number in it
          came from the calculation, not from the model.
        </p>
      </Card>
    </section>
  )
}
