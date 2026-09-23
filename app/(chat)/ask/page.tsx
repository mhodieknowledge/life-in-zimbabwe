import type { Metadata } from 'next'
import { Chat } from '@/components/ask/Chat'
import { ask } from '@/lib/ai/assistant'
import { Markdownish } from '@/components/data/Markdownish'
import { Card } from '@/components/ui'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Ask',
  description: 'Ask what things cost in Zimbabwe and get an answer from real collected prices.',
}

/**
 * The assistant as a conversation.
 *
 * It was a one-shot search box: ask, reload, read one answer below three
 * explanatory cards, retype the whole thing to ask anything further. This
 * is a thread — the composer sits under the messages, the earlier turns go
 * with each question, and "what about Bulawayo?" works.
 *
 * Without JavaScript it still answers, once, through the plain form below;
 * the chat replaces it when React attaches. Neither path can state a
 * figure no tool produced.
 */
export default async function AskPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const sp = await searchParams
  const question = (Array.isArray(sp.q) ? sp.q[0] : sp.q)?.slice(0, 500)
  const noscriptAnswer = question ? await ask(question) : null

  return (
    <div className="page page-narrow liz-askpage">
      {/* The chat has no visible page title — the thread is the page — but
          every page still needs one heading for anyone navigating by
          headings rather than by sight. */}
      <h1 className="sr-only">Ask about the cost of living in Zimbabwe</h1>

      <Chat initialQuestion={question} />

      <noscript>
        <form method="get" className="liz-askbar" style={{ marginTop: 16 }}>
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

        {noscriptAnswer && (
          <Card variant="outlined" padding={20} style={{ marginTop: 16 }}>
            <div className="liz-answer">
              <Markdownish text={noscriptAnswer.text} />
            </div>
          </Card>
        )}
      </noscript>
    </div>
  )
}
