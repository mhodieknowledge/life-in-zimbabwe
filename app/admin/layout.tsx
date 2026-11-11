import Link from '@/components/ui/Link'
import { redirect } from 'next/navigation'
import { currentUser } from '@/lib/auth'
import { Icon } from '@/components/ui/Icon'
import '../globals.css'
import { Logo, Wordmark } from '@/components/shell/Logo'

export const dynamic = 'force-dynamic'

const NAV: [string, string, string][] = [
  ['/admin', 'Overview', 'grid_view'],
  ['/admin/moderation', 'Moderation', 'check_circle'],
  ['/admin/sources', 'Sources', 'database'],
  ['/admin/quality', 'Quality', 'science'],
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
        <div style={{ display: 'flex', flexDirection: 'column', minHeight: '100vh' }}>
          <header className="liz-appbar">
            <div className="page liz-adminbar">
              <Link href="/admin" className="liz-adminbar__brand">
                <span className="liz-brand__mark"><Logo size={26} /></span>
                <Wordmark size={16} />
                <span className="t-label" style={{ color: 'var(--text-3)' }}>admin</span>
              </Link>

              <nav aria-label="Admin" className="liz-adminbar__nav scroll-x">
                {NAV.map(([href, label, icon]) => (
                  <Link key={href} href={href} className="liz-adminbar__link">
                    <Icon name={icon} size={16} />
                    {label}
                  </Link>
                ))}
              </nav>

              <div className="liz-adminbar__user">
                <span className="t-xs clamp-1" style={{ color: 'var(--text-3)' }}>
                  {user.email} · {user.role}
                </span>
                <Link href="/admin/logout" className="t-xs" style={{ color: 'var(--primary)', fontWeight: 600 }}>
                  Sign out
                </Link>
              </div>
            </div>
          </header>

          <main id="main" style={{ flex: 1 }}>{children}</main>
        </div>
      </body>
    </html>
  )
}
