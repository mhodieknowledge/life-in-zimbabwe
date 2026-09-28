'use client'

/**
 * A file explorer for published research: folders on the left, the
 * files of the open folder on the right, and any file opened in place —
 * tables as tables, code and text as text, figures as images — with a
 * download for each file and for the whole set.
 *
 * Where you are is kept in the address (?d=project/folder, or
 * ?p=project/path for an open file), so any view can be linked to and
 * the browser's back button walks back through it.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Markdown } from './markdown'

type Kind = 'table' | 'json' | 'text' | 'code' | 'image' | 'pdf' | 'file'
export type RFile = { path: string; size: number; kind: Kind; rows: number | null; sha256: string }
export type Project = {
  id: string
  title: string
  author?: string
  orcid?: string
  period?: string
  collected?: string
  summary?: string
  citation?: string
  folders?: Record<string, string>
  zipSize: number
  fileCount: number
  totalSize: number
  files: RFile[]
}
export type Manifest = { generatedAt: string; projects: Project[] }
type Loc = { project: string | null; dir: string; file: string | null }

const BASE = '/research/files'
const enc = (path: string) => path.split('/').map(encodeURIComponent).join('/')
const fileUrl = (p: Project, path: string) => `${BASE}/${encodeURIComponent(p.id)}/${enc(path)}`
const parentOf = (path: string) => (path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '')
const baseName = (path: string) => path.slice(path.lastIndexOf('/') + 1)
const extOf = (path: string) => (path.includes('.') ? path.slice(path.lastIndexOf('.') + 1).toLowerCase() : '')

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
function longDate(iso?: string) {
  const m = iso?.match(/^(\d{4})-(\d{2})-(\d{2})/)
  return m ? `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]} ${m[1]}` : ''
}

function size(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(bytes < 10 * 1024 ? 1 : 0)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

const LANG: Record<string, string> = {
  py: 'Python', mts: 'TypeScript', ts: 'TypeScript', mjs: 'JavaScript', js: 'JavaScript', css: 'CSS', sql: 'SQL',
  md: 'Markdown', txt: 'Text', csv: 'CSV table', tsv: 'TSV table', json: 'JSON', png: 'PNG image', jpg: 'JPEG image',
  jpeg: 'JPEG image', svg: 'SVG image', webp: 'WebP image', pdf: 'PDF',
}
const typeLabel = (path: string) => LANG[extOf(path)] ?? (extOf(path).toUpperCase() || 'File')

/* ------------------------------------------------------------------ */
/* Folder index                                                        */
/* ------------------------------------------------------------------ */
type Dir = { dirs: string[]; files: RFile[]; count: number; bytes: number }

function indexProject(p: Project) {
  const dirs = new Map<string, Dir>()
  const ensure = (d: string) => {
    let e = dirs.get(d)
    if (!e) dirs.set(d, (e = { dirs: [], files: [], count: 0, bytes: 0 }))
    return e
  }
  ensure('')
  for (const f of p.files) {
    const parts = f.path.split('/')
    let cur = ''
    ensure('').count++
    ensure('').bytes += f.size
    for (let i = 0; i < parts.length - 1; i++) {
      const next = cur ? `${cur}/${parts[i]}` : parts[i]
      const here = ensure(cur)
      if (!here.dirs.includes(next)) here.dirs.push(next)
      const d = ensure(next)
      d.count++
      d.bytes += f.size
      cur = next
    }
    ensure(cur).files.push(f)
  }
  /* Folders first, in a reading order: data before what is made from it. */
  const ORDER = ['data', 'sources', 'scripts', 'tables', 'figures', 'manuscript']
  const rank = (d: string) => {
    const i = ORDER.indexOf(baseName(d))
    return i < 0 ? ORDER.length : i
  }
  for (const d of dirs.values()) d.dirs.sort((a, b) => rank(a) - rank(b) || a.localeCompare(b))
  return dirs
}

