import type { Metadata } from 'next'
import { Suspense } from 'react'
import { Chat, ChatFromUrl } from '@/components/ask/Chat'

/**
 * Static: the page itself does no work.
 *
 * It used to answer the question on the server before sending anything —
 * for readers without JavaScript — which meant every tap on a suggested
 * question sat on a spinner for the whole ten-to-forty-five seconds a
 * model takes, then opened the page and asked the same question a second
 * time from the browser. The page now opens at once, the question goes
 * out once, and the thread narrates the wait instead of a blank screen.
 *
 * Readers without JavaScript are sent to `/ask/plain`, which does the
 * server-side answer for them alone.
 */
export const dynamic = 'force-static'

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
 */
export default function AskPage() {
  return (
    <div className="page page-narrow liz-askpage">
      {/* The chat has no visible page title — the thread is the page — but
          every page still needs one heading for anyone navigating by
          headings rather than by sight. */}
      <h1 className="sr-only">Ask about the cost of living in Zimbabwe</h1>

      {/* The question arrives in the URL and is read in the browser, which
          is what lets this page be built once rather than per request. */}
      <Suspense fallback={<Chat />}>
        <ChatFromUrl />
      </Suspense>

      <noscript>
        <form method="get" action="/ask/plain" className="liz-askbar" style={{ marginTop: 16 }}>
          <input
            type="text"
            name="q"
            maxLength={500}
            placeholder="Ask what something costs"
            aria-label="Your question"
            className="liz-askbar__input"
          />
          <button type="submit" className="liz-askbar__go" aria-label="Ask">Ask</button>
        </form>
      </noscript>
    </div>
  )
}
