/**
 * Markdown, as the assistant writes it, rendered safely.
 *
 * The first version of this handled bold, inline code and one level of
 * bullets, and everything else arrived as raw punctuation: a table of
 * exchange rates came through as rows of pipes, a heading as a line
 * starting "##", a numbered list as a paragraph with numbers in it.
 * Models reach for exactly those shapes when an answer has structure,
 * so an answer with structure was the one that read worst.
 *
 * This covers what a model actually emits: headings, paragraphs with
 * line breaks, bold, italic, strikethrough, inline code, fenced code,
 * bullet and numbered lists (nested by indentation), task-style ticks,
 * block quotes, horizontal rules, pipe tables with alignment, and links.
 *
 * It still never sets innerHTML. Everything is built from text nodes, so
 * nothing the model writes can become markup; a link is only a link when
 * its target is http(s) or a path on this site, and anything else is
 * shown as the text it was.
 */
import type { ReactNode } from 'react'

/* ------------------------------------------------------------------ */
/* Inline                                                              */
/* ------------------------------------------------------------------ */

const SAFE_HREF = /^(https?:\/\/|\/(?!\/))/i

function safeHref(raw: string): string | null {
  const href = raw.trim().replace(/^<|>$/g, '')
  return SAFE_HREF.test(href) ? href : null
}

/**
 * One pass over a line, longest-match first.
 *
 * Order matters: code spans are taken before anything else so a `**` or
 * `_` inside backticks stays literal, and links before emphasis so an
 * underscore in a URL is not read as italics.
 */
const INLINE = new RegExp(
  [
    '(`+)([\\s\\S]*?[^`])\\1(?!`)', //            1,2  code span
    '\\[([^\\]]+)\\]\\(([^)\\s]+)(?:\\s+"[^"]*")?\\)', // 3,4  [text](href)
    '(https?:\\/\\/[^\\s<>()]+[^\\s<>().,;:!?\'"])', //  5    bare URL
    '\\*\\*([\\s\\S]+?)\\*\\*', //                 6    **bold**
    '__([\\s\\S]+?)__', //                          7    __bold__
    '~~([\\s\\S]+?)~~', //                          8    ~~strike~~
    '\\*(?!\\s)([^*]+?)\\*', //                     9    *italic*
  ].join('|'),
  'g',
)

function inline(text: string, key: string): ReactNode[] {
  const out: ReactNode[] = []
  let last = 0
  let i = 0
  let m: RegExpExecArray | null
  /* A fresh regex per call. Emphasis recurses into its own contents, and
     a shared global regex would have its lastIndex moved by the inner
     call — the outer loop then resumes from the wrong place and drops
     or repeats text. */
  const re = new RegExp(INLINE.source, 'g')

  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index))
    const k = `${key}-${i++}`

    if (m[2] != null) {
      out.push(<code key={k}>{m[2].trim()}</code>)
    } else if (m[3] != null) {
      const href = safeHref(m[4])
      out.push(
        href ? (
          <a key={k} href={href} {...(href.startsWith('/') ? {} : { target: '_blank', rel: 'noopener noreferrer' })}>
            {inline(m[3], k)}
          </a>
        ) : (
          m[0]
        ),
      )
    } else if (m[5] != null) {
      out.push(
        <a key={k} href={m[5]} target="_blank" rel="noopener noreferrer">
          {m[5].replace(/^https?:\/\/(www\.)?/, '')}
        </a>,
      )
    } else if (m[6] != null || m[7] != null) {
      out.push(<strong key={k}>{inline(m[6] ?? m[7], k)}</strong>)
    } else if (m[8] != null) {
      out.push(<del key={k}>{inline(m[8], k)}</del>)
    } else if (m[9] != null) {
      /* Single underscores are left alone: they are far likelier to be
         part of a name or an identifier than emphasis, and no lookbehind
         is used anywhere here because older Safari cannot parse one — a
         syntax error in this file would take the whole chat down. */
      out.push(<em key={k}>{inline(m[9], k)}</em>)
    }
    last = m.index + m[0].length
  }
  if (last < text.length) out.push(text.slice(last))
  return out
}

