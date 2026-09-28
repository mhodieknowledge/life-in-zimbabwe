/**
 * Pre-rendered pages that cannot reach the database while the site is
 * being built.
 *
 * A page with `revalidate` is rendered once at build time. If the database
 * is down then — as it was for days when the hosted database ran out of
 * read quota — the render throws and the whole deploy fails, so not even a
 * fix for the outage can ship. During a build only, such a page renders a
 * short holding notice instead; the deploy goes out, and the page is
 * rebuilt from real data on the first revalidation (which the post-deploy
 * workflow triggers at once, and which is retried hourly until the data
 * is back). At run time a failure still throws, so a working page is
 * never replaced by the notice.
 */
import type { ReactNode } from 'react'

export const isBuildPhase = () => process.env.NEXT_PHASE === 'phase-production-build'

export async function buildSafe<T>(render: () => Promise<T>, fallback: () => T): Promise<T> {
  try {
    return await render()
  } catch (e) {
    if (!isBuildPhase()) throw e
    console.warn(`[build] data unavailable, pre-rendering a holding page: ${e instanceof Error ? e.message.split('\n')[0] : String(e)}`)
    return fallback()
  }
}

export function DataPending({ title }: { title: string }): ReactNode {
  return (
    <div className="page page-narrow" style={{ paddingBlock: 48 }}>
      <h1 className="t-h2">{title}</h1>
      <p className="t-body" style={{ color: 'var(--text-2)', marginTop: 12 }}>
        The latest figures are being fetched. Please refresh in a minute.
      </p>
    </div>
  )
}
