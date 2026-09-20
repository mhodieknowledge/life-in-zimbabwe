import { redirect } from 'next/navigation'
import type { Metadata } from 'next'
import { headers } from 'next/headers'
import { refCategories } from '@/lib/db/reference'
import { locations } from '@/lib/db/queries'
import { contributionSchema, submitContribution, clientFingerprint, contributionStats } from '@/lib/contributions'
import { rateLimit } from '@/lib/ratelimit'
import { PageHeader, SectionHeader, Card, Chip, Button, Icon, Disclosure } from '@/components/ui'
import { StatusChip } from '@/components/data'
import { Field, FieldGrid, TextInput, Textarea, Select, SegmentedField } from '@/components/form'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Contribute a price',
  description: 'Report a price you actually paid. Rent and supermarket staples cannot be collected automatically.',
}

async function submit(formData: FormData) {
  'use server'

  const h = await headers()
  const fingerprint = clientFingerprint(h)

  const limit = rateLimit(`contribute:${fingerprint}`, 30, 3_600_000, 5000)
  if (!limit.allowed) redirect('/contribute?error=' + encodeURIComponent('Too many submissions. Please try again later.'))

  /* An untouched "work it out from the name" select submits an empty
     string, which is not the same as not answering. Dropping the blanks
     lets the optional fields stay optional. */
  const raw = Object.fromEntries(
    [...formData.entries()].filter(([, v]) => !(typeof v === 'string' && v.trim() === '')),
  )
  const parsed = contributionSchema.safeParse(raw)
  if (!parsed.success) {
    const msg = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')
    redirect('/contribute?error=' + encodeURIComponent(msg))
  }

  const result = await submitContribution(parsed.data, { fingerprint })
  if (!result.ok) redirect('/contribute?error=' + encodeURIComponent(result.error))

  redirect('/contribute?done=' + encodeURIComponent(result.message) + '&status=' + result.status)
}

/** The gaps, ranked. Priority is a fact about our coverage, not a slogan. */
const WANTED = [
  { name: 'Rent', hint: 'Any town, any size. Our single biggest gap.', critical: true },
  { name: 'Supermarket staples', hint: 'Mealie meal, bread, oil, sugar, rice.', critical: true },
  { name: 'Kombi & bus fares', hint: 'Not held at all.', critical: false },
  { name: 'Anything outside Harare', hint: 'Almost every current price is from one city.', critical: false },
]

const PIPELINE = [
  ['Validated', 'Plausible value, sane unit price, a currency that existed on the date.'],
  ['Deduplicated', 'A matching report corroborates rather than double-counts.'],
  ['Compared', 'A sharp outlier is held for review, not discarded.'],
  ['Scored', 'Confidence starts below an official source and decays with age.'],
  ['Moderated', 'A person checks it before it appears anywhere public.'],
  ['Shown as a shopper report', 'Marked as coming from someone who was there, not from a price list.'],
]

