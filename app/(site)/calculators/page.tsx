import Link from 'next/link'
import type { Metadata } from 'next'
import { SectionHead, Ledger, LedgerRow } from '@/components/data/ui'
import { loadElectricityTariff } from '@/lib/calc/electricity'
import { getPrice } from '@/lib/calc/prices'
import { fmtMoney } from '@/lib/format'

export const metadata: Metadata = {
  title: 'Calculators',
  description: 'Work out an electricity bill, a fuel cost or a currency conversion using the same engine the rest of the site uses.',
}

export const dynamic = 'force-dynamic'

export default function Calculators() {
  const tariff = loadElectricityTariff()
  const petrol = getPrice('petrol', { currency: 'USD', currentEraOnly: true })

  return (
    <div className="wrap py-10 md:py-14">
      <header className="max-w-[60ch]">
        <p className="unit-label mb-3">Calculators</p>
        <h1 className="text-[clamp(1.9rem,5vw,3rem)]">Work something out</h1>
        <p className="mt-4 text-[17px] leading-relaxed" style={{ color: 'var(--ink-soft)' }}>
          These run on the same deterministic engine as the household builder and the assistant.
          There is no second implementation that could disagree with the rest of the site.
        </p>
      </header>

      <section className="mt-10">
        <Ledger>
          <LedgerRow
            label={<Link href="/calculators/electricity" className="no-underline hover:underline">Electricity bill</Link>}
            sub="Stepped ZETDC tariff with the rural electrification levy, band by band."
            value={tariff ? <span className="unit-label">{tariff.bands.length} bands held</span> : <span className="unit-label">no tariff</span>}
          />
          <LedgerRow
            label={<Link href="/calculators/fuel" className="no-underline hover:underline">Fuel and trip cost</Link>}
            sub="What a distance costs at current pump prices, for your vehicle's consumption."
            value={petrol && petrol.n > 0 ? <span>{fmtMoney(petrol.median, petrol.currency)}<span className="unit-label ml-1">/L</span></span> : <span className="unit-label">no price</span>}
          />
          <LedgerRow
            label={<Link href="/data/currency" className="no-underline hover:underline">Currency conversion</Link>}
            sub="The same amount at every rate basis in force today, and what the gap does to it."
            value={<span className="unit-label">see rates</span>}
          />
          <LedgerRow
            label={<Link href="/build" className="no-underline hover:underline">Full household cost</Link>}
            sub="Everything together, with an affordability verdict against official poverty lines."
            value={<span className="unit-label">builder</span>}
          />
        </Ledger>
      </section>
    </div>
  )
}
