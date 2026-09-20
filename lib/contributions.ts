/**
 * Community contributions.
 *
 * Rent and supermarket staples cannot be collected legitimately, which makes
 * this the mechanism that closes the platform's largest data gaps. It is
 * therefore designed as a first-class evidence pipeline, not a comment box:
 * validated, deduplicated, confidence-scored and moderated before anything
 * reaches the public figures.
 */
import { z } from 'zod'
import { createHash } from 'node:crypto'
import { db, schema } from './db'
import { and, desc, eq, gte, sql } from 'drizzle-orm'
import { computeConfidence, validate, dedupeHash, outlierScores, type QualityFlag } from './quality'
import { resolveItem } from './ingest/items'
import { writeObservation } from './ingest/write'
import { tryConvert } from './currency'
import { aisleFor, AISLE_MAP } from './taxonomy/aisles'
import { splitTillName } from './ingest/collectors/online-shops'

export const contributionSchema = z.object({
  itemName: z.string().min(2).max(120),
  /* Worked out from the name where the sender did not say. Asking a
     shopper to pick a COICOP-ish category and a canonical unit before
     they can tell us what bread cost is the platform handing its own
     filing back to the public. */
  categoryId: z.string().min(1).optional(),
  value: z.coerce.number().positive().max(1_000_000),
  currency: z.enum(['USD', 'ZWG']),
  unit: z.string().min(1).max(24).optional(),
  quantity: z.coerce.number().positive().max(10_000).optional(),
  locationId: z.string().min(1),
  retailerName: z.string().max(80).optional(),
  observedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  note: z.string().max(500).optional(),
  evidenceUrl: z.string().url().max(500).optional().or(z.literal('')),
})

export type ContributionInput = z.infer<typeof contributionSchema>

export type SubmitResult =
  | { ok: true; id: number; status: string; message: string; flags: QualityFlag[] }
  | { ok: false; error: string; flags?: QualityFlag[] }

/**
 * Strip control characters so submitted text can never reach a prompt as
 * instruction, and cap length. Community text is data, never a command.
 */
function sanitise(s: string | undefined): string | null {
  if (!s) return null
  const stripped = Array.from(s)
    .filter((ch) => {
      const code = ch.codePointAt(0) ?? 0
      return code >= 0x20 && code !== 0x7f
    })
    .join('')
  return stripped.replace(/\s{2,}/g, ' ').trim().slice(0, 500) || null
}

export async function submitContribution(
  input: ContributionInput,
  meta: { userId?: number | null; fingerprint?: string | null } = {},
): Promise<SubmitResult> {
  const today = new Date().toISOString().slice(0, 10)

  if (input.observedAt > today) {
    return { ok: false, error: 'The date cannot be in the future.' }
  }
  const ageDays = (Date.now() - new Date(input.observedAt).getTime()) / 86_400_000
  if (ageDays > 365) {
    return { ok: false, error: 'We only accept prices observed within the last year.' }
  }

  /* Read the shelf and the pack size off the name, exactly as the shop
     collectors do, so "Mealie meal 10kg" files itself under staples at
     ten kilos without anybody being asked. Anything the sender did say
     wins over what we worked out. */
  const read = splitTillName(input.itemName)
  const categoryId = input.categoryId ?? AISLE_MAP.get(aisleFor(input.itemName))?.categoryId ?? 'food-staples'
  const unit = input.unit ?? read.unit
  const quantity = input.quantity ?? read.quantity

  const category = await db.select().from(schema.categories).where(eq(schema.categories.id, categoryId)).get()
  if (!category) return { ok: false, error: 'Unknown category.' }

  const location = await db.select().from(schema.locations).where(eq(schema.locations.id, input.locationId)).get()
  if (!location) return { ok: false, error: 'Unknown location.' }

  // Validate exactly as a collected observation would be validated.
  const usdEquivalent =
    input.currency === 'USD'
      ? input.value / quantity
      : (await tryConvert(input.value / quantity, 'ZWG', 'USD', 'official', input.observedAt))?.value ?? null

  const flags: QualityFlag[] = validate({
    valueMin: input.value,
    valueMax: input.value,
    currency: input.currency,
    normValueMin: input.value / quantity,
    normValueMax: input.value / quantity,
    normUnit: unit,
    observedAt: input.observedAt,
    usdEquivalentMin: usdEquivalent,
    domain: category.domain,
  })

  if (flags.some((f) => f.code === 'era_mismatch' && f.severity === 'severe')) {
    return { ok: false, error: 'That currency did not exist on that date.', flags }
  }

  const item = await resolveItem(input.itemName, categoryId, unit)

  // Exact duplicate: same item, place, day and value.
  const hash = dedupeHash({
    itemId: item.id,
    locationId: input.locationId,
    observedAt: input.observedAt,
    value: input.value,
    currency: input.currency,
  })

  const existing = await db.select().from(schema.contributions).where(eq(schema.contributions.dedupeHash, hash)).get()
  if (existing) {
    return {
      ok: true,
      id: existing.id,
      status: 'duplicate',
      message:
        'Someone has already reported this exact price for this place and date. Thank you — it still counts as corroboration.',
      flags,
    }
  }

  // Compare against approved contemporaneous reports for the same item.
  const recent = (await db
    .select()
    .from(schema.contributions)
    .where(and(eq(schema.contributions.itemId, item.id), eq(schema.contributions.status, 'approved')))
    .all())
    .filter((c) => c.currency === input.currency)

  if (recent.length >= 2) {
    const values = [...recent.map((c) => c.value / (c.quantity || 1)), input.value / quantity]
    const scores = outlierScores(values)
    const own = scores[scores.length - 1]
    if (Math.abs(own) > 3.5) {
      flags.push({
        code: 'outlier',
        severity: 'warning',
        message: `Differs sharply from ${recent.length} other reports for this item. Held for review rather than rejected — it may simply be a different shop.`,
      })
    }
  }

  // Blunt bulk submission from a single client.
  if (meta.fingerprint) {
    const dayAgo = Math.floor(Date.now() / 1000) - 86_400
    const recentCount = await db
      .select({ n: sql<number>`count(*)` })
      .from(schema.contributions)
      .where(
        and(
          eq(schema.contributions.clientFingerprint, meta.fingerprint),
          gte(schema.contributions.createdAt, dayAgo),
        ),
      )
      .get()
    if (Number(recentCount?.n ?? 0) >= 40) {
      return { ok: false, error: 'You have submitted a lot today. Please come back tomorrow.' }
    }
  }

  const confidence = computeConfidence({
    sourceKind: 'community',
    ageDays,
    volatility: category.volatility as 'high' | 'medium' | 'low' | 'static',
    method: 'community',
    nAgreeing: 1,
    flags,
  })

  const severe = flags.some((f) => f.severity === 'severe')
  const status = severe ? 'flagged' : 'pending'

  const row = await db
    .insert(schema.contributions)
    .values({
      userId: meta.userId ?? null,
      itemId: item.id,
      itemNameRaw: sanitise(input.itemName),
      categoryId,
      locationId: input.locationId,
      retailerNameRaw: sanitise(input.retailerName),
      value: input.value,
      currency: input.currency,
      unit,
      quantity,
      observedAt: input.observedAt,
      note: sanitise(input.note),
      evidenceUrl: input.evidenceUrl || null,
      status,
      dedupeHash: hash,
      clientFingerprint: meta.fingerprint ?? null,
      confidence,
      qualityFlags: flags.length ? JSON.stringify(flags) : null,
    })
    .returning({ id: schema.contributions.id })
    .get()

  return {
    ok: true,
    id: row.id,
    status,
    message: severe
      ? 'Received, and held for a closer look because it looked unusual. That is not a judgement about you — we check anything outside the expected range.'
      : 'Received. It will appear once a moderator has checked it, usually within a day.',
    flags,
  }
}

