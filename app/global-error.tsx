'use client'

import './globals.css'
import { ErrorView } from '@/components/shell/ErrorView'

/**
 * The last line of defence: the root layout itself failed.
 *
 * It replaces the whole document, so it carries its own <html> and
 * <body> and its own stylesheet import.
 */
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en">
      <body>
        <main id="main" style={{ minHeight: '100dvh', display: 'grid', placeItems: 'center' }}>
          <ErrorView error={error} reset={reset} />
        </main>
      </body>
    </html>
  )
}
