import Link from 'next/link'
import { redirect } from 'next/navigation'
import type { Metadata } from 'next'
import { headers } from 'next/headers'
import { db, schema } from '@/lib/db'
import { locations } from '@/lib/db/queries'
import { contributionSchema, submitContribution, clientFingerprint, contributionStats } from '@/lib/contributions'
import { rateLimit } from '@/lib/ratelimit'
import { SectionHead, GapNotice, Badge, Ledger, LedgerRow } from '@/components/data/ui'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Contribute a price',
  description:
    'Report a price you actually paid. Rent and supermarket staples cannot be collected automatically, so community reports are how those gaps close.',
}

async function submit(formData: FormData) {
  'use server'

  const h = await headers()
  const fingerprint = clientFingerprint(h)

  const limit = rateLimit(`contribute:${fingerprint}`, 30, 3_600_000, 5000)
  if (!limit.allowed) redirect('/contribute?error=' + encodeURIComponent('Too many submissions. Please try again later.'))

  const raw = Object.fromEntries(formData.entries())
  const parsed = contributionSchema.safeParse(raw)
  if (!parsed.success) {
    const msg = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')
    redirect('/contribute?error=' + encodeURIComponent(msg))
  }

  const result = submitContribution(parsed.data, { fingerprint })
  if (!result.ok) redirect('/contribute?error=' + encodeURIComponent(result.error))

  redirect('/contribute?done=' + encodeURIComponent(result.message) + '&status=' + result.status)
}