/** Approve a contribution and project it into the public observation table. */
export async function approveContribution(id: number, moderatorId: number): Promise<{ ok: boolean; error?: string }> {
  const c = await db.select().from(schema.contributions).where(eq(schema.contributions.id, id)).get()
  if (!c) return { ok: false, error: 'Not found.' }
  if (c.status === 'approved') return { ok: false, error: 'Already approved.' }
  if (!c.itemId || !c.categoryId) return { ok: false, error: 'Contribution is missing an item or category.' }

  const category = await db.select().from(schema.categories).where(eq(schema.categories.id, c.categoryId)).get()

  const written = await writeObservation({
    itemId: c.itemId,
    categoryId: c.categoryId,
    locationId: c.locationId,
    valueMin: c.value,
    valueMax: c.value,
    currency: c.currency,
    rawUnit: c.unit,
    rawQuantity: c.quantity,
    observedAt: c.observedAt,
    sourceId: 'community',
    sourceKind: 'community',
    volatility: (category?.volatility ?? 'medium') as 'high' | 'medium' | 'low' | 'static',
    method: 'community',
    domain: category?.domain ?? null,
    note: c.note,
  })

  await db.update(schema.contributions)
    .set({ status: 'approved', moderatorId, moderatedAt: Math.floor(Date.now() / 1000) })
    .where(eq(schema.contributions.id, id))
    .run()

  return { ok: written.written }
}

export async function rejectContribution(id: number, moderatorId: number, reason: string): Promise<{ ok: boolean }> {
  await db.update(schema.contributions)
    .set({
      status: 'rejected',
      moderatorId,
      moderatedAt: Math.floor(Date.now() / 1000),
      rejectionReason: sanitise(reason),
    })
    .where(eq(schema.contributions.id, id))
    .run()
  return { ok: true }
}

export async function moderationQueue(limit = 50) {
  return await db.select().from(schema.contributions).orderBy(desc(schema.contributions.createdAt)).limit(limit).all()
}

export async function contributionStats() {
  const rows = await db.select().from(schema.contributions).all()
  return {
    total: rows.length,
    pending: rows.filter((r) => r.status === 'pending').length,
    flagged: rows.filter((r) => r.status === 'flagged').length,
    approved: rows.filter((r) => r.status === 'approved').length,
    rejected: rows.filter((r) => r.status === 'rejected').length,
  }
}

/**
 * A stable per-client key, hashed so a raw address is never stored against a
 * submission. Used only for rate limiting and duplicate detection.
 */
export function clientFingerprint(headers: Headers): string {
  const ip = headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? headers.get('x-real-ip') ?? 'unknown'
  const ua = headers.get('user-agent') ?? ''
  return createHash('sha256').update(`${ip}|${ua}`).digest('hex').slice(0, 32)
}