/* ------------------------------------------------------------------ */
/* Address                                                             */
/* ------------------------------------------------------------------ */
function split(s: string): [string, string] {
  const i = s.indexOf('/')
  return i < 0 ? [s, ''] : [s.slice(0, i), s.slice(i + 1)]
}

function readAddress(m: Manifest): Loc {
  const single = m.projects.length === 1 ? m.projects[0].id : null
  const q = new URLSearchParams(window.location.search)
  const p = q.get('p')
  const d = q.get('d')
  if (p) {
    const [id, path] = split(p)
    const proj = m.projects.find((x) => x.id === id)
    if (proj?.files.some((f) => f.path === path)) return { project: id, dir: parentOf(path), file: path }
  }
  if (d) {
    const [id, path] = split(d)
    if (m.projects.some((x) => x.id === id)) return { project: id, dir: path, file: null }
  }
  return { project: single, dir: '', file: null }
}

function address(loc: Loc) {
  const q = new URLSearchParams()
  if (loc.project && loc.file) q.set('p', `${loc.project}/${loc.file}`)
  else if (loc.project && loc.dir) q.set('d', `${loc.project}/${loc.dir}`)
  const s = q.toString().replace(/%2F/g, '/')
  return `${window.location.pathname}${s ? `?${s}` : ''}`
}

/* ------------------------------------------------------------------ */
/* Icons (stroke, currentColor)                                        */
/* ------------------------------------------------------------------ */
function Icon({ d, size: s = 18 }: { d: string; size?: number }) {
  return (
    <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  )
}
const I = {
  folder: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
  table: 'M4 5h16v14H4zM4 10h16M4 15h16M10 5v14',
  code: 'M9 8l-4 4 4 4M15 8l4 4-4 4',
  doc: 'M7 3h7l5 5v13H7zM14 3v5h5M10 13h6M10 17h6',
  image: 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15 9.5a.5.5 0 1 0 0-1 .5.5 0 0 0 0 1',
  json: 'M9 4c-2 0-2 1.5-2 3v2c0 1.5-1 2.5-2 3 1 .5 2 1.5 2 3v2c0 1.5 0 3 2 3M15 4c2 0 2 1.5 2 3v2c0 1.5 1 2.5 2 3-1 .5-2 1.5-2 3v2c0 1.5 0 3-2 3',
  download: 'M12 4v11M7 10l5 5 5-5M5 20h14',
  open: 'M14 4h6v6M20 4l-9 9M18 14v5H5V6h5',
  link: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',
  back: 'M15 5l-7 7 7 7',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4',
  sun: 'M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4',
  moon: 'M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z',
  check: 'M5 12l5 5 9-10',
  chevron: 'M9 6l6 6-6 6',
}
const kindIcon = (k: Kind) => (k === 'table' ? I.table : k === 'code' ? I.code : k === 'image' ? I.image : k === 'json' ? I.json : I.doc)

/* ------------------------------------------------------------------ */
/* Small pieces                                                        */
/* ------------------------------------------------------------------ */
function useCopy(): [string | null, (key: string, text: string) => void] {
  const [done, setDone] = useState<string | null>(null)
  const copy = useCallback((key: string, text: string) => {
    const ok = () => {
      setDone(key)
      window.setTimeout(() => setDone((d) => (d === key ? null : d)), 1600)
    }
    try {
      navigator.clipboard.writeText(text).then(ok, () => window.prompt('Copy:', text))
    } catch {
      window.prompt('Copy:', text)
    }
  }, [])
  return [done, copy]
}

function ThemeToggle() {
  const [dark, setDark] = useState<boolean | null>(null)
  useEffect(() => {
    const a = document.documentElement.getAttribute('data-theme')
    setDark(a ? a === 'dark' : window.matchMedia('(prefers-color-scheme: dark)').matches)
  }, [])
  const flip = () => {
    const next = !dark
    document.documentElement.setAttribute('data-theme', next ? 'dark' : 'light')
    try {
      localStorage.setItem('liz-theme', next ? 'dark' : 'light')
    } catch {
      /* storage blocked: the choice lasts for this page only */
    }
    setDark(next)
  }
  return (
    <button type="button" className="rx-icon-btn" onClick={flip} aria-label={dark ? 'Use light theme' : 'Use dark theme'}>
      <Icon d={dark ? I.sun : I.moon} />
    </button>
  )
}

