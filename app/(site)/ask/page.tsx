import type { Metadata } from 'next'
import { ask } from '@/lib/ai/assistant'
import { availableProviders } from '@/lib/ai/providers'
import { dataCoverage } from '@/lib/db/queries'
import { PageHeader, SectionHeader, Card, Chip, Button, Icon, Disclosure, EmptyState } from '@/components/ui'
import { Markdownish } from '@/components/data/Markdownish'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Ask',
  description: 'A grounded assistant that answers only from Life in Zim data, using the same deterministic calculators as the rest of the site.',
}

/**
 * The assistant, as a data tool rather than a chat window.
 *
 * There is no thread and no typing indicator: you ask one question and get
 * one result, with the lookups it made, the assumptions it applied and the
 * sources it used available as structure beside the answer. That is the
 * difference between an assistant over a dataset and a chatbot.
 */
const SUGGESTIONS = [
  { q: 'What is the exchange rate?', icon: 'currency_exchange' },
  { q: 'How much will 350 units of electricity cost?', icon: 'bolt' },
  { q: 'What does it cost to live alone?', icon: 'home_work' },
  { q: 'How much fuel for 1000 km?', icon: 'local_gas_station' },
  { q: 'What is the poverty line?', icon: 'balance' },
  { q: 'What data do you have?', icon: 'database' },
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
  const coverage = await dataCoverage()

  const found = answer?.toolCalls.filter((c) => c.result.ok).length ?? 0

  return (
    <div className="page page-narrow" style={{ paddingBottom: 48 }}>
      <PageHeader
        eyebrow="Ask"
        title="Ask about the cost of living"
        chips={
          <>
            <Chip icon="calculate">Answers from our data only</Chip>
            <Chip icon="database">{coverage.currentObservations.toLocaleString()} current prices</Chip>
          </>
        }
      />

      {/* The question box ------------------------------------------- */}
      <form method="get" style={{ marginTop: 20 }}>
        <div className="liz-askbar">
          <Icon name="auto_awesome" size={20} className="liz-askbar__icon" />
          <input
            type="text"
            name="q"
            defaultValue={question ?? ''}
            maxLength={500}
            placeholder="How much does 300 units of electricity cost?"
            autoComplete="off"
            aria-label="Your question"
            className="liz-askbar__input"
          />
          <button type="submit" className="liz-askbar__go" aria-label="Ask">
            <Icon name="arrow_forward" size={20} />
          </button>
        </div>
      </form>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 14 }}>
        {SUGGESTIONS.map((s) => (
          <Button key={s.q} href={`/ask?q=${encodeURIComponent(s.q)}`} variant="outlined" size="sm" icon={s.icon}>
            {s.q}
          </Button>
        ))}
      </div>

      {/* The result -------------------------------------------------- */}
      {answer && (
        <section style={{ marginTop: 32 }}>
          <Card variant="outlined" padding={22}>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 16 }}>
              <Chip tone={answer.grounded ? 'positive' : 'critical'} icon={answer.grounded ? 'check_circle' : 'warning'}>
                {answer.grounded ? 'Every figure traced' : 'Grounding failed'}
              </Chip>
              {found > 0 && <Chip icon="database">{found} lookup{found === 1 ? '' : 's'}</Chip>}
              <Chip icon="science">
                {answer.provider === 'deterministic' ? 'Deterministic engine' : answer.provider}
              </Chip>
            </div>

            <div className="liz-answer">
              <Markdownish text={answer.text} />
            </div>

            {answer.sources.length > 0 && (
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginTop: 20, paddingTop: 14, borderTop: '1px solid var(--border)' }}>
                <Icon name="database" size={14} style={{ color: 'var(--text-3)' }} />
                {answer.sources.map((s) => (
                  <span key={s.name} className="t-xs" style={{ color: 'var(--text-2)' }}>
                    {s.url ? (
                      <a href={s.url} target="_blank" rel="noopener nofollow" className="liz-sourcelink">{s.name}</a>
                    ) : (
                      s.name
                    )}
                  </span>
                ))}
              </div>
            )}
          </Card>

          {answer.toolCalls.length > 0 && (
            <div style={{ marginTop: 14 }}>
              <Disclosure
                label={`What it looked up (${answer.toolCalls.length})`}
                icon="search"
                tone="quiet"
              >
                <div className="liz-list">
                  {answer.toolCalls.map((c, i) => (
                    <div key={i} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '10px 0' }}>
                      <div style={{ minWidth: 0 }}>
                        <code className="t-sm num" style={{ fontWeight: 600 }}>{c.name}</code>
                        {Object.keys(c.args).length > 0 && (
                          <p className="t-xs num clamp-1" style={{ color: 'var(--text-3)' }}>
                            {Object.entries(c.args).map(([k, v]) => `${k}: ${v}`).join(' · ')}
                          </p>
                        )}
                      </div>
                      <Chip tone={c.result.ok ? 'positive' : 'neutral'} size="sm">
                        {c.result.ok ? 'found' : 'no data'}
                      </Chip>
                    </div>
                  ))}
                </div>
              </Disclosure>
            </div>
          )}

          {answer.assumptions.length > 0 && (
            <div style={{ marginTop: 4 }}>
              <Disclosure label="Assumptions applied" icon="info" tone="quiet">
                <ul style={{ margin: 0, paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {answer.assumptions.map((a, i) => (
                    <li key={i} className="t-sm" style={{ color: 'var(--text-2)' }}>{a}</li>
                  ))}
                </ul>
              </Disclosure>
            </div>
          )}
        </section>
      )}

      {!answer && (
        <div style={{ marginTop: 32 }}>
          <EmptyState icon="auto_awesome" title="Ask anything we hold data for" />
        </div>
      )}

      {/* How it works — three facts, not three paragraphs ------------ */}
      <section style={{ marginTop: 48 }}>
        <SectionHeader title="How this works" />
        <div className="liz-grid-metrics">
          <Card variant="outlined" padding={18}>
            <Icon name="calculate" size={22} style={{ color: 'var(--text-3)' }} />
            <p className="t-body" style={{ fontWeight: 650, marginTop: 10 }}>It cannot invent a number</p>
            <p className="t-xs" style={{ color: 'var(--text-3)', marginTop: 4 }}>
              Every numeral is checked against a tool result, or the answer is regenerated.
            </p>
          </Card>
          <Card variant="outlined" padding={18}>
            <Icon name="science" size={22} style={{ color: 'var(--text-3)' }} />
            <p className="t-body" style={{ fontWeight: 650, marginTop: 10 }}>
              {providers.length === 0 ? 'No model configured' : providers.map((p) => p.id).join(', ')}
            </p>
            <p className="t-xs" style={{ color: 'var(--text-3)', marginTop: 4 }}>
              The deterministic engine answers either way; a model only changes the phrasing.
            </p>
          </Card>
          <Card variant="outlined" padding={18}>
            <Icon name="info" size={22} style={{ color: 'var(--text-3)' }} />
            <p className="t-body" style={{ fontWeight: 650, marginTop: 10 }}>It says when it does not know</p>
            <p className="t-xs" style={{ color: 'var(--text-3)', marginTop: 4 }}>
              No rent, few supermarket staples, little outside Harare — asked about those, it says so.
            </p>
          </Card>
        </div>
        <div style={{ marginTop: 16 }}>
          <Button href="/methodology" variant="text" trailingIcon="arrow_forward">How the numbers are made</Button>
        </div>
      </section>
    </div>
  )
}