/** Lines joined with a real break, the way a chat reads them. */
function lines(parts: string[], key: string): ReactNode[] {
  const out: ReactNode[] = []
  parts.forEach((p, i) => {
    if (i) out.push(<br key={`${key}-br${i}`} />)
    out.push(...inline(p, `${key}-${i}`))
  })
  return out
}

/* ------------------------------------------------------------------ */
/* Blocks                                                              */
/* ------------------------------------------------------------------ */

const RE = {
  fence: /^\s*(```|~~~)\s*([\w+-]*)\s*$/,
  heading: /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/,
  rule: /^\s{0,3}([-*_])(\s*\1){2,}\s*$/,
  quote: /^\s{0,3}>\s?(.*)$/,
  bullet: /^(\s*)([-*+•])\s+(.*)$/,
  ordered: /^(\s*)(\d{1,3})[.)]\s+(.*)$/,
  tableSep: /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/,
}

const PIPE = '\u0000'
const isSep = (row: string | undefined) => row != null && row.includes('|') && RE.tableSep.test(row)

const cells = (row: string) =>
  row
    .trim()
    .replace(/\\\|/g, PIPE)
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((c) => c.trim().split(PIPE).join('|'))

type Item = { depth: number; ordered: boolean; start: number; text: string[] }

function renderList(items: Item[], key: string): ReactNode {
  /* Nesting by indentation: anything deeper than the first item's depth
     belongs to the item above it. */
  /* An item is a child only when it is indented past its parent's
     marker, as CommonMark has it — two spaces under a bullet, three
     under "1.". A model that indents its second item by a space is
     writing a sibling, not a sub-list. */
  const base = items[0].depth
  const nest = base + (items[0].ordered ? 3 : 2)
  const top: { item: Item; children: Item[] }[] = []
  for (const it of items) {
    if (it.depth >= nest && top.length) top[top.length - 1].children.push(it)
    else top.push({ item: it, children: [] })
  }

  const ordered = items[0].ordered
  const Tag = ordered ? 'ol' : 'ul'
  return (
    <Tag key={key} {...(ordered && items[0].start !== 1 ? { start: items[0].start } : {})}>
      {top.map(({ item, children }, i) => {
        const tick = /^\[([ xX])\]\s+/.exec(item.text[0])
        const first = tick ? item.text[0].slice(tick[0].length) : item.text[0]
        return (
          <li key={i} className={tick ? 'liz-md__task' : undefined}>
            {tick && (
              <span className="liz-md__tick" aria-hidden>
                {tick[1] === ' ' ? '○' : '✓'}
              </span>
            )}
            {lines([first, ...item.text.slice(1)], `${key}-${i}`)}
            {children.length > 0 && renderList(children, `${key}-${i}-sub`)}
          </li>
        )
      })}
    </Tag>
  )
}

export function Markdownish({ text }: { text: string }) {
  const src = text.replace(/\r\n?/g, '\n').split('\n')
  const blocks: ReactNode[] = []
  let k = 0
  let i = 0

  while (i < src.length) {
    const line = src[i]

    // Blank.
    if (!line.trim()) { i++; continue }

    // Fenced code.
    const fence = RE.fence.exec(line)
    if (fence) {
      const body: string[] = []
      i++
      while (i < src.length && !src[i].trim().startsWith(fence[1])) body.push(src[i++])
      i++
      blocks.push(
        <pre key={k++} className="liz-md__pre">
          <code>{body.join('\n')}</code>
        </pre>,
      )
      continue
    }

    // Heading. Scaled down: a chat bubble with an h1 in it shouts.
    const h = RE.heading.exec(line)
    if (h) {
      const level = Math.min(h[1].length + 2, 6)
      const Tag = `h${level}` as 'h3'
      blocks.push(<Tag key={k++} className="liz-md__h">{inline(h[2], `h${k}`)}</Tag>)
      i++
      continue
    }

    // Rule.
    if (RE.rule.test(line)) { blocks.push(<hr key={k++} />); i++; continue }

    // Table: a header row, then a separator row.
    if (line.includes('|') && isSep(src[i + 1])) {
      const head = cells(line)
      const align = cells(src[i + 1]).map((c) =>
        c.startsWith(':') && c.endsWith(':') ? 'center' : c.endsWith(':') ? 'right' : undefined,
      )
      const rows: string[][] = []
      i += 2
      while (i < src.length && src[i].includes('|') && src[i].trim()) rows.push(cells(src[i++]))

      /* A number reads right-aligned whatever the model asked for. */
      const numeric = head.map((_, c) =>
        rows.length > 0 &&
        rows.every((r) => !r[c] || /^[^\d\s]{0,4}\s?[-+]?[\d,]+(\.\d+)?\s?%?$/.test(r[c].replace(/\*\*/g, '').trim())),
      )

      blocks.push(
        <div key={k++} className="liz-md__table">
          <table>
            <thead>
              <tr>
                {head.map((c, j) => (
                  <th key={j} style={{ textAlign: align[j] ?? (numeric[j] ? 'right' : undefined) }}>
                    {inline(c, `th${k}-${j}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, ri) => (
                <tr key={ri}>
                  {head.map((_, j) => (
                    <td key={j} style={{ textAlign: align[j] ?? (numeric[j] ? 'right' : undefined) }}>
                      {inline(r[j] ?? '', `td${k}-${ri}-${j}`)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      )
      continue
    }

    // Quote.
    if (RE.quote.test(line)) {
      const body: string[] = []
      while (i < src.length && RE.quote.test(src[i])) body.push(RE.quote.exec(src[i++])![1])
      blocks.push(<blockquote key={k++}>{lines(body, `q${k}`)}</blockquote>)
      continue
    }

    // Lists: consecutive items, with wrapped continuation lines kept.
    if (RE.bullet.test(line) || RE.ordered.test(line)) {
      const items: Item[] = []
      while (i < src.length) {
        const b = RE.bullet.exec(src[i])
        const o = b ? null : RE.ordered.exec(src[i])
        if (b || o) {
          const mm = (b ?? o)!
          items.push({
            depth: mm[1].replace(/\t/g, '    ').length,
            ordered: !!o,
            start: o ? Number(o[2]) : 1,
            text: [mm[3]],
          })
          i++
          continue
        }
        // A non-blank, indented line continues the item above it.
        if (src[i].trim() && /^\s{2,}/.test(src[i]) && items.length) {
          items[items.length - 1].text.push(src[i].trim())
          i++
          continue
        }
        /* A blank line between items is a "loose" list, not the end of
           one: "1. …", blank, "2. …" is still one list of two. */
        if (!src[i].trim()) {
          let j = i
          while (j < src.length && !src[j].trim()) j++
          if (j < src.length && (RE.bullet.test(src[j]) || RE.ordered.test(src[j]))) { i = j; continue }
        }
        break
      }
      /* A bullet list and a numbered list side by side are two lists. */
      let start = 0
      for (let j = 1; j <= items.length; j++) {
        if (j === items.length || (items[j].depth === items[0].depth && items[j].ordered !== items[start].ordered)) {
          blocks.push(renderList(items.slice(start, j), `l${k++}`))
          start = j
        }
      }
      continue
    }

    // Paragraph: consecutive plain lines, kept as line breaks.
    const para: string[] = []
    while (
      i < src.length &&
      src[i].trim() &&
      !RE.fence.test(src[i]) &&
      !RE.heading.test(src[i]) &&
      !RE.rule.test(src[i]) &&
      !RE.quote.test(src[i]) &&
      !RE.bullet.test(src[i]) &&
      !RE.ordered.test(src[i]) &&
      !(src[i].includes('|') && isSep(src[i + 1]))
    ) {
      para.push(src[i++].trim())
    }
    if (para.length) blocks.push(<p key={k++}>{lines(para, `p${k}`)}</p>)
    else i++
  }

  return <div className="liz-md">{blocks}</div>
}
