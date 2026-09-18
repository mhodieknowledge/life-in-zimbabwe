/**
 * Minimal, safe renderer for the small markdown subset the assistant emits:
 * bold, inline code, bullet lists and paragraphs.
 *
 * We render from parsed text nodes rather than setting innerHTML, so model
 * output can never inject markup.
 */
function inline(text: string, keyPrefix: string) {
  const parts: React.ReactNode[] = []
  const re = /(\*\*[^*]+\*\*|`[^`]+`)/g
  let last = 0
  let m: RegExpExecArray | null
  let i = 0

  while ((m = re.exec(text))) {
    if (m.index > last) parts.push(text.slice(last, m.index))
    const token = m[0]
    if (token.startsWith('**')) {
      parts.push(<strong key={`${keyPrefix}-b${i++}`}>{token.slice(2, -2)}</strong>)
    } else {
      parts.push(
        <code key={`${keyPrefix}-c${i++}`} className="text-[0.9em]" style={{ background: 'var(--rule)', padding: '0.1em 0.3em' }}>
          {token.slice(1, -1)}
        </code>,
      )
    }
    last = m.index + token.length
  }
  if (last < text.length) parts.push(text.slice(last))
  return parts
}

export function Markdownish({ text }: { text: string }) {
  const blocks: React.ReactNode[] = []
  const lines = text.split('\n')
  let list: string[] = []
  let key = 0

  const flushList = () => {
    if (!list.length) return
    blocks.push(
      <ul key={`ul${key++}`} className="my-3 list-disc space-y-1 pl-5">
        {list.map((li, i) => <li key={i}>{inline(li, `li${i}`)}</li>)}
      </ul>,
    )
    list = []
  }

  for (const raw of lines) {
    const line = raw.trimEnd()
    if (/^[-*]\s+/.test(line)) {
      list.push(line.replace(/^[-*]\s+/, ''))
      continue
    }
    flushList()
    if (!line.trim()) continue
    blocks.push(
      <p key={`p${key++}`} className="my-3 text-[16px] leading-relaxed first:mt-0">
        {inline(line, `p${key}`)}
      </p>,
    )
  }
  flushList()

  return <div>{blocks}</div>
}
