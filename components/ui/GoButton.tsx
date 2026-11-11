import Form from 'next/form'
import type { ReactNode } from 'react'

/**
 * A button that goes to a URL, as a GET form rather than a link.
 *
 * For "this page with one more thing in the basket" and its kin. As
 * links, every product tile and every remove button pointed at a new
 * URL, and from each of those a crawler found sixty more: an endless
 * space of server renders that used up the Worker's daily allowance
 * (lib/crawl-guard.ts). Crawlers follow links; they do not submit
 * forms. A reader sees the same button, it still works with JavaScript
 * off, and with it on, Next navigates in place without a reload.
 */

function split(href: string): { action: string; fields: [string, string][] } {
  const url = new URL(href, 'http://local')
  return { action: url.pathname, fields: [...url.searchParams.entries()] }
}

function Fields({ fields }: { fields: [string, string][] }) {
  return fields.map(([name, value], i) => <input key={`${name}-${i}`} type="hidden" name={name} value={value} />)
}

export function GoButton({
  href,
  className,
  ariaLabel,
  children,
}: {
  href: string
  className?: string
  ariaLabel?: string
  children: ReactNode
}) {
  const { action, fields } = split(href)
  return (
    /* display: contents, so the button sits in the layout where the link did. */
    <Form action={action} scroll={false} prefetch={false} style={{ display: 'contents' }}>
      <Fields fields={fields} />
      <button type="submit" className={`liz-gobtn ${className ?? ''}`} aria-label={ariaLabel}>
        {children}
      </button>
    </Form>
  )
}

/**
 * The form half on its own, for a button that has to live inside
 * another form (forms cannot nest). Render this outside, and give the
 * button `form={id}`.
 */
export function GoForm({ id, href }: { id: string; href: string }) {
  const { action, fields } = split(href)
  return (
    <Form id={id} action={action} scroll={false} prefetch={false} hidden>
      <Fields fields={fields} />
    </Form>
  )
}
