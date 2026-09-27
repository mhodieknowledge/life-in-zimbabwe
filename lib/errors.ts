/**
 * An error, with the reason it happened.
 *
 * Drizzle wraps every driver failure in "Failed query: <sql>", and the
 * reason — the part anybody needs — sits on `.cause`. When the hosted
 * database ran out of read quota, the health check reported five
 * "Failed query" lines and not one "reads are blocked": the diagnosis
 * was one property away and never printed. This walks the chain so the
 * reason is always in the message.
 */
export function describeError(e: unknown, max = 400): string {
  const parts: string[] = []
  let cur: unknown = e
  for (let depth = 0; cur && depth < 5; depth++) {
    const msg = cur instanceof Error ? cur.message : String(cur)
    const code = (cur as { code?: unknown }).code
    const line = typeof code === 'string' && !msg.includes(code) ? `${code}: ${msg}` : msg
    if (line && !parts.includes(line)) parts.push(line.split('\n')[0])
    cur = cur instanceof Error ? cur.cause : undefined
  }
  return parts.join(' ← ').slice(0, max)
}

/**
 * Resolve to null instead of throwing, and say why in the log.
 *
 * For a page made of independent sections: one card's data failing
 * should cost that card, not the page around it.
 */
export async function soft<T>(label: string, work: Promise<T> | (() => Promise<T>)): Promise<T | null> {
  try {
    return await (typeof work === 'function' ? work() : work)
  } catch (e) {
    console.error(`[${label}] unavailable: ${describeError(e)}`)
    return null
  }
}