export default async function ContributePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const sp = await searchParams
  const one = (k: string) => (Array.isArray(sp[k]) ? (sp[k] as string[])[0] : (sp[k] as string | undefined))
  const error = one('error')
  const done = one('done')

  const cities = await locations('city')
  const cats = [...(await refCategories())].sort((a, b) => a.sortOrder - b.sortOrder)
  const stats = await contributionStats()
  const today = new Date().toISOString().slice(0, 10)

  return (
    <div className="page" style={{ paddingBottom: 48 }}>
      <PageHeader
        eyebrow="Contribute"
        title="Report a price you paid"
        chips={
          <>
            <Chip icon="visibility">No account needed</Chip>
            {stats.total > 0 && <Chip icon="database">{stats.total.toLocaleString()} received</Chip>}
            {stats.approved > 0 && <Chip tone="positive" icon="check_circle">{stats.approved.toLocaleString()} published</Chip>}
          </>
        }
      />

      {done && (
        <Card variant="outlined" padding={18} style={{ marginTop: 20, borderColor: 'var(--positive)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Icon name="check_circle" size={20} fill style={{ color: 'var(--positive)' }} />
            <p className="t-body" style={{ fontWeight: 650 }}>Thank you</p>
          </div>
          <p className="t-sm" style={{ color: 'var(--text-2)', marginTop: 6 }}>{done}</p>
          <div style={{ marginTop: 12 }}>
            <Button href="/contribute" variant="text" trailingIcon="arrow_forward">Add another</Button>
          </div>
        </Card>
      )}

      {error && (
        <Card variant="outlined" padding={18} style={{ marginTop: 20, borderColor: 'var(--critical)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Icon name="warning" size={20} style={{ color: 'var(--critical)' }} />
            <p className="t-body" style={{ fontWeight: 650 }}>That did not go through</p>
          </div>
          <p className="t-sm" style={{ color: 'var(--text-2)', marginTop: 6 }}>{error}</p>
        </Card>
      )}

      <div className="liz-split" style={{ marginTop: 28 }}>
        <Card variant="outlined" padding={22}>
          <form action={submit}>
            <p className="t-label" style={{ marginBottom: 16 }}>What you bought</p>
            <FieldGrid>
              <Field
                label="What was it?"
                hint="Write it the way it is on the shelf — “Mealie meal 10kg”, “Bread Lobels”, “Rent, 2-bed flat”. We work out the rest."
                span
              >
                <TextInput name="itemName" required placeholder="Mealie meal 10kg" />
              </Field>
              <Field label="What did you pay?">
                <TextInput type="number" name="value" required min={0.01} step="any" placeholder="0.00" inputMode="decimal" />
              </Field>
              <Field label="In which money?" group>
                <SegmentedField
                  name="currency"
                  value="USD"
                  options={[{ value: 'USD', label: 'USD' }, { value: 'ZWG', label: 'ZiG' }]}
                />
              </Field>
            </FieldGrid>

            {/* The shelf, the pack size and the unit are read off the name,
                the same way the shop collectors read a till line. They are
                here only for the rare case where that reading is wrong. */}
            <div style={{ marginTop: 16 }}>
              <Disclosure label="We got something wrong?" icon="tune" tone="quiet">
                <FieldGrid>
                  <Field label="Put it under" span>
                    <Select
                      name="categoryId"
                      defaultValue=""
                      options={[
                        { value: '', label: 'Work it out from the name' },
                        ...cats.filter((c) => !c.parentId).map((c) => ({ value: c.id, label: c.name })),
                      ]}
                    />
                  </Field>
                  <Field label="Pack size" hint="10 for a 10 kg bag.">
                    <TextInput type="number" name="quantity" min={0.001} step="any" placeholder="from the name" inputMode="decimal" />
                  </Field>
                  <Field label="Sold by">
                    <Select
                      name="unit"
                      defaultValue=""
                      options={[
                        { value: '', label: 'From the name' },
                        ...['kg', 'l', 'each', 'month', 'kwh', 'gb', 'head', 'bundle', 'crate', 'pocket'].map((u) => ({ value: u, label: u })),
                      ]}
                    />
                  </Field>
                </FieldGrid>
              </Disclosure>
            </div>

            <p className="t-label" style={{ margin: '28px 0 16px' }}>Where and when</p>
            <FieldGrid>
              <Field label="Town or city">
                <Select name="locationId" defaultValue="harare-city" options={cities.map((c) => ({ value: c.id, label: c.name }))} />
              </Field>
              <Field label="Date you saw it">
                <TextInput type="date" name="observedAt" required defaultValue={today} max={today} />
              </Field>
              <Field label="Shop or seller" hint="Optional." span>
                <TextInput name="retailerName" placeholder="OK Mbare" />
              </Field>
            </FieldGrid>

            <p className="t-label" style={{ margin: '28px 0 16px' }}>Anything else</p>
            <FieldGrid>
              <Field label="Note" hint="Optional — anything needed to read the figure correctly." span>
                <Textarea name="note" maxLength={500} rows={3} placeholder="Promotion price, ends Friday" />
              </Field>
              <Field label="Link to evidence" hint="Optional — a receipt photo or listing." span>
                <TextInput type="url" name="evidenceUrl" placeholder="https://" />
              </Field>
            </FieldGrid>

            <div style={{ marginTop: 28 }}>
              <Button type="submit" variant="filled" size="lg" full trailingIcon="arrow_forward">Submit</Button>
            </div>

            <p className="t-xs" style={{ color: 'var(--text-3)', marginTop: 12 }}>
              Only a hashed identifier is stored, to stop bulk submissions. Never your address.
            </p>
          </form>
        </Card>

        <div>
          <SectionHeader title="Most useful right now" />
          <Card variant="outlined" padding={18}>
            {WANTED.map((w) => (
              <div
                key={w.name}
                style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '12px 0' }}
              >
                <div style={{ minWidth: 0 }}>
                  <p className="t-body" style={{ fontWeight: 600 }}>{w.name}</p>
                  <p className="t-xs" style={{ color: 'var(--text-3)', marginTop: 1 }}>{w.hint}</p>
                </div>
                <StatusChip status={w.critical ? 'none' : 'thin'} />
              </div>
            ))}
          </Card>

          <div style={{ marginTop: 28 }}>
            <SectionHeader title="What happens to it" />
            <Card variant="outlined" padding={18}>
              <ol style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 14 }}>
                {PIPELINE.map(([t, d], i) => (
                  <li key={t} style={{ display: 'flex', gap: 12 }}>
                    <span
                      className="t-xs num"
                      style={{
                        flexShrink: 0, width: 22, height: 22, borderRadius: 'var(--radius-full)',
                        background: 'var(--surface-2)', color: 'var(--text-3)',
                        display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                      }}
                    >
                      {i + 1}
                    </span>
                    <span style={{ minWidth: 0 }}>
                      <span className="t-sm" style={{ fontWeight: 650, display: 'block' }}>{t}</span>
                      <span className="t-xs" style={{ color: 'var(--text-3)' }}>{d}</span>
                    </span>
                  </li>
                ))}
              </ol>
            </Card>
          </div>

          <div style={{ marginTop: 16 }}>
            <Disclosure label="Why community reports matter here" icon="info" tone="quiet">
              <p className="t-sm" style={{ color: 'var(--text-2)' }}>
                Rent and the weekly shop are two of the biggest lines in any Zimbabwean budget and
                neither can be collected automatically — property portals disallow it and
                supermarket catalogues sit behind paths their robots files put off-limits. Please
                report only prices you have actually seen: a guess submitted in good faith is still
                a guess, and it would sit in the same table as a receipt.
              </p>
            </Disclosure>
          </div>
        </div>
      </div>
    </div>
  )
}
