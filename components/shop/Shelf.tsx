'use client'

/**
 * The basket picker's search box and its endless shelf.
 *
 * The search was a plain form: it only did anything when submitted, so
 * clearing the box left the old results on screen with nothing in it.
 * Now it searches as you type, and an empty box is the opening shelf
 * again. The form is still a form, so Enter and a browser without
 * JavaScript work as before.
 *
 * A search navigates, and the page is rebuilt from the address, so any
 * box ticked since the page loaded is written into the address first;
 * otherwise searching for rice would untick the sugar.
 */
import { useEffect, useRef, useState, useTransition } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { Icon } from '@/components/ui/Icon'
import { ProductPick } from './ProductTile'

export const SHELF_FORM = 'liz-shelf-form'

/** Every product in the basket right now: the ticked boxes and the ones carried out of sight. */
function basketNow(): string[] | null {
  const form = document.getElementById(SHELF_FORM)
  if (!(form instanceof HTMLFormElement)) return null
  const ids = [...form.querySelectorAll<HTMLInputElement>('input[name="foodItems"]')]
    .filter((i) => i.type === 'hidden' || i.checked)
    .map((i) => i.value)
  return [...new Set(ids)]
}

export function ShelfSearch({ initial }: { initial: string }) {
  const router = useRouter()
  const pathname = usePathname()
  const params = useSearchParams()
  const [value, setValue] = useState(initial)
  const [pending, start] = useTransition()
  const first = useRef(true)

  function go(raw: string) {
    const q = raw.trim()
    const next = new URLSearchParams(params.toString())
    const basket = basketNow()
    if (basket && (basket.length > 0 || next.has('foodItems'))) next.set('foodItems', basket.join(','))
    if (q) next.set('q', q)
    else next.delete('q')
    if (next.toString() === params.toString()) return
    start(() => router.replace(`${pathname}?${next.toString()}`, { scroll: false }))
  }

  /* As you type, a moment after the last key. One letter matches half
     the shop, so a search waits for two; an empty box goes at once. */
  useEffect(() => {
    if (first.current) {
      first.current = false
      return
    }
    const q = value.trim()
    if (q.length === 1) return
    const t = setTimeout(() => go(value), q ? 350 : 0)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value])

  return (
    <div className="liz-shelfsearch">
      <Icon name={pending ? 'refresh' : 'search'} size={18} className={pending ? 'liz-spin-icon' : ''} />
      <input
        className="liz-input"
        type="search"
        name="q"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder="Search the shelf"
        aria-label="Search the shelf"
        autoComplete="off"
      />
      {value && (
        <button type="button" className="liz-shelfsearch__clear" aria-label="Clear search" onClick={() => setValue('')}>
          <Icon name="close" size={18} />
        </button>
      )}
      <button
        type="submit"
        className="liz-shelfsearch__go"
        aria-label="Search"
        onClick={(e) => {
          e.preventDefault()
          go(value)
        }}
      >
        <Icon name="search" size={18} />
      </button>
    </div>
  )
}

type Pick = { itemId: string; name: string; pack: string; perUnit: string | null; price: number | null }

/**
 * The rest of the shelf, a page at a time as the reader nears the end.
 *
 * The first page is rendered on the server; this carries on from there.
 * It also carries the chosen products that are not on screen, as hidden
 * fields, until the scroll reaches them and they become ticked boxes, so
 * a product is never both.
 */
export function ShelfMore({
  query,
  start,
  more: initialMore,
  chosen,
  offscreen,
  pageSize = 24,
}: {
  query: string
  start: number
  more: boolean
  chosen: string[]
  offscreen: string[]
  pageSize?: number
}) {
  const [items, setItems] = useState<Pick[]>([])
  const [more, setMore] = useState(initialMore)
  const [loading, setLoading] = useState(false)
  const [failed, setFailed] = useState(false)
  const sentinel = useRef<HTMLDivElement>(null)
  const busy = useRef(false)

  async function load() {
    if (busy.current || !more) return
    busy.current = true
    setLoading(true)
    setFailed(false)
    try {
      const q = new URLSearchParams({ offset: String(start + items.length), limit: String(pageSize) })
      if (query) q.set('q', query)
      const res = await fetch(`/api/shelf?${q.toString()}`)
      if (!res.ok) throw new Error(String(res.status))
      const page = (await res.json()) as { items: Pick[]; more: boolean }
      setItems((prev) => {
        const seen = new Set(prev.map((p) => p.itemId))
        return [...prev, ...page.items.filter((p) => !seen.has(p.itemId))]
      })
      setMore(page.more)
    } catch {
      setFailed(true)
    } finally {
      busy.current = false
      setLoading(false)
    }
  }

  /* Starts loading a screen before the end, so the next page is usually
     there by the time the reader is. */
  useEffect(() => {
    const el = sentinel.current
    if (!el || !more || failed || typeof IntersectionObserver === 'undefined') return
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) void load()
    }, { rootMargin: '600px 0px' })
    io.observe(el)
    return () => io.disconnect()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [more, failed, items.length])

  const loaded = new Set(items.map((i) => i.itemId))

  return (
    <>
      {offscreen.filter((id) => !loaded.has(id)).map((id) => (
        <input key={`carried-${id}`} type="hidden" name="foodItems" value={id} />
      ))}

      {items.map((i) => (
        <ProductPick
          key={i.itemId}
          name={i.name}
          pack={i.pack}
          perUnit={i.perUnit}
          price={i.price}
          inputName="foodItems"
          value={i.itemId}
          checked={chosen.includes(i.itemId)}
        />
      ))}

      {(more || loading) && (
        <div ref={sentinel} className="liz-picks__more" aria-live="polite">
          {loading ? (
            <span className="liz-picks__loading">
              <Icon name="refresh" size={18} className="liz-spin-icon" />
              Loading more
            </span>
          ) : (
            <button type="button" className="liz-picks__btn" onClick={() => void load()}>
              {failed ? 'Try again' : 'Show more'}
            </button>
          )}
        </div>
      )}
    </>
  )
}
