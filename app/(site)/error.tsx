'use client'

import { ErrorView } from '@/components/shell/ErrorView'

/* Inside the site layout, so the header and footer survive the failure
   and the reader is never stranded on a blank page. */
export default function SiteError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <ErrorView error={error} reset={reset} />
}
