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

function manifest(): Manifest {
  try {
    return JSON.parse(readFileSync(join(process.cwd(), 'public', 'research', 'manifest.json'), 'utf8'))
  } catch {
    /* Not published in this checkout (a dev server started without the
       publish step): an empty explorer says so rather than failing. */
    return { generatedAt: '', projects: [] }
  }
}

export default function ResearchPage() {
  return <Explorer manifest={manifest()} />
}
