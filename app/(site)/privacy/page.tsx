import type { Metadata } from 'next'
import Link from '@/components/ui/Link'
import { PageHeader } from '@/components/ui'

export const metadata: Metadata = {
  title: 'Privacy policy',
  description: 'What ZiMINDEX collects, why, and the choices you have.',
}

export const dynamic = 'force-static'

const UPDATED = '28 September 2026'

/**
 * The privacy policy. Every statement here has to match what the code
 * does, so when the code changes, this changes with it:
 *   - contributions: lib/contributions.ts (the fields, and the hashed
 *     client fingerprint used for rate limiting);
 *   - the assistant: lib/ai/assistant.ts `record` (question text, no
 *     identifier);
 *   - cookies: lib/situation.ts (liz-situation, a year, only on request)
 *     and lib/auth.ts (the admin session);
 *   - local storage: components/shell/ThemeToggle.tsx (liz-theme).
 * There is no analytics or advertising code on the site.
 */
export default function Privacy() {
  return (
    <div className="page page-narrow liz-legal" style={{ paddingBottom: 56 }}>
      <PageHeader eyebrow="Legal" title="Privacy policy" />
      <p className="liz-legal__updated">Last updated {UPDATED}</p>

      <div className="liz-prose liz-legal__body">
        <p>
          This policy explains what information ZiMINDEX (zimindex.co.zw) collects when you use it, why,
          and the choices you have. We collect as little as we can: you do not need an account to use any
          part of the site.
        </p>

        <h2>In short</h2>
        <ul>
          <li>No account, no sign-up and no personal profile.</li>
          <li>No advertising, and no analytics or tracking cookies.</li>
          <li>We never sell your information.</li>
        </ul>

        <h2>1. Who we are</h2>
        <p>
          ZiMINDEX is operated by its founder, Knowledge Mhodi, who is responsible for the information
          described here. You can get in touch through{' '}
          <a href="https://knowledgemhodi.co.zw" target="_blank" rel="noopener noreferrer">knowledgemhodi.co.zw</a>.
        </p>

        <h2>2. What we collect</h2>
        <p>
          <strong>When you browse.</strong> Like any website, our hosting provider automatically records
          technical information such as your IP address, browser type, the pages you request and the time
          of the request. It is used to deliver the site, keep it secure and fix faults.
        </p>
        <p>
          <strong>When you report a price.</strong> We store what you enter: the item, price, pack size,
          town or city, and anything optional you add, such as the shop, a note or a link. We also store a
          one-way scrambled code made from your IP address and browser details. It cannot be turned back
          into your address; we use it only to stop spam and to recognise duplicate reports.
        </p>
        <p>
          <strong>When you use Ask ZiMINDEX.</strong> We keep the text of the questions people ask, with
          no name, account or address attached, to understand what readers need and to improve answers.
          To produce an answer, your question is processed by third-party AI service providers, and may be
          used to run a web search. Please do not include personal information in your questions.
        </p>
        <p>
          <strong>When you plan a month.</strong> The household details you enter, such as the number of
          adults and children, are kept in the page address, not on our servers. If you choose to have the
          site remember them, they are saved in a cookie on your own device (see below).
        </p>

        <h2>3. Cookies and local storage</h2>
        <p>We use only what the site needs to work:</p>
        <ul>
          <li>
            <strong>liz-situation</strong>: remembers your household size and the budget choices you made,
            only if you ask it to. It stays on your device for up to a year, and you can clear it at any
            time from the planner or your browser.
          </li>
          <li>
            <strong>liz-theme</strong> (local storage): remembers whether you chose light or dark mode.
          </li>
          <li>
            <strong>Staff sign-in</strong>: a session cookie used only by ZiMINDEX staff when signed in to
            the admin area.
          </li>
        </ul>
        <p>We do not use advertising, analytics or third-party tracking cookies.</p>

        <h2>4. How we use information</h2>
        <ul>
          <li>to run the site and its tools;</li>
          <li>to check, publish and improve the price data;</li>
          <li>to prevent spam, abuse and attacks; and</li>
          <li>to meet our legal obligations.</li>
        </ul>

        <h2>5. Who we share it with</h2>
        <p>
          We use trusted service providers to host the site, store data and power the assistant. They
          process information only on our behalf and only as needed to provide their service. We may also
          disclose information if the law requires it. We do not sell or rent information to anyone.
        </p>

        <h2>6. Where it is stored</h2>
        <p>
          Our service providers may store and process information on servers outside Zimbabwe. Where they
          do, we rely on providers that protect it with appropriate security measures.
        </p>

        <h2>7. How long we keep it</h2>
        <p>
          Price reports are kept as part of the price record for as long as they are useful to it. Questions
          asked of the assistant and technical logs are kept only for as long as they are needed for the
          purposes above.
        </p>

        <h2>8. Your rights</h2>
        <p>
          Under Zimbabwe&rsquo;s Cyber and Data Protection Act [Chapter 12:07], you may ask to see the
          personal information we hold about you, to have it corrected or deleted, and to object to how it
          is used. Because we collect so little, and none of it under a name, we may need details from you
          (for example, the report you submitted and when) to find it. You also have the right to complain
          to the Data Protection Authority (POTRAZ).
        </p>

        <h2>9. Security</h2>
        <p>
          The site is served only over encrypted connections, and access to stored data is restricted. No
          system is perfectly secure, but we take reasonable steps to protect what we hold.
        </p>

        <h2>10. Children</h2>
        <p>
          ZiMINDEX is intended for a general audience and does not knowingly collect personal information
          from children.
        </p>

        <h2>11. Changes to this policy</h2>
        <p>
          We may update this policy from time to time. The date at the top shows when it last changed.
          See also our <Link href="/terms">terms of use</Link>.
        </p>
      </div>
    </div>
  )
}
