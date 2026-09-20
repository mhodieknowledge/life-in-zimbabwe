/**
 * In-process rate limiter with a global ceiling.
 *
 * A per-IP limit stops one visitor exhausting the budget; the global ceiling
 * stops a distributed burst producing an unbounded provider bill.
 */
import { envPositiveInt } from './env'

type Bucket = { count: number; resetAt: number }

const buckets = new Map<string, Bucket>()
let globalBucket: Bucket = { count: 0, resetAt: Date.now() + 86_400_000 }

export type RateLimitResult = { allowed: boolean; remaining: number; resetAt: number; reason?: string }

export function rateLimit(
  key: string,
  limit: number,
  windowMs = 3_600_000,
  globalLimit = envPositiveInt('AI_DAILY_CEILING', 2000),
): RateLimitResult {
  const now = Date.now()

  if (now > globalBucket.resetAt) globalBucket = { count: 0, resetAt: now + 86_400_000 }
  if (globalBucket.count >= globalLimit) {
    return { allowed: false, remaining: 0, resetAt: globalBucket.resetAt, reason: 'daily capacity reached' }
  }

  let b = buckets.get(key)
  if (!b || now > b.resetAt) {
    b = { count: 0, resetAt: now + windowMs }
    buckets.set(key, b)
  }

  if (b.count >= limit) {
    return { allowed: false, remaining: 0, resetAt: b.resetAt, reason: 'too many requests' }
  }

  b.count++
  globalBucket.count++

  // Keep the map from growing without bound.
  if (buckets.size > 10_000) {
    for (const [k, v] of buckets) if (now > v.resetAt) buckets.delete(k)
  }

  return { allowed: true, remaining: limit - b.count, resetAt: b.resetAt }
}

export function clientKey(headers: Headers): string {
  const fwd = headers.get('x-forwarded-for')?.split(',')[0]?.trim()
  return fwd || headers.get('x-real-ip') || 'unknown'
}
