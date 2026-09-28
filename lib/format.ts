import type { FreshnessState } from './quality'

export function fmtMoney(value: number, currency: string, opts: { decimals?: number; compact?: boolean } = {}): string {
  const decimals = opts.decimals ?? (Math.abs(value) >= 100 ? 0 : 2)
  const symbol = currency === 'USD' ? 'US$' : currency === 'ZWG' ? 'ZiG ' : currency === 'ZWL' ? 'ZWL$' : `${currency} `
  const n =
    opts.compact && Math.abs(value) >= 10_000
      ? new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(value)
      : new Intl.NumberFormat('en', { minimumFractionDigits: decimals, maximumFractionDigits: decimals }).format(value)
  return `${symbol}${n}`
}

export function fmtPct(v: number, decimals = 1): string {
  return `${v > 0 ? '+' : ''}${v.toFixed(decimals)}%`
}

export function fmtDate(iso: string | null): string {
  if (!iso) return 'unknown'
  const d = new Date(iso.length === 7 ? `${iso}-01` : iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
}

export function fmtMonth(period: string): string {
  const d = new Date(`${period}-01T00:00:00Z`)
  if (Number.isNaN(d.getTime())) return period
  return d.toLocaleDateString('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' })
}

export function relativeAge(iso: string | null): string {
  if (!iso) return 'date unknown'
  const days = Math.floor((Date.now() - new Date(iso.length === 7 ? `${iso}-01` : iso).getTime()) / 86_400_000)
  if (Number.isNaN(days)) return iso
  if (days <= 0) return 'today'
  if (days === 1) return 'yesterday'
  if (days < 30) return `${days} days ago`
  if (days < 365) return `${Math.round(days / 30)} months ago`
  const y = (days / 365).toFixed(1)
  return `${y} years ago`
}

export const FRESHNESS_COPY: Record<FreshnessState, { label: string; tone: 'good' | 'mute' | 'warn' | 'alert' }> = {
  live: { label: 'Current', tone: 'good' },
  ageing: { label: 'Ageing', tone: 'mute' },
  stale: { label: 'Stale', tone: 'warn' },
  historical: { label: 'Historical', tone: 'alert' },
}

export function confidenceLabel(c: number): { label: string; dots: 1 | 2 | 3 } {
  if (c >= 0.7) return { label: 'High confidence', dots: 3 }
  if (c >= 0.4) return { label: 'Moderate confidence', dots: 2 }
  return { label: 'Low confidence', dots: 1 }
}

/** Truncate on a word boundary so descriptions never end mid-word. */
export function truncate(s: string | null | undefined, max: number): string | undefined {
  if (!s) return undefined
  if (s.length <= max) return s
  const cut = s.slice(0, max)
  const lastSpace = cut.lastIndexOf(' ')
  return `${(lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut).replace(/[,;:.\s]+$/, '')}…`
}

/** Readable unit names. "per l" reads badly; "per litre" does not. */
const UNIT_NAMES: Record<string, string> = {
  l: 'litre',
  kg: 'kg',
  count: 'each',
  kwh: 'unit (kWh)',
  gb: 'GB',
  month: 'month',
}

export function unitName(unit: string | null | undefined): string {
  if (!unit) return 'unit'
  return UNIT_NAMES[unit] ?? unit
}

/**
 * What a pack works out at per kilogram, litre or piece: "US$1.45/kg".
 *
 * Shown small beside a pack price so a 1 kg and a 2 kg bag can be
 * compared. Nothing when the pack already is one of the unit, where it
 * would only repeat the price.
 */
export function perUnitText(unitPrice: number, unit: string | null, packQty: number, currency = 'USD'): string | null {
  if (!(unitPrice > 0) || !unit || Math.abs(packQty - 1) < 1e-9) return null
  const money = fmtMoney(unitPrice, currency, { decimals: unitPrice < 0.1 ? 3 : 2 })
  if (unit === 'kg') return `${money}/kg`
  if (unit === 'l') return `${money}/L`
  if (unit === 'count') return `${money} each`
  return null
}
