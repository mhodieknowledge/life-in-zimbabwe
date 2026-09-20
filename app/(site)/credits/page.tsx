import type { Metadata } from 'next'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { PageHeader, Card } from '@/components/ui'

export const metadata: Metadata = {
  title: 'Photo credits',
  description: 'Who took the photographs on Life in Zim, and under what licence.',
}

/**
 * Photo credits.
 *
 * This is not the price-source documentation that was deliberately
 * removed — it is a licence obligation. The photographs are reused under
 * Creative Commons terms, most of which require the photographer to be
 * named. Keeping that on one quiet page satisfies it without putting
 * attribution anywhere a reader is trying to find out what bread costs.
 */
type Credit = {
  file: string
  title: string
  artist: string
  licence: string
  descriptionUrl: string
}

async function credits(): Promise<Credit[]> {
  try {
    const raw = await readFile(join(process.cwd(), 'public/images/home/credits.json'), 'utf8')
    return JSON.parse(raw) as Credit[]
  } catch {
    return []
  }
}

export default async function CreditsPage() {
  const list = await credits()

  return (
    <div className="page page-narrow" style={{ paddingBottom: 44 }}>
      <PageHeader eyebrow="Credits" title="Photographs" />

      <p className="t-body" style={{ color: 'var(--text-2)', marginTop: 12 }}>
        The photographs on this site were taken by other people and shared under licences that
        allow reuse. These are their names.
      </p>

      {list.length === 0 ? (
        <Card variant="outlined" padding={20} style={{ marginTop: 20 }}>
          <p className="t-body">No photographs are currently credited.</p>
        </Card>
      ) : (
        <div className="liz-list" style={{ marginTop: 20 }}>
          {list.map((c) => (
            <div key={c.file} style={{ padding: '14px 0' }}>
              <p className="t-body" style={{ fontWeight: 620 }}>{c.title}</p>
              <p className="t-sm" style={{ color: 'var(--text-2)', marginTop: 3 }}>
                {c.artist} · {c.licence}
              </p>
              {c.descriptionUrl && (
                <a
                  href={c.descriptionUrl}
                  target="_blank"
                  rel="noopener nofollow"
                  className="t-xs liz-inline-link"
                  style={{ marginTop: 4, display: 'inline-flex' }}
                >
                  Original
                </a>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