/* ------------------------------------------------------------------ */
/* Previews                                                            */
/* ------------------------------------------------------------------ */
function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') { cell += '"'; i++ } else quoted = false
      } else cell += c
    } else if (c === '"') quoted = true
    else if (c === ',') { row.push(cell); cell = '' }
    else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = '' }
    else if (c !== '\r') cell += c
  }
  if (cell || row.length) { row.push(cell); rows.push(row) }
  return rows
}

const PAGE = 100

function CsvView({ text }: { text: string }) {
  const rows = useMemo(() => parseCsv(text), [text])
  const [shown, setShown] = useState(PAGE)
  if (!rows.length) return <p className="rx-note">This table is empty.</p>
  const [head, ...body] = rows
  const numeric = head.map((_, j) => {
    const vals = body.slice(0, 200).map((r) => r[j]).filter((v) => v !== undefined && v !== '')
    return vals.length > 0 && vals.every((v) => /^-?\d[\d,]*(\.\d+)?(e-?\d+)?$/i.test(v))
  })
  return (
    <>
      <div className="rx-csv" tabIndex={0} role="region" aria-label="Table preview">
        <table>
          <thead>
            <tr>
              <th className="rx-rn" aria-label="Row" />
              {head.map((h, j) => <th key={j} className={numeric[j] ? 'rx-num' : undefined}>{h}</th>)}
            </tr>
          </thead>
          <tbody>
            {body.slice(0, shown).map((r, i) => (
              <tr key={i}>
                <td className="rx-rn">{i + 1}</td>
                {head.map((_, j) => (
                  <td key={j} className={numeric[j] ? 'rx-num' : undefined} title={r[j] && r[j].length > 32 ? r[j] : undefined}>{r[j]}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="rx-more">
        <span>{Math.min(shown, body.length).toLocaleString('en')} of {body.length.toLocaleString('en')} rows · {head.length} columns</span>
        {shown < body.length && (
          <span className="rx-more-btns">
            <button type="button" className="rx-btn" onClick={() => setShown((s) => s + PAGE * 5)}>Show {Math.min(PAGE * 5, body.length - shown).toLocaleString('en')} more</button>
            {body.length - shown > PAGE * 5 && body.length <= 5000 && (
              <button type="button" className="rx-btn rx-btn-quiet" onClick={() => setShown(body.length)}>Show all</button>
            )}
          </span>
        )}
      </div>
    </>
  )
}

const MAX_TEXT = 400_000

function CodeView({ text }: { text: string }) {
  const cut = text.length > MAX_TEXT
  const lines = (cut ? text.slice(0, MAX_TEXT) : text).replace(/\n$/, '').split('\n')
  return (
    <>
      <pre className="rx-code" tabIndex={0}>
        {lines.map((l, i) => <span key={i} className="rx-ln" data-n={i + 1}>{l || ' '}{'\n'}</span>)}
      </pre>
      {cut && <p className="rx-note">Showing the first {size(MAX_TEXT)}. Download the file for the rest.</p>}
    </>
  )
}

function JsonView({ text }: { text: string }) {
  const pretty = useMemo(() => {
    if (text.length > MAX_TEXT) return text
    try {
      return JSON.stringify(JSON.parse(text), null, 2)
    } catch {
      return text
    }
  }, [text])
  return <CodeView text={pretty} />
}

function MarkdownView({ text }: { text: string }) {
  const [source, setSource] = useState(false)
  return (
    <>
      <div className="rx-seg" role="group" aria-label="View">
        <button type="button" aria-pressed={!source} onClick={() => setSource(false)}>Formatted</button>
        <button type="button" aria-pressed={source} onClick={() => setSource(true)}>Source</button>
      </div>
      {source ? <CodeView text={text} /> : <div className="rx-doc"><Markdown text={text} /></div>}
    </>
  )
}

function useText(url: string | null) {
  const [state, setState] = useState<{ url: string | null; text: string | null; error: string | null }>({ url: null, text: null, error: null })
  useEffect(() => {
    if (!url) return
    const ctl = new AbortController()
    setState({ url, text: null, error: null })
    fetch(url, { signal: ctl.signal })
      .then((r) => (r.ok ? r.text() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((text) => setState({ url, text, error: null }))
      .catch((e) => { if (!ctl.signal.aborted) setState({ url, text: null, error: String(e.message ?? e) }) })
    return () => ctl.abort()
  }, [url])
  return state.url === url ? state : { url, text: null, error: null }
}

function Preview({ project, file, onBack, backLabel }: { project: Project; file: RFile; onBack: () => void; backLabel: string }) {
  const url = fileUrl(project, file.path)
  const textual = file.kind === 'table' || file.kind === 'json' || file.kind === 'text' || file.kind === 'code'
  const { text, error } = useText(textual ? url : null)
  const [copied, copy] = useCopy()
  const ext = extOf(file.path)

  let body: ReactNode
  if (file.kind === 'image') {
    // eslint-disable-next-line @next/next/no-img-element
    body = <div className="rx-img"><img src={url} alt={baseName(file.path)} /></div>
  } else if (file.kind === 'pdf') {
    body = <p className="rx-note">PDFs open in a new tab. <a href={url} target="_blank" rel="noopener">Open {baseName(file.path)}</a></p>
  } else if (!textual) {
    body = <p className="rx-note">No preview for this kind of file. Download it to open it.</p>
  } else if (error) {
    body = <p className="rx-note">The file could not be loaded ({error}). <a href={url}>Try the file directly.</a></p>
  } else if (text === null) {
    body = <div className="rx-loading" aria-live="polite">Loading {size(file.size)}…</div>
  } else if (file.kind === 'table') {
    body = <CsvView text={text} />
  } else if (file.kind === 'json') {
    body = <JsonView text={text} />
  } else if (ext === 'md') {
    body = <MarkdownView text={text} />
  } else {
    body = <CodeView text={text} />
  }

  const link = typeof window === 'undefined' ? '' : `${window.location.origin}${window.location.pathname}?p=${project.id}/${file.path}`
  return (
    <div className="rx-preview">
      <div className="rx-pv-head">
        <button type="button" className="rx-back" onClick={onBack}><Icon d={I.back} size={16} /> {backLabel}</button>
        <h2 className="rx-pv-title">{baseName(file.path)}</h2>
        <p className="rx-pv-meta">
          <span>{typeLabel(file.path)}</span>
          <span>{size(file.size)}</span>
          {file.rows != null && <span>{file.rows.toLocaleString('en')} rows</span>}
          <span title="First 16 hex digits of the file's SHA-256 hash">SHA-256 {file.sha256}</span>
        </p>
        <div className="rx-pv-actions">
          <a className="rx-btn rx-btn-primary" href={url} download={baseName(file.path)}><Icon d={I.download} size={16} /> Download</a>
          <a className="rx-btn" href={url} target="_blank" rel="noopener"><Icon d={I.open} size={16} /> Open raw</a>
          <button type="button" className="rx-btn" onClick={() => copy('link', link)}>
            <Icon d={copied === 'link' ? I.check : I.link} size={16} /> {copied === 'link' ? 'Link copied' : 'Copy link'}
          </button>
        </div>
      </div>
      <div className="rx-pv-body">{body}</div>
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Lists                                                               */
/* ------------------------------------------------------------------ */
function FileRow({ project, file, showPath, onOpen }: { project: Project; file: RFile; showPath?: boolean; onOpen: () => void }) {
  return (
    <li className="rx-item">
      <button type="button" className="rx-row" onClick={onOpen}>
        <span className="rx-name">
          <span className={`rx-ico rx-ico-${file.kind}`}><Icon d={kindIcon(file.kind)} /></span>
          <span className="rx-name-text">
            {baseName(file.path)}
            {showPath && parentOf(file.path) && <span className="rx-path">{parentOf(file.path)}/</span>}
          </span>
        </span>
        <span className="rx-col rx-type">{typeLabel(file.path)}</span>
        <span className="rx-col rx-rows">{file.rows != null ? `${file.rows.toLocaleString('en')} rows` : ''}</span>
        <span className="rx-col rx-size">{size(file.size)}</span>
      </button>
      <a className="rx-dl" href={fileUrl(project, file.path)} download={baseName(file.path)} aria-label={`Download ${baseName(file.path)}`} title="Download">
        <Icon d={I.download} size={17} />
      </a>
    </li>
  )
}

function ListHead() {
  return (
    <div className="rx-listhead" aria-hidden="true">
      <span>Name</span>
      <span className="rx-col rx-type">Type</span>
      <span className="rx-col rx-rows">Rows</span>
      <span className="rx-col rx-size">Size</span>
      <span />
    </div>
  )
}

/** Scroll an element to just below the sticky top bar. */
const HEADER = 64
function reveal(el: HTMLElement | null) {
  if (el) window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - HEADER })
}

/* ------------------------------------------------------------------ */
/* The explorer                                                        */
/* ------------------------------------------------------------------ */
export function Explorer({ manifest }: { manifest: Manifest }) {
  const single = manifest.projects.length === 1 ? manifest.projects[0].id : null
  const [loc, setLoc] = useState<Loc>({ project: single, dir: '', file: null })
  const [query, setQuery] = useState('')
  const [copied, copy] = useCopy()
  const paneRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const first = readAddress(manifest)
    setLoc(first)
    /* A link to a folder or file lands on it, not on the page header. */
    if (first.file || first.dir) requestAnimationFrame(() => reveal(paneRef.current))
    const onPop = () => setLoc(readAddress(manifest))
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [manifest])

  const go = useCallback((next: Loc) => {
    setLoc(next)
    setQuery('')
    window.history.pushState(null, '', address(next))
    const top = paneRef.current?.getBoundingClientRect().top
    if (top != null && top < HEADER) reveal(paneRef.current)
  }, [])

  const project = manifest.projects.find((p) => p.id === loc.project) ?? null
  const dirs = useMemo(() => (project ? indexProject(project) : null), [project])
  const file = project && loc.file ? project.files.find((f) => f.path === loc.file) ?? null : null

  useEffect(() => {
    if (!file) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') go({ ...loc, file: null }) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [file, loc, go])

  const home = () => go({ project: single, dir: '', file: null })

  return (
    <div className="rx">
      <header className="rx-top">
        <button type="button" className="rx-brand" onClick={home}>
          <span className="rx-logo">ZiM<b>INDEX</b></span>
          <span className="rx-brand-sub">Research data</span>
        </button>
        <nav className="rx-topnav">
          <a href="https://www.zimindex.co.zw" className="rx-toplink">zimindex.co.zw</a>
          <ThemeToggle />
        </nav>
      </header>

      <main id="main" className="rx-main">
        {!project && (
          <section className="rx-head">
            <h1>Research data</h1>
            {manifest.projects.length === 0 ? (
              <p className="rx-summary">Nothing has been published yet.</p>
            ) : (
              <ul className="rx-projects">
                {manifest.projects.map((p) => (
                  <li key={p.id}>
                    <button type="button" className="rx-project" onClick={() => go({ project: p.id, dir: '', file: null })}>
                      <span className="rx-project-title">{p.title}</span>
                      <span className="rx-project-meta">{[p.author, p.period, `${p.fileCount} files`].filter(Boolean).join(' · ')}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        {project && dirs && (
          <>
            <section className="rx-head">
              <p className="rx-eyebrow">Research paper · data and code</p>
              <h1>{project.title}</h1>
              <p className="rx-meta">
                {project.author && <span>{project.author}</span>}
                {project.orcid && <a href={project.orcid} target="_blank" rel="noopener noreferrer">ORCID</a>}
                {project.period && <span>{project.period}</span>}
                {project.collected && <span>Collected {longDate(project.collected)}</span>}
              </p>
              {project.summary && <p className="rx-summary">{project.summary}</p>}
              <div className="rx-actions">
                <a className="rx-btn rx-btn-primary rx-btn-lg" href={`${BASE}/${encodeURIComponent(project.id)}.zip`} download={`${project.id}.zip`}>
                  <Icon d={I.download} size={17} /> Download all <span className="rx-btn-sub">.zip · {size(project.zipSize)}</span>
                </a>
                <span className="rx-stat">{project.fileCount} files · {size(project.totalSize)}</span>
              </div>
              {project.citation && (
                <div className="rx-cite">
                  <span className="rx-cite-label">Cite as</span>
                  <p>{project.citation}</p>
                  <button type="button" className="rx-icon-btn" onClick={() => copy('cite', project.citation!)} aria-label="Copy citation" title="Copy citation">
                    <Icon d={copied === 'cite' ? I.check : I.link} size={16} />
                  </button>
                </div>
              )}
            </section>

            <section className="rx-box" aria-label="Files">
              <aside className="rx-tree" aria-label="Folders">
                <Tree project={project} dirs={dirs} loc={loc} go={go} />
              </aside>
              <div className="rx-pane" ref={paneRef}>
                <div className="rx-bar">
                  <nav className="rx-crumbs" aria-label="You are in">
                    <button type="button" onClick={() => go({ project: project.id, dir: '', file: null })}>{project.id}</button>
                    {loc.dir.split('/').filter(Boolean).map((part, i, all) => {
                      const d = all.slice(0, i + 1).join('/')
                      return (
                        <span key={d} className="rx-crumb">
                          <Icon d={I.chevron} size={14} />
                          <button type="button" onClick={() => go({ project: project.id, dir: d, file: null })}>{part}</button>
                        </span>
                      )
                    })}
                    {file && (
                      <span className="rx-crumb rx-crumb-file">
                        <Icon d={I.chevron} size={14} />
                        <span>{baseName(file.path)}</span>
                      </span>
                    )}
                  </nav>
                  <label className="rx-search">
                    <Icon d={I.search} size={16} />
                    <input
                      type="search"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      placeholder="Search files"
                      aria-label="Search files"
                    />
                  </label>
                </div>

                {query.trim() ? (
                  <Search project={project} query={query} open={(f) => go({ project: project.id, dir: parentOf(f.path), file: f.path })} />
                ) : file ? (
                  <Preview
                    key={file.path}
                    project={project}
                    file={file}
                    backLabel={loc.dir ? baseName(loc.dir) : project.id}
                    onBack={() => go({ ...loc, file: null })}
                  />
                ) : (
                  <Listing project={project} dirs={dirs} dir={loc.dir} go={go} />
                )}
              </div>
            </section>
          </>
        )}
      </main>

      <footer className="rx-foot">
        <p>
          Files are published exactly as used in the analysis; each lists the start of its SHA-256 hash.
          {manifest.generatedAt && <> Updated {longDate(manifest.generatedAt)}.</>}
        </p>
        <p><a href="https://www.zimindex.co.zw">ZiMINDEX</a> · prices and data for everyday life in Zimbabwe</p>
      </footer>
    </div>
  )
}

function Tree({ project, dirs, loc, go }: { project: Project; dirs: Map<string, Dir>; loc: Loc; go: (l: Loc) => void }) {
  const walk = (d: string, depth: number): ReactNode =>
    (dirs.get(d)?.dirs ?? []).map((sub) => (
      <li key={sub}>
        <button
          type="button"
          className="rx-tree-item"
          aria-current={loc.dir === sub ? 'true' : undefined}
          style={{ paddingLeft: 10 + depth * 14 }}
          onClick={() => go({ project: project.id, dir: sub, file: null })}
        >
          <Icon d={I.folder} size={16} />
          <span className="rx-tree-name">{baseName(sub)}</span>
          <span className="rx-tree-count">{dirs.get(sub)?.count}</span>
        </button>
        {(loc.dir === sub || loc.dir.startsWith(`${sub}/`)) && (dirs.get(sub)?.dirs.length ?? 0) > 0 && <ul>{walk(sub, depth + 1)}</ul>}
      </li>
    ))
  return (
    <ul className="rx-tree-list">
      <li>
        <button type="button" className="rx-tree-item rx-tree-root" aria-current={loc.dir === '' ? 'true' : undefined}
          onClick={() => go({ project: project.id, dir: '', file: null })}>
          <Icon d={I.folder} size={16} />
          <span className="rx-tree-name">{project.id}</span>
          <span className="rx-tree-count">{project.fileCount}</span>
        </button>
        <ul>{walk('', 1)}</ul>
      </li>
    </ul>
  )
}

function Listing({ project, dirs, dir, go }: { project: Project; dirs: Map<string, Dir>; dir: string; go: (l: Loc) => void }) {
  const here = dirs.get(dir)
  const readme = dir === '' ? project.files.find((f) => f.path.toLowerCase() === 'readme.md') : undefined
  const { text: readmeText } = useText(readme ? fileUrl(project, readme.path) : null)
  if (!here) return <p className="rx-note">This folder does not exist.</p>
  const note = dir && project.folders?.[dir]
  return (
    <>
      {note && <p className="rx-folder-note">{note}</p>}
      <ListHead />
      <ul className="rx-list">
        {here.dirs.map((d) => (
          <li key={d} className="rx-item">
            <button type="button" className="rx-row" onClick={() => go({ project: project.id, dir: d, file: null })}>
              <span className="rx-name">
                <span className="rx-ico rx-ico-folder"><Icon d={I.folder} /></span>
                <span className="rx-name-text">
                  {baseName(d)}
                  {project.folders?.[d] && <span className="rx-desc">{project.folders[d]}</span>}
                </span>
              </span>
              <span className="rx-col rx-type">Folder</span>
              <span className="rx-col rx-rows">{dirs.get(d)?.count} files</span>
              <span className="rx-col rx-size">{size(dirs.get(d)?.bytes ?? 0)}</span>
            </button>
            <span className="rx-dl rx-dl-none" />
          </li>
        ))}
        {here.files.map((f) => (
          <FileRow key={f.path} project={project} file={f} onOpen={() => go({ project: project.id, dir, file: f.path })} />
        ))}
      </ul>
      {readme && readmeText && (
        <article className="rx-readme">
          <h2 className="rx-readme-title"><Icon d={I.doc} size={16} /> {readme.path}</h2>
          <div className="rx-doc"><Markdown text={readmeText} /></div>
        </article>
      )}
    </>
  )
}

function Search({ project, query, open }: { project: Project; query: string; open: (f: RFile) => void }) {
  const q = query.trim().toLowerCase()
  const hits = project.files.filter((f) => f.path.toLowerCase().includes(q))
  return (
    <>
      <p className="rx-folder-note">{hits.length ? `${hits.length} file${hits.length === 1 ? '' : 's'} matching “${query.trim()}”` : `No file matches “${query.trim()}”.`}</p>
      {hits.length > 0 && (
        <>
          <ListHead />
          <ul className="rx-list">
            {hits.map((f) => <FileRow key={f.path} project={project} file={f} showPath onOpen={() => open(f)} />)}
          </ul>
        </>
      )}
    </>
  )
}
