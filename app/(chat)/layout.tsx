import { TopAppBar } from '@/components/shell/AppShell'

/**
 * The chat is an activity, not a page.
 *
 * Under the site layout it scrolled like a document: the thread, then
 * the composer, then a footer of links under it — so the one control
 * that matters could scroll away, and a reader three questions in was
 * looking at "Contribute a price" instead of the box they type into.
 *
 * Here the viewport is the frame. The bar stays at the top, the thread
 * scrolls inside what is left, and the composer is pinned to the bottom
 * edge, the way every messaging app a reader already uses is laid out.
 */
export default function ChatLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="liz-chatframe">
      <TopAppBar />
      <main id="main" className="liz-chatframe__main">
        {children}
      </main>
    </div>
  )
}
