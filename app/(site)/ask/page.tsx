import type { Metadata } from 'next'
import Link from 'next/link'
import { ask } from '@/lib/ai/assistant'
import { availableProviders } from '@/lib/ai/providers'
import { dataCoverage } from '@/lib/db/queries'
import { SectionHead, GapNotice, Badge, Ledger, LedgerRow } from '@/components/data/ui'
import { Markdownish } from '@/components/data/Markdownish'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Ask',
  description:
    'A grounded assistant that answers only from Life in Zim data, using the same deterministic calculators the rest of the site uses.',
}

const SUGGESTIONS = [
  'What is the exchange rate?',
  'How much will 350 units of electricity cost?',
  'What does it cost to live alone?',
  'How much fuel for 1000 km?',
  'What is the poverty line?',
  'What data do you have?',
]

export default async function AskPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const sp = await searchParams
  const question = (Array.isArray(sp.q) ? sp.q[0] : sp.q)?.slice(0, 500)
  const answer = question ? await ask(question) : null
  const providers = availableProviders()
  const coverage = dataCoverage()

  return (
    <div className="wrap py-10 md:py-14">
      <header className="max-w-[62ch]">
        <p className="unit-label mb-3">Ask</p>
        <h1 className="text-[clamp(1.9rem,5vw,3rem)]">Ask about the cost of living</h1>
        <p className="mt-4 text-[17px] leading-relaxed" style={{ color: 'var(--ink-soft)' }}>
          This assistant can only answer from our data. It cannot do arithmetic itself — it calls
          the same calculators the rest of the site uses, and every number it gives you is checked
          against what those calculators returned.
        </p>
      </header>

      <form method="get" className="mt-8 max-w-[46rem]">
        <label className="block">
          <span className="sr-only">Your question</span>
          <input
            type="text" name="q" defaultValue={question ?? ''} maxLength={500}
            placeholder="e.g. How much does 300 units of electricity cost?"
            autoComplete="off"
            style={{ fontSize: 16 }}
          />
        </label>
        <button type="submit" className="mt-3 px-5 py-3 text-[15px] font-semibold"
                style={{ background: 'var(--ink)', color: 'var(--ground)', border: 'none', cursor: 'pointer' }}>
          Ask
        </button>
      </form>

      <div className="mt-5 flex flex-wrap gap-2">
        {SUGGESTIONS.map((s) => (
          <Link key={s} href={`/ask?q=${encodeURIComponent(s)}`} className="no-underline">
            <span className="inline-block px-3 py-1.5 text-[13px]"
                  style={{ border: '1px solid var(--rule-strong)', color: 'var(--ink-soft)' }}>
              {s}
            </span>
          </Link>
        ))}
      </div>

      {answer && (
        <section className="mt-10 max-w-[52rem]">
          <div className="rule-t rule-b py-6">
            <Markdownish text={answer.text} />
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-2 text-[12px]" style={{ color: 'var(--ink-mute)' }}>
            <Badge tone={answer.grounded ? 'good' : 'alert'}>
              {answer.grounded ? 'Every figure traced to a tool result' : 'Grounding check failed'}
            </Badge>
            <span>·</span>
            <span>answered by {answer.provider === 'deterministic' ? 'the deterministic engine' : answer.provider}</span>
          </div>

          {answer.toolCalls.length > 0 && (
            <details className="mt-5">
              <summary className="cursor-pointer text-[13px]" style={{ color: 'var(--ink-soft)' }}>
                What it looked up ({answer.toolCalls.length} call{answer.toolCalls.length === 1 ? '' : 's'})
              </summary>
              <Ledger>
                {answer.toolCalls.map((c, i) => (
                  <LedgerRow
                    key={i}
                    label={<code className="text-[13px]">{c.name}</code>}
                    sub={Object.keys(c.args).length ? JSON.stringify(c.args) : undefined}
                    value={<Badge tone={c.result.ok ? 'good' : 'estimate'}>{c.result.ok ? 'ok' : 'no data'}</Badge>}
                  />
                ))}
              </Ledger>
            </details>
          )}

          {answer.assumptions.length > 0 && (
            <div className="mt-5">
              <p className="unit-label mb-2">Assumptions applied</p>
              <ul className="m-0 list-disc space-y-1 pl-5 text-[13px]" style={{ color: 'var(--ink-mute)' }}>
                {answer.assumptions.map((a, i) => <li key={i}>{a}</li>)}
              </ul>
            </div>
          )}

          {answer.sources.length > 0 && (
            <div className="mt-5">
              <p className="unit-label mb-2">Sources</p>
              <p className="text-[13px]" style={{ color: 'var(--ink-soft)' }}>
                {answer.sources.map((s, i) => (
                  <span key={s.name}>
                    {i > 0 && ' · '}
                    {s.url ? <a href={s.url} target="_blank" rel="noopener nofollow">{s.name}</a> : s.name}
                  </span>
                ))}
              </p>
            </div>
          )}
        </section>
      )}

      <section className="mt-14 max-w-[62ch]">
        <SectionHead title="How this works" />
        <ul className="m-0 list-none space-y-4 p-0 text-[15px] leading-relaxed" style={{ color: 'var(--ink-soft)' }}>
          <li className="rule-t pt-4">
            <strong className="block" style={{ color: 'var(--ink)' }}>It cannot invent a number</strong>
            Every numeral in an answer is checked against what the calculators actually returned.
            If one does not match, the answer is regenerated; if it fails again, the deterministic
            engine answers instead.
          </li>
          <li className="rule-t pt-4">
            <strong className="block" style={{ color: 'var(--ink)' }}>It works without an API key</strong>
            {providers.length === 0
              ? ' No language model is configured right now, so the deterministic engine is answering. It handles the core questions with perfect grounding — a language model adds flexible phrasing, not better numbers.'
              : ` Currently using ${providers.map((p) => p.id).join(', ')}, with the deterministic engine as the fallback.`}
          </li>
          <li className="rule-t pt-4">
            <strong className="block" style={{ color: 'var(--ink)' }}>It will tell you when it does not know</strong>
            We hold {coverage.currentObservations.toLocaleString()} current-era observations and
            have real gaps — no rent, no supermarket staples, little outside Harare. Asked about
            those, it says so rather than guessing.
          </li>
        </ul>
        <p className="mt-5 text-[13px]"><Link href="/methodology">How the numbers are made →</Link></p>
      </section>
    </div>
  )
}
