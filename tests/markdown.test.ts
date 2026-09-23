/**
 * The assistant's answers, rendered.
 *
 * Models answer with structure — a table of rates, a numbered list of
 * steps — and the renderer that drew only bold and bullets printed that
 * structure as rows of pipes and stray numerals. These check the shapes
 * a model actually emits, and the one property that matters more than
 * any of them: nothing the model writes becomes markup.
 */
import { describe, it, expect } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { Markdownish } from '../components/data/Markdownish'

const html = (text: string) => renderToStaticMarkup(createElement(Markdownish, { text }))

describe('markdown in an answer', () => {
  it('draws a pipe table as a table, with numbers aligned right', () => {
    const out = html('| Basis | Rate |\n|---|---|\n| Official | ZiG 26.69 |\n| Cash | ZiG 40.00 |')
    expect(out).toContain('<table>')
    expect(out).toContain('<th>Basis</th>')
    expect(out).toContain('<td style="text-align:right">ZiG 26.69</td>')
    expect(out).not.toContain('|')
  })

  it('reads headings, numbered lists and bullet lists', () => {
    const out = html('## Rates\n1. first\n2. second\n\n- a\n- b')
    expect(out).toMatch(/<h\d class="liz-md__h">Rates<\/h\d>/)
    expect(out).toContain('<ol><li>first</li><li>second</li></ol>')
    expect(out).toContain('<ul><li>a</li><li>b</li></ul>')
  })

  it('keeps a loose numbered list as one list', () => {
    /* "1. …", a blank line, "2. …" — how models space a long list. It
       used to come out as three one-item lists. */
    const out = html('1. one\n\n2. two\n\n3. three')
    expect(out.match(/<ol/g)).toHaveLength(1)
    expect(out.match(/<li>/g)).toHaveLength(3)
  })

  it('nests only what is indented past the marker', () => {
    expect(html('1. a\n   - sub\n2. b')).toContain('<li>a<ul><li>sub</li></ul></li><li>b</li>')
    // One space is a sloppy sibling, not a child.
    expect(html('1. a\n 2. b')).toContain('<li>a</li><li>b</li>')
  })

  it('renders bold, italic, code and links', () => {
    const out = html('**bold** and *soft* and `code` and [ZIMSTAT](https://zimstat.co.zw)')
    expect(out).toContain('<strong>bold</strong>')
    expect(out).toContain('<em>soft</em>')
    expect(out).toContain('<code>code</code>')
    expect(out).toContain('<a href="https://zimstat.co.zw" target="_blank" rel="noopener noreferrer">ZIMSTAT</a>')
  })

  it('never lets model output become markup', () => {
    const out = html('<script>alert(1)</script>\n<img src=x onerror=alert(1)>')
    expect(out).not.toContain('<script>')
    expect(out).not.toContain('<img')
    expect(out).toContain('&lt;script&gt;')
  })

  it('refuses a link that is not http(s) or a path on this site', () => {
    const out = html('[click](javascript:alert(1)) and [data](data:text/html,x)')
    expect(out).not.toContain('href="javascript')
    expect(out).not.toContain('href="data')
    expect(html('[rates](/data/currency)')).toContain('<a href="/data/currency">rates</a>')
  })

  it('leaves snake_case alone', () => {
    expect(html('the official_bid rate')).not.toContain('<em>')
  })
})
