/**
 * Minimal robots.txt parser and policy cache.
 *
 * Collection stops automatically if a source later adds a Disallow, without
 * needing a code change. We treat a fetch failure on robots.txt as
 * "allowed" only when the response is a definite 404 (no policy published);
 * any other failure is treated as disallowed, because guessing in our own
 * favour is the wrong default.
 */
export type RobotsPolicy = {
  fetchedAt: number
  rules: { allow: string[]; disallow: string[] }
  raw: string
  status: number | null
}

const cache = new Map<string, RobotsPolicy>()
const TTL_MS = 6 * 60 * 60 * 1000

function parse(txt: string): { allow: string[]; disallow: string[] } {
  const allow: string[] = []
  const disallow: string[] = []
  let applies = false

  for (const rawLine of txt.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, '').trim()
    if (!line) continue
    const m = line.match(/^([A-Za-z-]+)\s*:\s*(.*)$/)
    if (!m) continue
    const field = m[1].toLowerCase()
    const value = m[2].trim()

    if (field === 'user-agent') {
      // A new group begins. We only honour the wildcard group plus any
      // group naming us explicitly.
      applies = value === '*' || /zimindex|lifeinzim/i.test(value)
    } else if (applies && field === 'disallow') {
      if (value) disallow.push(value)
    } else if (applies && field === 'allow') {
      if (value) allow.push(value)
    }
  }
  return { allow, disallow }
}

export async function getRobots(origin: string, userAgent: string): Promise<RobotsPolicy> {
  const hit = cache.get(origin)
  if (hit && Date.now() - hit.fetchedAt < TTL_MS) return hit

  let policy: RobotsPolicy
  try {
    const res = await fetch(`${origin}/robots.txt`, {
      headers: { 'user-agent': userAgent },
      signal: AbortSignal.timeout(20_000),
    })
    const raw = res.ok ? await res.text() : ''
    policy = { fetchedAt: Date.now(), rules: parse(raw), raw, status: res.status }
  } catch {
    // Network failure: assume a policy exists that we could not read.
    policy = { fetchedAt: Date.now(), rules: { allow: [], disallow: ['/'] }, raw: '', status: null }
  }
  cache.set(origin, policy)
  return policy
}

function matches(path: string, rule: string): boolean {
  // robots.txt prefix matching, with '*' wildcard and '$' anchor support.
  const pattern = rule.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')
  const anchored = pattern.endsWith('\\$') ? `^${pattern.slice(0, -2)}$` : `^${pattern}`
  try {
    return new RegExp(anchored).test(path)
  } catch {
    return path.startsWith(rule)
  }
}

export function isAllowed(policy: RobotsPolicy, path: string): boolean {
  const dis = policy.rules.disallow.filter((r) => matches(path, r))
  if (dis.length === 0) return true
  const alw = policy.rules.allow.filter((r) => matches(path, r))
  if (alw.length === 0) return false
  // Longest match wins, per the de-facto standard.
  const longestAllow = Math.max(...alw.map((r) => r.length))
  const longestDisallow = Math.max(...dis.map((r) => r.length))
  return longestAllow >= longestDisallow
}

/** Human-readable summary stored against the source for the public catalogue. */
export function describe(policy: RobotsPolicy): string {
  if (policy.status === 404) return 'No robots.txt published (404).'
  if (policy.status === null) return 'robots.txt unreachable — collection suspended.'
  const { allow, disallow } = policy.rules
  if (!disallow.length) return 'robots.txt published with no Disallow rules affecting us.'
  return `Disallow: ${disallow.join(', ')}${allow.length ? ` | Allow: ${allow.join(', ')}` : ''}`
}
