import type { Metadata } from 'next'
import Link from '@/components/ui/Link'
import { PageHeader } from '@/components/ui'

export const metadata: Metadata = {
  title: 'Terms of use',
  description: 'The terms on which ZiMINDEX and its figures may be used.',
}

export const dynamic = 'force-static'

const UPDATED = '28 September 2026'

export default function Terms() {
  return (
    <div className="page page-narrow liz-legal" style={{ paddingBottom: 56 }}>
      <PageHeader eyebrow="Legal" title="Terms of use" />
      <p className="liz-legal__updated">Last updated {UPDATED}</p>

      <div className="liz-prose liz-legal__body">
        <p>
          These terms apply to your use of ZiMINDEX (zimindex.co.zw), including its pages, calculators,
          planner, assistant and data (together, &ldquo;the service&rdquo;). By using the service you
          agree to them. If you do not agree, please do not use the service.
        </p>

        <h2>1. What ZiMINDEX provides</h2>
        <p>
          ZiMINDEX publishes information about the cost of living in Zimbabwe: prices of goods, the
          electricity tariff, fuel prices, exchange rates, official statistics, reference rents and
          estimates built from them. The service is provided for general information only.
        </p>

        <h2>2. Not advice</h2>
        <p>
          Nothing on the service is financial, investment, legal, tax or other professional advice.
          Budgets, baskets and estimates are illustrations of typical costs, not a statement of what any
          particular person will pay. You are responsible for decisions you make using the service.
        </p>

        <h2>3. How the figures are made, and their limits</h2>
        <p>
          Our figures are compiled through ongoing research, data collection and analysis, drawing on
          published information from bodies such as ZIMSTAT, ZESA and ZERA, prices from local
          supermarkets and research into the rental market. Prices differ between shops and places and
          change over time, and some figures are estimates or reference values. We work to keep the
          information accurate and current, but we do not guarantee that any figure is complete,
          accurate or up to date. Please check prices with the seller before relying on them.
        </p>

        <h2>4. The assistant</h2>
        <p>
          Answers from Ask ZiMINDEX are generated automatically from the service&rsquo;s data and may
          be incomplete or wrong. Treat them as a starting point, not a final answer, and do not enter
          personal or sensitive information into it.
        </p>

        <h2>5. Prices you contribute</h2>
        <p>When you report a price, you confirm that:</p>
        <ul>
          <li>it is a price you genuinely saw or paid, reported honestly;</li>
          <li>it contains no personal information about you or anyone else; and</li>
          <li>you have the right to share any link or evidence you include.</li>
        </ul>
        <p>
          You give ZiMINDEX a free, permanent, worldwide licence to use, check, combine, publish and
          adapt what you submit as part of the service. We review contributions and may edit, decline
          or remove any of them at our discretion.
        </p>

        <h2>6. Acceptable use</h2>
        <p>You agree not to:</p>
        <ul>
          <li>use the service for anything unlawful, misleading or harmful;</li>
          <li>
            copy, scrape or extract the service&rsquo;s data in bulk, by automated means or otherwise,
            or build a competing database or product from it, without our written permission;
          </li>
          <li>interfere with, overload or try to gain unauthorised access to the service or its systems; or</li>
          <li>submit false, abusive or automated contributions.</li>
        </ul>

        <h2>7. Our content, and sharing it</h2>
        <p>
          The service, including its text, design, software, compilations, datasets, baskets and
          calculations, belongs to ZiMINDEX and is protected by copyright and other laws. You may quote
          or share individual figures for personal, educational, research or news purposes, provided you
          credit &ldquo;ZiMINDEX&rdquo; and, where possible, link to the page. Any other use needs our
          written permission.
        </p>

        <h2>8. Links to other sites</h2>
        <p>
          The service may link to other websites. We are not responsible for their content, accuracy or
          practices.
        </p>

        <h2>9. Availability and changes</h2>
        <p>
          We may change, suspend or withdraw any part of the service at any time, and it may sometimes
          be unavailable. We are not liable if that happens.
        </p>

        <h2>10. Limitation of liability</h2>
        <p>
          To the fullest extent the law allows, the service is provided &ldquo;as is&rdquo;, without
          warranties of any kind, and ZiMINDEX is not liable for any loss or damage arising from your use
          of it or reliance on it, including loss of money, profit or data. Nothing in these terms limits
          any liability that cannot be limited by law.
        </p>

        <h2>11. Changes to these terms</h2>
        <p>
          We may update these terms from time to time. The date at the top shows when they last changed,
          and continuing to use the service after a change means you accept the updated terms.
        </p>

        <h2>12. Governing law</h2>
        <p>
          These terms are governed by the laws of Zimbabwe, and the courts of Zimbabwe have jurisdiction
          over any dispute arising from them.
        </p>

        <h2>13. Contact</h2>
        <p>
          Questions about these terms can be sent through{' '}
          <a href="https://knowledgemhodi.co.zw" target="_blank" rel="noopener noreferrer">knowledgemhodi.co.zw</a>.
          See also our <Link href="/privacy">privacy policy</Link>.
        </p>
      </div>
    </div>
  )
}
