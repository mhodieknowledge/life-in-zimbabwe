/**
 * Reading numbers out of the environment, safely.
 *
 * `Number(process.env.X ?? fallback)` looks correct and is not. `??` only
 * catches null and undefined, so a variable that exists but is blank — which
 * is exactly what a hosting dashboard produces when someone adds the key and
 * leaves the value empty — reaches Number() as '', and Number('') is 0.
 *
 * That turned the assistant off in production. AI_DAILY_CEILING was present
 * and blank, the ceiling resolved to zero, and every request was refused with
 * "daily capacity reached" on a counter that had never counted anything. The
 * message was accurate and the cause was invisible.
 *
 * A blank value means "not set". An unparseable one means the same, and says
 * so, because silently falling back to a default is how a typo survives for
 * weeks.
 */
export function envInt(name: string, fallback: number): number {
  const raw = process.env[name]?.trim()
  if (!raw) return fallback

  const n = Number(raw)
  if (!Number.isFinite(n)) {
    console.warn(`[env] ${name}="${raw}" is not a number; using ${fallback}`)
    return fallback
  }
  return n
}

/**
 * The same, for a value that must be positive to mean anything.
 *
 * A limit or a timeout of zero does not configure the feature, it removes
 * it — and nothing downstream can tell that apart from a deliberate choice.
 * Callers that genuinely want a feature off have their own switch, so a
 * non-positive number here is treated as a mistake and reported.
 */
export function envPositiveInt(name: string, fallback: number): number {
  const n = envInt(name, fallback)
  if (n <= 0) {
    console.warn(`[env] ${name}=${n} would disable this limit entirely; using ${fallback}`)
    return fallback
  }
  return n
}
