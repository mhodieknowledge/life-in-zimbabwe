'use client'

import NextLink from 'next/link'
import { useRouter } from 'next/navigation'
import { forwardRef, type ComponentProps } from 'react'

/**
 * next/link, prefetching on intent rather than on sight.
 *
 * Next prefetches every link the moment it scrolls into view, and on
 * Cloudflare each prefetch is a Worker request out of the free plan's
 * 100,000 a day. A home page with thirty links on it was thirty
 * requests per visit before the reader had touched anything. Here a
 * link prefetches when the pointer reaches it, a finger lands on it or
 * it takes keyboard focus — a moment before the click, which is most of
 * the speed for a fraction of the requests.
 *
 * `prefetch` still works as on next/link when it is given explicitly.
 */
type Props = ComponentProps<typeof NextLink>

const Link = forwardRef<HTMLAnchorElement, Props>(function Link(
  { prefetch, onMouseEnter, onTouchStart, onFocus, ...props },
  ref,
) {
  const router = useRouter()
  if (prefetch !== undefined) {
    return <NextLink ref={ref} prefetch={prefetch} onMouseEnter={onMouseEnter} onTouchStart={onTouchStart} onFocus={onFocus} {...props} />
  }

  const href = typeof props.href === 'string' ? props.href : null
  const warm = () => {
    /* Same-site paths only; router.prefetch ignores repeats itself. */
    if (href && href.startsWith('/') && !href.startsWith('//')) router.prefetch(href)
  }

  return (
    <NextLink
      ref={ref}
      prefetch={false}
      onMouseEnter={(e) => {
        warm()
        onMouseEnter?.(e)
      }}
      onTouchStart={(e) => {
        warm()
        onTouchStart?.(e)
      }}
      onFocus={(e) => {
        warm()
        onFocus?.(e)
      }}
      {...props}
    />
  )
})

export default Link
