'use client'

import { ErrorView } from '@/components/shell/ErrorView'

/* Everything outside the two route groups — the admin pages, mainly. */
export default function RootError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main id="main" style={{ minHeight: '100dvh', display: 'grid', placeItems: 'center' }}>
      <ErrorView error={error} reset={reset} />
    </main>
  )
}
