'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { Icon } from '@/components/ui'

/**
 * The query bar, lifted out of the foot of the page.
 *
 * It sat below everything else, which said the asking was an
 * afterthought — you were meant to read the dashboard and, if none of
 * it answered your question, scroll to the bottom and type. Putting it
 * directly under the banner says the opposite, and says it before the
 * reader has decided which of the cards below is theirs.
 *
 * It overlaps the banner's lower edge, which is what gives it the
 * elevation: the card lifts off the photograph rather than sitting in
 * the first row of a grid.
 *
 * With JavaScript it moves to the chat in the page, without a reload,
 * and the chat is prefetched so the move is instant. Without it, the
 * form is a plain GET to `/ask/plain`, which answers on the server.
 */
export function AskBar() {
  const router = useRouter()
  const [q, setQ] = useState('')

  useEffect(() => {
    router.prefetch('/ask')
  }, [router])

  return (
    <div className="page liz-askwrap">
      <form
        method="get"
        action="/ask/plain"
        className="liz-ask"
        role="search"
        onSubmit={(e) => {
          e.preventDefault()
          const question = q.trim()
          router.push(question ? `/ask?q=${encodeURIComponent(question)}` : '/ask')
        }}
      >
        <label className="liz-ask__label" htmlFor="liz-ask-input">
          Ask ZiMINDEX
        </label>
        <div className="liz-ask__field">
          <Icon name="search" size={20} aria-hidden />
          <input
            id="liz-ask-input"
            type="search"
            name="q"
            maxLength={500}
            autoComplete="off"
            placeholder="What does bread cost?"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          <button type="submit" className="liz-ask__go">
            <Icon name="auto_awesome" size={17} aria-hidden />
            <span>Ask</span>
          </button>
        </div>
      </form>
    </div>
  )
}
