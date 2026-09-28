'use client'

import { Suspense, useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { Icon } from '@/components/ui'
import { Markdownish } from '@/components/data/Markdownish'

/**
 * A real conversation, not a search box with a result under it.
 *
 * The page used to take one question, reload, and print one answer below
 * a wall of explanatory cards — so a follow-up meant retyping the whole
 * question, and "and in Bulawayo?" meant nothing. This keeps the thread,
 * sends the earlier turns with each question, and puts the composer where
 * a composer belongs: at the bottom of the messages, not at the bottom of
 * the page after the marketing.
 *
 * Only the words of earlier turns are sent. The assistant re-runs its own
 * lookups for every question, so a follow-up is grounded in fresh tool
 * results rather than in a number it remembers saying.
 */

type Msg = {
  role: 'user' | 'assistant'
  content: string
  pending?: boolean
  error?: boolean
  /** What the assistant is doing right now, while it is doing it. */
  step?: string
  /** The question this failed on, so it can be sent again. */
  retry?: string
  meta?: { provider: string; grounded: boolean; tools: number }
}

/* Questions we can actually answer from what we hold. Two of these
   used to name a city and a suburb, which now produce an honest refusal
   — a poor advertisement for the first thing a reader taps. */
const SUGGESTIONS = [
  'How much is 300 units of electricity?',
  'What does a family of four spend on food?',
  'What is the cash rate today?',
  'What is a loaf of bread costing now?',
]

/**
 * The chat, opened on the question in the address bar.
 *
 * Read here rather than on the server so the page around it can be
 * static — see app/(chat)/ask/page.tsx.
 */
/**
 * The question in the URL, read in the browser and handed up.
 *
 * Only this reads the query string, so only this waits on it: the page
 * is built once, and the chat and its composer are there from the first
 * paint. The whole chat used to sit in the Suspense boundary, with a
 * second, question-less chat as the fallback, and for a moment while one
 * replaced the other the page held two composers.
 */
function UrlQuestion({ onQuestion }: { onQuestion: (q: string) => void }) {
  const q = useSearchParams().get('q')?.trim().slice(0, 500) || undefined
  const handler = useRef(onQuestion)
  handler.current = onQuestion
  useEffect(() => {
    if (q) handler.current(q)
  }, [q])
  return null
}

export function Chat({ initialQuestion, fromUrl = false }: { initialQuestion?: string; fromUrl?: boolean }) {
  const [messages, setMessages] = useState<Msg[]>([])
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const endRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const sentInitial = useRef<string | null>(null)
  const busyRef = useRef(false)

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: messages.length > 2 ? 'smooth' : 'auto', block: 'end' })
  }, [messages])

  /* Grow the composer to fit what has been typed, up to the cap in CSS.
     Reset to the one-line height first, or it can only ever get taller. */
  useEffect(() => {
    const el = inputRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 132)}px`
  }, [input])

  /**
   * One request, with a ceiling and a second chance.
   *
   * A grounded answer takes ten to twenty seconds and a search-backed one
   * longer, so the wait is real and worth allowing for — but an open-ended
   * fetch on a phone that has wandered out of signal never resolves at
   * all, and the composer stays locked. A single quiet retry covers the
   * dropped connection that is the common case on mobile.
   */
  async function ask(question: string, history: { role: string; content: string }[], attempt = 0): Promise<Response> {
    try {
      return await fetch('/api/ask?stream=1', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ question, history }),
        signal: AbortSignal.timeout(75_000),
      })
    } catch (e) {
      const timedOut = e instanceof DOMException && e.name === 'AbortError'
      if (attempt === 0 && !timedOut) return ask(question, history, 1)
      throw e
    }
  }

  async function send(question: string) {
    const q = question.trim()
    if (!q || busyRef.current) return
    busyRef.current = true

    /* The history sent is what was on screen before this question, so the
       user's new message is not echoed to the model twice.

       Capped at twelve because that is what the route accepts. Sending
       the whole thread meant every request after the twelfth message was
       rejected out of hand, and the rejection reached the reader as
       "could not reach the assistant" — a thread that worked all morning
       and then broke for good, with nothing to suggest why. */
    const history = messages
      .filter((m) => !m.pending && !m.error)
      .slice(-12)
      .map((m) => ({ role: m.role, content: m.content }))

    setInput('')
    setBusy(true)
    setMessages((m) => [...m, { role: 'user', content: q }, { role: 'assistant', content: '', pending: true }])

    try {
      const res = await ask(q, history)

      if (!res.ok || !res.body) {
        /* An error page is not JSON. A dropped request on a weak
           connection comes back as a gateway page or as nothing at all,
           and calling .json() on that throws — which is how a slow
           answer became "check your connection" when the connection was
           fine. */
        const data = await res.json().catch(() => null as { error?: string } | null)
        setMessages((m) => {
          const next = [...m]
          next[next.length - 1] = {
            role: 'assistant',
            content: data?.error ?? 'The assistant answered with something I could not read. Try again.',
            error: true,
            retry: q,
          }
          return next
        })
        return
      }

      /* Newline-delimited JSON, read as it arrives. A chunk can split
         across reads, so the tail is carried into the next one. */
      const reader = res.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ''
      let text = ''
      let meta: Msg['meta'] | undefined
      let failed: string | null = null

      const put = (patch: Partial<Msg>) =>
        setMessages((m) => {
          const next = [...m]
          next[next.length - 1] = { ...next[next.length - 1], role: 'assistant', ...patch }
          return next
        })

      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        buffer += decoder.decode(value, { stream: true })

        const lines = buffer.split('\n')
        buffer = lines.pop() ?? ''

        for (const line of lines) {
          if (!line.trim()) continue
          let e: { type?: string; label?: string; text?: string; error?: string; provider?: string; grounded?: boolean; tools?: unknown[] }
          try {
            e = JSON.parse(line)
          } catch {
            continue
          }

          if (e.type === 'step') put({ pending: true, step: e.label, content: text })
          else if (e.type === 'chunk') {
            text += e.text ?? ''
            put({ pending: false, step: undefined, content: text })
          } else if (e.type === 'done') {
            meta = {
              provider: e.provider ?? 'unknown',
              grounded: e.grounded ?? false,
              tools: Array.isArray(e.tools) ? e.tools.length : 0,
            }
          } else if (e.type === 'error') failed = e.error ?? 'Something went wrong.'
        }
      }

      if (failed || !text.trim()) {
        put({
          pending: false,
          step: undefined,
          content: failed ?? 'The assistant answered with something I could not read. Try again.',
          error: true,
          retry: q,
        })
      } else {
        put({ pending: false, step: undefined, content: text.trim(), meta })
      }
    } catch (e) {
      /* Say which failure it was. "Check your connection" is unhelpful
         when the connection is fine and the answer simply took longer
         than the minute we allow — a question that needs a web search
         genuinely can. */
      const timedOut = e instanceof DOMException && e.name === 'AbortError'
      setMessages((m) => {
        const next = [...m]
        next[next.length - 1] = {
          role: 'assistant',
          content: timedOut
            ? 'That one took too long to come back. Questions that need a web search can; try again, or ask something narrower.'
            : 'I could not reach the assistant just now. Tap Retry, or check your connection.',
          error: true,
          retry: q,
        }
        return next
      })
    } finally {
      busyRef.current = false
      setBusy(false)
      inputRef.current?.focus()
    }
  }

  /* A question arriving in the URL opens the thread with it, once. */
  const askOnce = (q: string) => {
    if (sentInitial.current === q) return
    sentInitial.current = q
    void send(q)
  }

  useEffect(() => {
    if (initialQuestion) askOnce(initialQuestion)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialQuestion])

  return (
    <div className="liz-chat">
      {fromUrl && (
        <Suspense fallback={null}>
          <UrlQuestion onQuestion={askOnce} />
        </Suspense>
      )}
      <div className="liz-chat__scroll">
        {messages.length === 0 && (
          <div className="liz-chat__empty">
            <span className="liz-chat__emptyicon" aria-hidden="true">
              <Icon name="auto_awesome" size={26} />
            </span>
            <p className="liz-chat__emptytitle">Ask ZiMINDEX</p>
            <p className="t-sm liz-chat__emptytext">
              Groceries, electricity, fuel and the exchange rate.
            </p>
            <div className="liz-chat__suggestions">
              {SUGGESTIONS.map((s) => (
                <button key={s} type="button" className="liz-chat__suggestion" onClick={() => void send(s)}>
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((m, i) => (
          <div key={i} className={`liz-msg liz-msg--${m.role}`}>
            <div className={`liz-msg__bubble${m.error ? ' liz-msg__bubble--error' : ''}`}>
              {m.pending ? (
                /* Say what it is doing, not merely that it is doing
                   something. Three dots for twenty seconds is the same
                   as a blank screen; "Searching the web" is a reason to
                   keep waiting. */
                <span className="liz-working">
                  <span className="liz-typing" aria-hidden>
                    <span /><span /><span />
                  </span>
                  <span className="liz-working__step">{m.step ?? 'Thinking'}</span>
                </span>
              ) : m.role === 'assistant' ? (
                <Markdownish text={m.content} />
              ) : (
                m.content
              )}
            </div>
            {/* A failure should not cost the question. Retrying from the
                bubble keeps the thread intact; the alternative is asking
                somebody to type it again, which is how a wobbly minute of
                signal loses a conversation. */}
            {m.error && m.retry && (
              <button
                type="button"
                className="liz-msg__retry"
                disabled={busy}
                onClick={() => {
                  const again = m.retry!
                  setMessages((prev) => prev.filter((_, j) => j !== i))
                  void send(again)
                }}
              >
                <Icon name="refresh" size={14} />
                Retry
              </button>
            )}
            {m.meta && !m.meta.grounded && (
              <p className="liz-msg__note">
                <Icon name="warning" size={13} /> Some of this could not be traced to our data.
              </p>
            )}
          </div>
        ))}
        <div ref={endRef} />
      </div>

      <form className="liz-chat__composer" onSubmit={(e) => { e.preventDefault(); void send(input) }}>
        <textarea
          ref={inputRef}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            // Enter sends; Shift+Enter starts a new line.
            if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void send(input) }
          }}
          rows={1}
          maxLength={500}
          placeholder="Ask what something costs…"
          aria-label="Your question"
          className="liz-chat__input"
        />
        <button type="submit" className="liz-chat__send" disabled={busy || !input.trim()} aria-label="Send">
          <Icon name={busy ? 'more_horiz' : 'arrow_upward'} size={20} />
        </button>
      </form>
    </div>
  )
}
