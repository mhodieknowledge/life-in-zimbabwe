/**
 * The research data site: research.zimindex.co.zw (and /research here).
 *
 * Every file behind a published paper, to open in the browser or
 * download. The files and the manifest listing them are copied into
 * public/research/ by scripts/research-publish.mjs before each build, so
 * the page is static and the files are served as they are, byte for byte.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Metadata } from 'next'
import { getCloudflareContext } from '@opennextjs/cloudflare'
import { SHARE_IMAGE } from '@/lib/site-url'
import { Explorer, type Manifest } from './explorer'
import './research.css'

export const dynamic = 'force-static'

const RESEARCH_URL = 'https://research.zimindex.co.zw'

export const metadata: Metadata = {
  title: 'Research data',
  description: 'The data, code, tables and figures behind ZiMINDEX research papers, to open in the browser or download.',
  alternates: { canonical: RESEARCH_URL },
  openGraph: {
    url: RESEARCH_URL,
    title: 'ZiMINDEX research data',
    description: 'The data, code, tables and figures behind ZiMINDEX research papers.',
    images: [SHARE_IMAGE],
  },
}

const EMPTY: Manifest = { generatedAt: '', projects: [] }

/* The binding wrangler.jsonc gives the Worker for its static assets. */
interface Assets {
  fetch(url: string): Promise<Response>
}

/**
 * The manifest is read from disk while building. On Cloudflare the page
 * is also re-rendered on the Worker whenever the collectors mark every
 * page stale (scripts/refresh-site.sh), and a Worker has no disk: the
 * read failed, the explorer rendered empty ("Nothing has been published
 * yet") and that copy was cached. There, the same file is read from the
 * Worker's static assets, where public/research/manifest.json is served.
 */
async function manifest(): Promise<Manifest> {
  try {
    return JSON.parse(readFileSync(join(process.cwd(), 'public', 'research', 'manifest.json'), 'utf8'))
  } catch {
    /* No file on disk: on the Worker, or a dev server started without the publish step. */
  }
  try {
    const { env } = await getCloudflareContext({ async: true })
    const assets = (env as Record<string, unknown>).ASSETS as Assets | undefined
    if (assets) {
      const res = await assets.fetch('https://assets.invalid/research/manifest.json')
      if (res.ok) return (await res.json()) as Manifest
      console.error(`[research] manifest.json from static assets: HTTP ${res.status}`)
    }
  } catch {
    /* Not on Cloudflare: an empty explorer says so rather than failing. */
  }
  return EMPTY
}

export default async function ResearchPage() {
  return <Explorer manifest={await manifest()} />
}
