import type { Metadata } from 'next'
import { computeElectricity, loadElectricityTariff } from '@/lib/calc/electricity'
import { tryConvert } from '@/lib/currency'
import { fmtMoney, fmtDate } from '@/lib/format'
import { PageHeader, SectionHeader, Card, Chip, Button, EmptyState, Disclosure } from '@/components/ui'
import { KeyValue, StatusChip } from '@/components/data'
import { StepChart } from '@/components/charts'
import { Field, TextInput } from '@/components/form'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Electricity bill calculator',
  description: 'A ZESA prepaid bill from the stepped ZETDC tariff, band by band, including the rural electrification levy.',
}

export default async function ElectricityCalc({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const sp = await searchParams
  const raw = Array.isArray(sp.kwh) ? sp.kwh[0] : sp.kwh
  const kwh = Math.max(0, Math.min(5000, Number(raw ?? 200) || 0))

  const tariff = await loadElectricityTariff()
  const result = await computeElectricity(kwh)
  const inZig = await tryConvert(result.value, 'USD', 'ZWG', 'official', new Date().toISOString().slice(0, 10))

  if (!tariff) {
    return (
      <div className="page page-narrow" style={{ paddingBottom: 44 }}>
        <PageHeader breadcrumb={[{ label: 'Calculators', href: '/calculators' }]} title="Electricity bill" />
        <EmptyState icon="bolt" title="No tariff is currently held" action="See what we do hold" actionHref="/data/sources" />
      </div>
    )
  }

  return (
    <div className="page" style={{ paddingBottom: 44 }}>
      <PageHeader
        breadcrumb={[{ label: 'Calculators', href: '/calculators' }, { label: 'Electricity', href: '/calculators/electricity' }]}
        title="Electricity bill"
        chips={
          <>
            <StatusChip status="official" size="md" />
            <Chip icon="receipt_long">{tariff.bands.length} bands</Chip>
            <Chip icon="calendar_month">From {fmtDate(tariff.validFrom)}</Chip>
          </>
        }
      />

      {/* Input first: this page exists to answer one question. */}
      <Card variant="outlined" padding={20} style={{ marginTop: 24 }}>
        <form method="get" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-end', gap: 16 }}>
          <div style={{ flex: '1 1 220px', minWidth: 0 }}>
            <Field label="Units bought this month" hint="A single adult typically uses 100–200; a family home 300–500.">
              <TextInput type="number" name="kwh" min={0} max={5000} defaultValue={kwh} suffix="kWh" inputMode="numeric" />
            </Field>
          </div>
          <div style={{ paddingBottom: 22 }}>
            <Button type="submit" variant="filled" trailingIcon="arrow_forward">Calculate</Button>
          </div>
        </form>
      </Card>

      {/* Result ------------------------------------------------------- */}
      <div className="liz-split-even" style={{ marginTop: 24 }}>
        <Card variant="filled" padding={22}>
          <p className="t-label">Total</p>
          <p className="t-metric-xl num" style={{ marginTop: 6 }}>
            {fmtMoney(result.value, result.currency, { decimals: 2 })}
          </p>
          {inZig && (
            <p className="t-sm num" style={{ color: 'var(--text-2)', marginTop: 6 }}>
              ≈ {fmtMoney(inZig.value, 'ZWG', { decimals: 2 })} at the official rate
            </p>
          )}
          <div style={{ marginTop: 18, paddingTop: 14, borderTop: '1px solid var(--border)' }}>
            {kwh > 0 && (
              <KeyValue
                label="Effective per unit"
                value={fmtMoney(result.value / kwh, result.currency, { decimals: 4 })}
                sub={`first band is ${fmtMoney(tariff.bands[0].unitPrice, 'USD', { decimals: 4 })}`}
              />
            )}
            <KeyValue label="Units" value={`${kwh} kWh`} />
          </div>
        </Card>

        <Card variant="outlined" padding={20}>
          <p className="t-label" style={{ marginBottom: 14 }}>The tariff steps</p>
          <StepChart
            bands={tariff.bands.map((b) => ({
              from: b.fromUnits,
              to: b.toUnits,
              price: b.unitPrice,
              label: b.toUnits ? `${b.fromUnits}–${b.toUnits}` : `${b.fromUnits}+`,
            }))}
            height={200}
            format={(v) => `$${v.toFixed(3)}`}
            title="ZETDC domestic tariff, price per kWh by band"
          />
        </Card>
      </div>

      {/* Band by band ------------------------------------------------- */}
      <section style={{ marginTop: 40 }}>
        <SectionHeader title="Band by band" subtitle="Each band charged at its own rate, not the whole bill at the top rate." />
        <Card variant="outlined" padding={18}>
          {result.steps.map((s, i) => (
            <KeyValue
              key={i}
              label={s.label}
              sub={s.detail}
              value={s.value != null ? fmtMoney(s.value, 'USD', { decimals: 2 }) : ''}
              emphasis={s.label === 'Total'}
            />
          ))}
        </Card>

        {result.assumptions.length > 0 && (
          <div style={{ marginTop: 12 }}>
            <Disclosure label="Assumptions" icon="info" tone="quiet">
              <ul style={{ margin: 0, paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 6 }}>
                {result.assumptions.map((a, i) => (
                  <li key={i} className="t-sm" style={{ color: 'var(--text-2)' }}>{a}</li>
                ))}
              </ul>
            </Disclosure>
          </div>
        )}
      </section>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 32 }}>
        <Button href="/cost-of-living/electricity" variant="tonal" icon="bolt">Full tariff</Button>
        <Button href="/build" variant="text" trailingIcon="arrow_forward">Add it to a household</Button>
      </div>
    </div>
  )
}
