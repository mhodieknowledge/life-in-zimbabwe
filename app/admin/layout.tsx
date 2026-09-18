import Link from 'next/link'
import { redirect } from 'next/navigation'
import { currentUser } from '@/lib/auth'
import '../globals.css'

export const dynamic = 'force-dynamic'

const NAV = [
  ['/admin', 'Overview'],
  ['/admin/moderation', 'Moderation'],
  ['/admin/sources', 'Sources & ingestion'],
  ['/admin/quality', 'Data quality'],
]

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await currentUser()

  // The login page renders inside this layout, so it must not redirect.
  if (!user) {
    return (
      <html lang="en">
        <body>
          <main id="main">{children}</main>
        </body>
      </html>
    )
  }

  if (!['admin', 'moderator'].includes(user.role)) redirect('/')

  return (
    <html lang="en">
      <body>
        <div className="flex min-h-screen flex-col">
          <header className="rule-b" style={{ background: 'var(--surface)' }}>
            <div className="wrap flex flex-wrap items-center gap-x-6 gap-y-2 py-3">
              <Link href="/admin" className="no-underline">
                <span className="figure text-[1.05rem]">Life in Zim</span>
                <span className="unit-label ml-2">admin</span>
              </Link>
              <nav aria-label="Admin" className="flex gap-4 text-[14px]">
                {NAV.map(([href, label]) => (
                  <Link key={href} href={href} className="no-underline hover:underline" style={{ color: 'var(--ink-soft)' }}>
                    {label}
                  </Link>
                ))}
              </nav>
              <div className="ml-auto flex items-center gap-3 text-[13px]" style={{ color: 'var(--ink-mute)' }}>
                <span>{user.email} · {user.role}</span>
                <Link href="/admin/logout">Sign out</Link>
              </div>
            </div>
          </header>
          <main id="main" className="flex-1">{children}</main>
        </div>
      </body>
    </html>
  )
}
