/** Small HTML helpers. Collectors parse narrow, known structures. */

export function stripTags(html: string): string {
  return decodeEntities(
    html
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<[^>]+>/g, ' '),
  )
    .replace(/[ \t\u00a0]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n')
    .trim()
}

export function decodeEntities(s: string): string {
  const named: Record<string, string> = {
    amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ',
    ndash: '–', mdash: '—', rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”', hellip: '…',
  }
  return s
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&([a-z]+);/gi, (m, n) => named[n.toLowerCase()] ?? m)
}

/** Extract HTML tables as arrays of cell text. */
export function extractTables(html: string): string[][][] {
  const tables: string[][][] = []
  for (const t of html.matchAll(/<table[\s\S]*?<\/table>/gi)) {
    const rows: string[][] = []
    for (const r of t[0].matchAll(/<tr[\s\S]*?<\/tr>/gi)) {
      const cells: string[] = []
      for (const c of r[0].matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi)) {
        cells.push(stripTags(c[1]))
      }
      if (cells.length) rows.push(cells)
    }
    if (rows.length) tables.push(rows)
  }
  return tables
}

/**
 * Extract a JavaScript object/array literal assigned to `name`, by matching
 * brackets. Used for sources that render client-side from inline constants.
 */
export function extractJsLiteral(src: string, name: string): string | null {
  const re = new RegExp(`\\b(?:var|const|let)\\s+${name}\\s*=\\s*`, 'g')
  const m = re.exec(src)
  if (!m) return null
  const start = m.index + m[0].length
  const open = src[start]
  if (open !== '{' && open !== '[') return null
  const close = open === '{' ? '}' : ']'
  let depth = 0
  let inStr: string | null = null
  for (let i = start; i < src.length; i++) {
    const ch = src[i]
    if (inStr) {
      if (ch === '\\') i++
      else if (ch === inStr) inStr = null
      continue
    }
    if (ch === '"' || ch === "'" || ch === '`') inStr = ch
    else if (ch === open) depth++
    else if (ch === close) {
      depth--
      if (depth === 0) return src.slice(start, i + 1)
    }
  }
  return null
}

/** Parse a relaxed JS literal (unquoted keys, single quotes, trailing commas). */
export function parseJsLiteral<T>(literal: string): T | null {
  const json = literal
    .replace(/([{,]\s*)([A-Za-z_$][\w$]*)\s*:/g, '$1"$2":')
    .replace(/'([^'\\]*(?:\\.[^'\\]*)*)'/g, (_, s) => JSON.stringify(s))
    .replace(/,(\s*[}\]])/g, '$1')
  try {
    return JSON.parse(json) as T
  } catch {
    return null
  }
}

/**
 * Parse a money string like "US$5.00 – US$10.00" or "ZiG 1,347.45".
 *
 * Currency is only reported when the text says so unambiguously. A bare "$"
 * is NOT assumed to mean USD: Zimbabwean sources write ZWL as "ZWL$" and
 * "RTGS$", and guessing USD there silently relabels historical local-currency
 * prices as hard currency. When ambiguous we return null and let the caller
 * apply the column or era default.
 */
export function parseMoneyRange(
  text: string,
): { min: number; max: number; currency: 'USD' | 'ZWG' | 'ZWL' | null } | null {
  const t = decodeEntities(text).replace(/\u00a0/g, ' ').trim()
  if (!t || /^(n\/?a|-|—|–)$/i.test(t)) return null

  let currency: 'USD' | 'ZWG' | 'ZWL' | null = null
  if (/\bZ?iG\b|\bZWG\b/i.test(t)) currency = 'ZWG'
  else if (/\bZWL\b|\bRTGS\b|ZWL\s*\$|RTGS\s*\$/i.test(t)) currency = 'ZWL'
  else if (/US\s*\$|\bUSD\b/i.test(t)) currency = 'USD'

  const nums = [...t.matchAll(/(\d[\d,]*\.?\d*)/g)].map((m) => Number(m[1].replace(/,/g, '')))
  const valid = nums.filter((n) => Number.isFinite(n) && n > 0)
  if (!valid.length) return null

  return { min: Math.min(...valid), max: Math.max(...valid), currency }
}

/** Parse dates that appear in source titles, e.g. "5 December 2020". */
export function parseLooseDate(text: string): string | null {
  const months: Record<string, number> = {
    jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
    jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
  }
  const dmy = text.match(/(\d{1,2})\s+([A-Za-z]{3,})\.?\s+(\d{4})/)
  if (dmy) {
    const mo = months[dmy[2].slice(0, 3).toLowerCase()]
    if (mo) return `${dmy[3]}-${String(mo).padStart(2, '0')}-${dmy[1].padStart(2, '0')}`
  }
  const mdy = text.match(/([A-Za-z]{3,})\.?\s+(\d{1,2})\s+(\d{4})/)
  if (mdy) {
    const mo = months[mdy[1].slice(0, 3).toLowerCase()]
    if (mo) return `${mdy[3]}-${String(mo).padStart(2, '0')}-${mdy[2].padStart(2, '0')}`
  }
  const my = text.match(/([A-Za-z]{3,})\.?\s+(\d{4})/)
  if (my) {
    const mo = months[my[1].slice(0, 3).toLowerCase()]
    if (mo) return `${my[2]}-${String(mo).padStart(2, '0')}-01`
  }
  const iso = text.match(/(\d{4})-(\d{2})-(\d{2})/)
  if (iso) return iso[0]
  return null
}
