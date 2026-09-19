/**
 * Minimal session auth.
 *
 * Accounts exist only for moderation, administration, saved scenarios and
 * contribution history. Browsing is never gated, so this is deliberately
 * small: no third-party identity provider, no profile, no tracking.
 */
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto'
import { cookies } from 'next/headers'
import { db, schema } from './db'
import { and, eq, gt } from 'drizzle-orm'

const SESSION_COOKIE = 'liz_session'
const SESSION_DAYS = 14

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex')
  const hash = scryptSync(password, salt, 64).toString('hex')
  return `${salt}:${hash}`
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, hash] = stored.split(':')
  if (!salt || !hash) return false
  const candidate = scryptSync(password, salt, 64)
  const expected = Buffer.from(hash, 'hex')
  if (candidate.length !== expected.length) return false
  return timingSafeEqual(candidate, expected)
}

export type SessionUser = { id: number; email: string; displayName: string | null; role: string }

export async function createSession(userId: number): Promise<{ id: string; expiresAt: number }> {
  const id = randomBytes(32).toString('hex')
  const expiresAt = Math.floor(Date.now() / 1000) + SESSION_DAYS * 86_400
  await db.insert(schema.sessions).values({ id, userId, expiresAt }).run()
  return { id, expiresAt }
}

export async function destroySession(id: string) {
  await db.delete(schema.sessions).where(eq(schema.sessions.id, id)).run()
}

export async function currentUser(): Promise<SessionUser | null> {
  const store = await cookies()
  const token = store.get(SESSION_COOKIE)?.value
  if (!token) return null

  const row = await db
    .select({
      id: schema.users.id,
      email: schema.users.email,
      displayName: schema.users.displayName,
      role: schema.users.role,
    })
    .from(schema.sessions)
    .innerJoin(schema.users, eq(schema.users.id, schema.sessions.userId))
    .where(and(eq(schema.sessions.id, token), gt(schema.sessions.expiresAt, Math.floor(Date.now() / 1000))))
    .get()

  return row ?? null
}

export async function setSessionCookie(id: string, expiresAt: number) {
  const store = await cookies()
  store.set(SESSION_COOKIE, id, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    expires: new Date(expiresAt * 1000),
  })
}

export async function clearSessionCookie() {
  const store = await cookies()
  store.delete(SESSION_COOKIE)
}

export async function requireRole(roles: string[]): Promise<SessionUser | null> {
  const user = await currentUser()
  if (!user || !roles.includes(user.role)) return null
  return user
}

export { SESSION_COOKIE }
