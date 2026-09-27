'use client'

import { ErrorView } from '@/components/shell/ErrorView'

export default function ChatError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <ErrorView error={error} reset={reset} />
}
