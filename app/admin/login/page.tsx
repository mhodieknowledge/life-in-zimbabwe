import { redirect } from 'next/navigation'
import { db, schema } from '@/lib/db'
import { eq } from 'drizzle-orm'
import { verifyPassword, createSession, setSessionCookie, currentUser } from '@/lib/auth'
import { headers } from 'next/headers'
import { rateLimit, clientKey } from '@/lib/ratelimit'

export const dynamic = 'force-dynamic'

async function signIn(formData: FormData) {
  'use server'

  const h = await headers()
  const limit = rateLimit(`login:${clientKey(h)}`, 8, 900_000, 500)
  if (!limit.allowed) redirect('/admin/login?error=' + encodeURIComponent('Too many attempts. Wait a few minutes.'))

  const email = String(formData.get('email') ?? '').trim().toLowerCase()
  const password = String(formData.get('password') ?? '')
  if (!email || !password) redirect('/admin/login?error=' + encodeURIComponent('Email and password are required.'))

  const user = db.select().from(schema.users).where(eq(schema.users.email, email)).get()

  // Same message and similar work either way, so the response does not
  // reveal whether an account exists.
  if (!user || !verifyPassword(password, user.passwordHash)) {
    redirect('/admin/login?error=' + encodeURIComponent('Those details were not recognised.'))
  }

  const session = createSession(user.id)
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
    <div className="wrap wrap-prose py-16">
      <h1 className="text-[1.6rem]">Life in Zim admin</h1>
      <p className="mt-2 text-[14px]" style={{ color: 'var(--ink-mute)' }}>
        Moderation and data administration. Public pages need no account.
      </p>

      {error && (
        <p className="mt-6 border-l-[3px] py-3 pl-4 text-[14px]"
           style={{ borderColor: 'var(--accent)', background: 'var(--accent-soft)' }}>
          {error}
        </p>
      )}

      <form action={signIn} className="mt-8 max-w-[22rem]">
        <label className="mb-4 block">
          <span className="mb-1 block text-[13px] font-medium">Email</span>
          <input type="email" name="email" required autoComplete="username" />
        </label>
        <label className="mb-4 block">
          <span className="mb-1 block text-[13px] font-medium">Password</span>
          <input type="password" name="password" required autoComplete="current-password" />
        </label>
        <button type="submit" className="w-full px-5 py-3 text-[15px] font-semibold"
                style={{ background: 'var(--ink)', color: 'var(--ground)', border: 'none', cursor: 'pointer' }}>
          Sign in
        </button>
      </form>
    </div>
  )
}
