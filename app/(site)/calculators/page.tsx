import type { Metadata } from 'next'
import { loadElectricityTariff } from '@/lib/calc/electricity'
import { getPrice } from '@/lib/calc/prices'
import { rateSpread } from '@/lib/db/queries'
import { fmtMoney } from '@/lib/format'
import { PageHeader, Card, Icon, Chip } from '@/components/ui'
import { buildSafe, DataPending } from '@/lib/build-safe'

/* Cached and revalidated rather than rebuilt per request. Collectors
   run at most daily, so serving a five-minute-old page costs nothing in
   accuracy and turns every navigation from a round trip to the database
   into a static serve. */
export const revalidate = 3600

export const metadata: Metadata = {
  title: 'Calculators',
  description: 'Work out an electricity bill, a fuel cost or a currency conversion on the same engine the rest of the site uses.',
}

export default async function Calculators() {
  return buildSafe(renderCalculators, () => <DataPending title="Calculators" />)
}

async function renderCalculators() {
  const tariff = await loadElectricityTariff()
  const petrol = await getPrice('petrol', { currency: 'USD', currentEraOnly: true })
  const spread = await rateSpread()

  const tools = [
    {
      href: '/calculators/electricity',
      icon: 'bolt',
      name: 'Electricity bill',
      hint: 'Stepped ZETDC tariff',
      value: tariff ? `${tariff.bands.length}` : null,
      unit: tariff ? 'bands' : 'no tariff',
    },
    {
      href: '/calculators/fuel',
      icon: 'local_gas_station',
      name: 'Fuel & trip cost',
      hint: 'ZERA ceiling price',
      value: petrol && petrol.n > 0 ? fmtMoney(petrol.median, petrol.currency) : null,
      unit: petrol && petrol.n > 0 ? 'per litre' : 'no price',
    },
    {
      href: '/data/currency',
      icon: 'currency_exchange',
      name: 'Currency conversion',
      hint: 'Every rate in force today',
      value: spread ? `${spread.spreadPct.toFixed(0)}%` : null,
      unit: spread ? 'spread' : 'no rates',
    },
    {
      href: '/plan',
      icon: 'tune',
      name: 'Your whole month',
      hint: 'Everything together',
      value: null,
      unit: 'my costs',
    },
  ]

  return (
    <div className="page" style={{ paddingBottom: 44 }}>
      <PageHeader
        eyebrow="Calculators"
        title="Work something out"
        chips={<Chip icon="calculate">Same engine as the builder</Chip>}
      />

      <section style={{ marginTop: 28 }}>
        <div className="liz-grid-metrics stagger">
          {tools.map((t) => (
            <Card key={t.href} href={t.href} variant="outlined" padding={18}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                <Icon name={t.icon} size={22} style={{ color: 'var(--text-3)' }} />
                <Icon name="arrow_forward" size={16} style={{ color: 'var(--text-3)' }} />
              </div>
              <p className="t-body" style={{ fontWeight: 650, marginTop: 12 }}>{t.name}</p>
              <p className="t-xs" style={{ color: 'var(--text-3)', marginTop: 2 }}>{t.hint}</p>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, marginTop: 12 }}>
                {t.value && <span className="t-metric-sm num">{t.value}</span>}
                <span className="t-xs" style={{ color: 'var(--text-3)' }}>{t.unit}</span>
              </div>
            </Card>
          ))}
        </div>
      </section>
    </div>
  )
}
