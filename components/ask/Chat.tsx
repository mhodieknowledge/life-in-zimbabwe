'use client'

import { useEffect, useRef, useState } from 'react'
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
  meta?: { provider: string; grounded: boolean; tools: number }
}

const SUGGESTIONS = [
  'What does it cost to live alone in Harare?',
  'How much is 300 units of electricity?',
  'What is rent like in Kumalo?',
  'What does a family of four spend on food?',
]

export function Chat({ initialQuestion }: { initialQuestion?: string }) {
  const [messages, setMessages] = useState<Msg[]>([])
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const endRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const sentInitial = useRef(false)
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

  async function send(question: string) {
    const q = question.trim()
    if (!q || busyRef.current) return
    busyRef.current = true

    /* The history sent is what was on screen before this question, so the
       user's new message is not echoed to the model twice. */
    const history = messages
      .filter((m) => !m.pending && !m.error)
      .map((m) => ({ role: m.role, content: m.content }))

    setInput('')
    setBusy(true)
    setMessages((m) => [...m, { role: 'user', content: q }, { role: 'assistant', content: '', pending: true }])

    try {
      const res = await fetch('/api/ask', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ question: q, history }),
      })
      const data = await res.json()

      setMessages((m) => {
        const next = [...m]
        const i = next.length - 1
        next[i] = res.ok
          ? {
              role: 'assistant',
              content: data.text,
              meta: {
                provider: data.provider,
                grounded: data.grounded,
                tools: Array.isArray(data.tools) ? data.tools.length : 0,
              },
            }
          : {
              role: 'assistant',
              content: data?.error ?? 'Something went wrong. Try again in a moment.',
              error: true,
            }
        return next
      })
    } catch {
      setMessages((m) => {
        const next = [...m]
        next[next.length - 1] = {
          role: 'assistant',
          content: 'Could not reach the assistant. Check your connection and try again.',
          error: true,
        }
        return next
      })
    } finally {
      busyRef.current = false
      setBusy(false)
      inputRef.current?.focus()
    }
  }

  // A question arriving in the URL opens the thread with it.
  useEffect(() => {
    if (initialQuestion && !sentInitial.current) {
      sentInitial.current = true
      void send(initialQuestion)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialQuestion])

  return (
    <div className="liz-chat">
      <div className="liz-chat__scroll">
        {messages.length === 0 && (
          <div className="liz-chat__empty">
            <span className="liz-chat__emptyicon" aria-hidden="true">
              <Icon name="auto_awesome" size={26} />
            </span>
            <p className="t-body" style={{ fontWeight: 650 }}>Ask about the cost of living</p>
            <p className="t-sm liz-chat__emptytext">
              Rent, groceries, electricity, transport. Answers come from prices we hold — if we
              do not have something, it will say so rather than guess.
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
                <span className="liz-typing" aria-label="Thinking">
                  <span /><span /><span />
                </span>
              ) : m.role === 'assistant' ? (
                <Markdownish text={m.content} />
              ) : (
                m.content
              )}
            </div>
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
