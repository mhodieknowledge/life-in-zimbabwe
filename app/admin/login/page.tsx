import { redirect } from 'next/navigation'
import { db, schema } from '@/lib/db'
import { eq } from 'drizzle-orm'
import { verifyPassword, createSession, setSessionCookie, currentUser } from '@/lib/auth'
import { headers } from 'next/headers'
import { rateLimit, clientKey } from '@/lib/ratelimit'
import { Card, Button, Icon } from '@/components/ui'
import { Field, TextInput } from '@/components/form'

export const dynamic = 'force-dynamic'

async function signIn(formData: FormData) {
  'use server'

  const h = await headers()
  const limit = rateLimit(`login:${clientKey(h)}`, 8, 900_000, 500)
  if (!limit.allowed) redirect('/admin/login?error=' + encodeURIComponent('Too many attempts. Wait a few minutes.'))

  const email = String(formData.get('email') ?? '').trim().toLowerCase()
  const password = String(formData.get('password') ?? '')
  if (!email || !password) redirect('/admin/login?error=' + encodeURIComponent('Email and password are required.'))

  const user = await db.select().from(schema.users).where(eq(schema.users.email, email)).get()

  // Same message and similar work either way, so the response does not
  // reveal whether an account exists.
  if (!user || !verifyPassword(password, user.passwordHash)) {
    redirect('/admin/login?error=' + encodeURIComponent('Those details were not recognised.'))
  }

  const session = await createSession(user.id)
  await setSessionCookie(session.id, session.expiresAt)
  redirect('/admin')
}

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  if (await currentUser()) redirect('/admin')

  const sp = await searchParams
  const error = Array.isArray(sp.error) ? sp.error[0] : sp.error

  return (
    <div className="page page-narrow" style={{ paddingTop: 64, paddingBottom: 64, maxWidth: 440 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 9, marginBottom: 20 }}>
        <span className="liz-logo" aria-hidden="true">Z</span>
        <span style={{ fontSize: 16, fontWeight: 700, letterSpacing: '-0.028em' }}>Life in Zim</span>
        <span className="t-label" style={{ color: 'var(--text-3)' }}>admin</span>
      </div>

      <h1 className="t-h1">Sign in</h1>
      <p className="t-sm" style={{ color: 'var(--text-2)', marginTop: 8 }}>
        Moderation and data administration. Public pages need no account.
      </p>

      {error && (
        <Card variant="outlined" padding={16} style={{ marginTop: 20, borderColor: 'var(--critical)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Icon name="warning" size={18} style={{ color: 'var(--critical)' }} />
            <p className="t-sm">{error}</p>
          </div>
        </Card>
      )}

      <form action={signIn} style={{ marginTop: 28 }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          <Field label="Email" htmlFor="email">
            <TextInput id="email" type="email" name="email" required />
          </Field>
          <Field label="Password" htmlFor="password">
            <TextInput id="password" type="password" name="password" required />
          </Field>
        </div>
        <div style={{ marginTop: 28 }}>
          <Button type="submit" variant="filled" size="lg" full>Sign in</Button>
        </div>
      </form>
    </div>
  )
}
