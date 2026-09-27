'use client'

import Link from 'next/link'
import { useEffect } from 'react'
import { Icon } from '@/components/ui'

/**
 * What a reader sees when a page cannot be built.
 *
 * Without this, any exception on the server became Next's bare
 * "Application error: a server-side exception has occurred" on a white
 * page — no header, no way back, and a digest only the server logs can
 * decode. That is exactly what everybody got when the hosted database
 * ran out of read quota: the whole site, front door included, reduced to
 * one grey sentence.
 *
 * So the failure is said in words, the way out is offered, and the digest
 * is kept small at the foot, where it is useful to whoever reads the logs
 * and invisible to everybody else.
 */
export function ErrorView({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset?: () => void
}) {
  useEffect(() => {
    console.error(error)
  }, [error])

  return (
    <div className="page page-narrow liz-errorview" role="alert">
      <span className="liz-errorview__icon" aria-hidden>
        <Icon name="warning" size={26} />
      </span>
      <h1 className="t-h2">This page could not load just now</h1>
      <p className="t-body liz-errorview__text">
        Something went wrong on our side while fetching the figures. It is usually brief — try again
        in a moment. Everything else on the site keeps working.
      </p>
      <div className="liz-errorview__actions">
        {reset && (
          <button type="button" className="liz-btn liz-errorview__retry" onClick={() => reset()}>
            <Icon name="refresh" size={18} aria-hidden />
            Try again
          </button>
        )}
        <Link href="/" className="liz-errorview__link">Go to the front page</Link>
        <Link href="/ask" className="liz-errorview__link">Ask ZiMINDEX</Link>
      </div>
      {error.digest && <p className="t-xs liz-errorview__digest">Reference {error.digest}</p>}
    </div>
  )
}
