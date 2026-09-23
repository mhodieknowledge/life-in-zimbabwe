import { Icon } from '@/components/ui'

/**
 * The query bar, lifted out of the foot of the page.
 *
 * It sat below everything else, which said the asking was an
 * afterthought — you were meant to read the dashboard and, if none of
 * it answered your question, scroll to the bottom and type. Putting it
 * directly under the banner says the opposite, and says it before the
 * reader has decided which of the cards below is theirs.
 *
 * It overlaps the banner's lower edge, which is what gives it the
 * elevation: the card lifts off the photograph rather than sitting in
 * the first row of a grid.
 *
 * A plain GET to /ask, so it works with no JavaScript.
 */
export function AskBar() {
  return (
    <div className="page liz-askwrap">
      <form method="get" action="/ask" className="liz-ask" role="search">
        <label className="liz-ask__label" htmlFor="liz-ask-input">
          Ask Life in Zim
        </label>
        <div className="liz-ask__field">
          <Icon name="search" size={20} aria-hidden />
          <input
            id="liz-ask-input"
            type="search"
            name="q"
            maxLength={500}
            autoComplete="off"
            placeholder="What is bread costing now?"
          />
          <button type="submit" className="liz-ask__go">
            <Icon name="auto_awesome" size={17} aria-hidden />
            <span>Ask</span>
          </button>
        </div>
      </form>
    </div>
  )
}