export default async function ContributePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const sp = await searchParams
  const one = (k: string) => (Array.isArray(sp[k]) ? (sp[k] as string[])[0] : (sp[k] as string | undefined))
  const error = one('error')
  const done = one('done')

  const cities = locations('city')
  const cats = db.select().from(schema.categories).orderBy(schema.categories.sortOrder).all()
  const stats = contributionStats()
  const today = new Date().toISOString().slice(0, 10)

  return (
    <div className="wrap py-10 md:py-14">
      <header className="max-w-[62ch]">
        <p className="unit-label mb-3">Contribute</p>
        <h1 className="text-[clamp(1.9rem,5vw,3rem)]">Report a price you actually paid</h1>
        <p className="mt-4 text-[17px] leading-relaxed" style={{ color: 'var(--ink-soft)' }}>
          Two of the biggest numbers in any Zimbabwean household budget — rent and the weekly
          shop — cannot be collected automatically. Property portals disallow it and supermarket
          catalogues sit behind paths their robots files put off-limits. So this is not a comment
          box: it is how those gaps actually close.
        </p>
      </header>

      {done && (
        <div className="mt-8 border-l-[3px] py-4 pl-4"
             style={{ borderColor: 'var(--good)', background: 'var(--good-soft)' }}>
          <p className="font-semibold">Thank you.</p>
          <p className="mt-1 text-[15px]">{done}</p>
          <p className="mt-2 text-[13px]">
            <Link href="/contribute">Add another →</Link>
          </p>
        </div>
      )}

      {error && (
        <div className="mt-8 border-l-[3px] py-4 pl-4"
             style={{ borderColor: 'var(--accent)', background: 'var(--accent-soft)' }}>
          <p className="font-semibold">That did not go through</p>
          <p className="mt-1 text-[15px]">{error}</p>
        </div>
      )}

      <div className="mt-12 grid gap-12 lg:grid-cols-[26rem_1fr] lg:gap-16">
        <form action={submit}>
          <fieldset className="m-0 border-0 p-0">
            <legend className="unit-label mb-3">What you bought</legend>

            <Field label="Item" hint="Plain name, e.g. “Bread, Lobels 700g” or “Rent, 2-bed flat”.">
              <input type="text" name="itemName" required maxLength={120} placeholder="e.g. Mealie meal 10kg" />
            </Field>

            <Field label="Category">
              <select name="categoryId" required defaultValue="food">
                {cats.filter((c) => !c.parentId).map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </Field>

            <div className="grid grid-cols-[1fr_auto] gap-3">
              <Field label="Price paid">
                <input type="number" name="value" required min={0.01} step="any" placeholder="0.00" />
              </Field>
              <Field label="Currency">
                <select name="currency" defaultValue="USD">
                  <option value="USD">USD</option>
                  <option value="ZWG">ZiG</option>
                </select>
              </Field>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <Field label="Quantity" hint="e.g. 10 for a 10kg bag.">
                <input type="number" name="quantity" min={0.001} step="any" defaultValue={1} />
              </Field>
              <Field label="Unit">
                <select name="unit" defaultValue="kg">
                  {['kg', 'l', 'each', 'month', 'kwh', 'gb', 'head', 'bundle', 'crate', 'pocket'].map((u) => (
                    <option key={u} value={u}>{u}</option>
                  ))}
                </select>
              </Field>
            </div>
          </fieldset>

          <fieldset className="m-0 mt-6 border-0 p-0">
            <legend className="unit-label mb-3">Where and when</legend>

            <Field label="Town or city">
              <select name="locationId" required defaultValue="harare-city">
                {cities.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </Field>

            <Field label="Shop or seller" hint="Optional. Helps us tell retailers apart.">
              <input type="text" name="retailerName" maxLength={80} placeholder="e.g. OK Mbare" />
            </Field>

            <Field label="Date you saw this price">
              <input type="date" name="observedAt" required defaultValue={today} max={today} />
            </Field>
          </fieldset>

          <fieldset className="m-0 mt-6 border-0 p-0">
            <legend className="unit-label mb-3">Anything else</legend>
            <Field label="Note" hint="Optional. Anything that would help someone read this figure correctly.">
              <textarea name="note" maxLength={500} rows={3} placeholder="e.g. Promotion price, ends Friday" />
            </Field>
            <Field label="Link to evidence" hint="Optional. A receipt photo or shop listing, if you have one online.">
              <input type="url" name="evidenceUrl" maxLength={500} placeholder="https://" />
            </Field>
          </fieldset>

          <button type="submit" className="mt-6 w-full px-5 py-3 text-[15px] font-semibold"
                  style={{ background: 'var(--ink)', color: 'var(--ground)', border: 'none', cursor: 'pointer' }}>
            Submit
          </button>

          <p className="mt-3 text-[12px]" style={{ color: 'var(--ink-mute)' }}>
            No account needed. We do not ask for your name or email, and we store only a hashed
            identifier to stop bulk submissions — never your address.
          </p>
        </form>

        <div>
          <SectionHead
            title="What happens to it"
            lede="A submitted price is treated as evidence, not as fact. Here is exactly what it goes through."
          />
          <Ledger>
            {[
              ['Validated', 'Checked for a plausible value, a sane unit price for the category, and a currency that existed on that date.'],
              ['Deduplicated', 'If someone already reported the same price for the same place and day, yours corroborates theirs rather than double-counting.'],
              ['Compared', 'Measured against other reports for the same item. A sharp outlier is held for review, not discarded — it may simply be a different shop.'],
              ['Scored', 'Given a confidence value that starts lower than an official source and decays with age at a rate set by how fast that category moves.'],
              ['Moderated', 'A person checks it before it appears anywhere public.'],
              ['Published with its provenance', 'It appears labelled as a community report, visibly distinct from a gazetted tariff. It never silently becomes an official-looking number.'],
            ].map(([t, d], i) => (
              <LedgerRow key={t} label={<span><span className="unit-label mr-2">{String(i + 1).padStart(2, '0')}</span>{t}</span>} sub={d} value="" />
            ))}
          </Ledger>

          <div className="mt-10">
            <p className="unit-label mb-3">Most useful right now</p>
            <Ledger>
              <LedgerRow label="Rent" sub="Any town, any size of place. This is our single biggest gap." value={<Badge tone="alert">Critical</Badge>} />
              <LedgerRow label="Supermarket staples" sub="Mealie meal, bread, cooking oil, sugar, rice. We have none in the current currency." value={<Badge tone="alert">Critical</Badge>} />
              <LedgerRow label="Kombi and bus fares" sub="Not held at all, and a real cost for most households." value={<Badge tone="estimate">Needed</Badge>} />
              <LedgerRow label="Anything outside Harare" sub="Almost all our current prices come from one city." value={<Badge tone="estimate">Needed</Badge>} />
            </Ledger>
          </div>

          {stats.total > 0 && (
            <p className="mt-8 text-[13px]" style={{ color: 'var(--ink-mute)' }}>
              {stats.total} contribution{stats.total === 1 ? '' : 's'} received so far
              {stats.approved > 0 && ` · ${stats.approved} published`}
              {stats.pending > 0 && ` · ${stats.pending} awaiting review`}.
            </p>
          )}

          <GapNotice tone="info">
            Please only report prices you have actually seen. A guess submitted in good faith is
            still a guess, and it would sit in the same table as a receipt.
          </GapNotice>
        </div>
      </div>
    </div>
  )
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="mb-4 block">
      <span className="mb-1 block text-[13px] font-medium">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-[12px]" style={{ color: 'var(--ink-mute)' }}>{hint}</span>}
    </label>
  )
}
