import type { Metadata } from 'next'
import Link from '@/components/ui/Link'
import { ask } from '@/lib/ai/assistant'
import { Markdownish } from '@/components/data/Markdownish'
import { Card } from '@/components/ui'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Ask',
  robots: { index: false, follow: true },
}

/**
 * The assistant without JavaScript.
 *
 * One question, answered on the server, as a plain page. Only readers
 * whose browser cannot run the chat arrive here — the front page's
 * question box and the chat's own fallback form both point at it — so
 * the wait for a server-side answer is paid by the people who need it
 * and nobody else.
 */
export default async function AskPlainPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const sp = await searchParams
  const question = (Array.isArray(sp.q) ? sp.q[0] : sp.q)?.trim().slice(0, 500)
  const answer = question && question.length >= 2 ? await ask(question) : null

  return (
    <div className="page page-narrow liz-askpage" style={{ paddingBlock: 24 }}>
      <h1 className="t-h2">Ask ZiMINDEX</h1>

      <form method="get" action="/ask/plain" className="liz-askbar" style={{ marginTop: 16 }}>
        <input
          type="text"
          name="q"
          defaultValue={question ?? ''}
          maxLength={500}
          placeholder="Ask what something costs"
          aria-label="Your question"
          className="liz-askbar__input"
        />
        <button type="submit" className="liz-askbar__go" aria-label="Ask">Ask</button>
      </form>

      {answer && (
        <Card variant="outlined" padding={20} style={{ marginTop: 16 }}>
          <div className="liz-answer">
            <Markdownish text={answer.text} />
          </div>
        </Card>
      )}

      <p className="t-sm" style={{ marginTop: 16, color: 'var(--text-2)' }}>
        <Link href="/">Back to the front page</Link>
      </p>
    </div>
  )
}
