import { TopAppBar, Footer } from '@/components/shell/AppShell'

export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', minHeight: '100dvh' }}>
      <TopAppBar />
      <main id="main" style={{ flex: 1 }}>{children}</main>
      <Footer />
    </div>
  )
}
