/**
 * Just enough Markdown for a README: headings, paragraphs, lists, fenced
 * code, pipe tables, and inline code, bold, italics and links.
 *
 * It builds React elements, never HTML strings, so nothing in a file can
 * inject markup into the page. Anything it does not recognise is shown
 * as the text it is.
 */
import { Fragment, type ReactNode } from 'react'

function inline(text: string, key = 0): ReactNode[] {
  const out: ReactNode[] = []
  /* `code`, **bold**, *italic*, [text](url), bare https URLs. */
  const re = /(`[^`]+`)|(\*\*[^*]+\*\*)|(\*[^*\s][^*]*\*)|(\[[^\]]+\]\([^)\s]+\))|(https?:\/\/[^\s)<>]+[^\s)<>.,;:])/g
  let last = 0
  let m: RegExpExecArray | null
  let i = key
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index))
    const s = m[0]
    if (m[1]) out.push(<code key={i++}>{s.slice(1, -1)}</code>)
    else if (m[2]) out.push(<strong key={i++}>{inline(s.slice(2, -2), i * 100)}</strong>)
    else if (m[3]) out.push(<em key={i++}>{inline(s.slice(1, -1), i * 100)}</em>)
    else if (m[4]) {
      const [, label, href] = s.match(/^\[([^\]]+)\]\(([^)\s]+)\)$/) ?? []
      out.push(safeLink(href, label, i++))
    } else out.push(safeLink(s, s, i++))
    last = m.index + s.length
  }
  if (last < text.length) out.push(text.slice(last))
  return out
}

function safeLink(href: string, label: string, key: number): ReactNode {
  /* Only web links are followed; anything else stays text. */
  if (!/^https?:\/\//.test(href)) return <Fragment key={key}>{label}</Fragment>
  return <a key={key} href={href} target="_blank" rel="noopener noreferrer">{label}</a>
}

const cells = (line: string) => line.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim())

export function Markdown({ text }: { text: string }) {
  const lines = text.replace(/\r\n/g, '\n').split('\n')
  const blocks: ReactNode[] = []
  let i = 0
  let k = 0
  while (i < lines.length) {
    const line = lines[i]
    if (!line.trim()) { i++; continue }

    const fence = line.match(/^(```|~~~)/)
    if (fence) {
      const body: string[] = []
      i++
      while (i < lines.length && !lines[i].startsWith(fence[1])) body.push(lines[i++])
      i++
      blocks.push(<pre key={k++}><code>{body.join('\n')}</code></pre>)
      continue
    }

    const h = line.match(/^(#{1,6})\s+(.*)$/)
    if (h) {
      const level = Math.min(h[1].length + 1, 6)
      const Tag = `h${level}` as 'h2'
      blocks.push(<Tag key={k++}>{inline(h[2])}</Tag>)
      i++
      continue
    }

    if (line.trim().startsWith('|') && i + 1 < lines.length && /^\s*\|?\s*:?-{2,}/.test(lines[i + 1])) {
      const head = cells(line)
      i += 2
      const rows: string[][] = []
      while (i < lines.length && lines[i].trim().startsWith('|')) rows.push(cells(lines[i++]))
      blocks.push(
        <div className="rx-md-table" key={k++}>
          <table>
            <thead><tr>{head.map((c, j) => <th key={j}>{inline(c)}</th>)}</tr></thead>
            <tbody>{rows.map((r, j) => <tr key={j}>{r.map((c, n) => <td key={n}>{inline(c)}</td>)}</tr>)}</tbody>
          </table>
        </div>,
      )
      continue
    }

    if (/^\s*([-*]|\d+\.)\s+/.test(line)) {
      const ordered = /^\s*\d+\./.test(line)
      const items: string[] = []
      while (i < lines.length && lines[i].trim()) {
        if (/^\s*([-*]|\d+\.)\s+/.test(lines[i])) items.push(lines[i].replace(/^\s*([-*]|\d+\.)\s+/, ''))
        else items[items.length - 1] += ' ' + lines[i].trim()
        i++
      }
      const List = ordered ? 'ol' : 'ul'
      blocks.push(<List key={k++}>{items.map((t, j) => <li key={j}>{inline(t)}</li>)}</List>)
      continue
    }

    const para: string[] = []
    while (i < lines.length && lines[i].trim() && !/^(#{1,6}\s|```|~~~|\s*\|)/.test(lines[i]) && !/^\s*([-*]|\d+\.)\s+/.test(lines[i])) {
      para.push(lines[i++].trim())
    }
    if (!para.length) para.push(lines[i++])
    blocks.push(<p key={k++}>{inline(para.join(' '))}</p>)
  }
  return <div className="rx-md">{blocks}</div>
}
