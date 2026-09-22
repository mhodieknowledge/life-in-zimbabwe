import { TENURES } from '@/lib/calc/budget'
import { Button, Icon } from '@/components/ui'

/**
 * Somewhere to begin, on the front page.
 *
 * The homepage had eleven sections and not one of them let a visitor
 * start. There was a demonstration budget you could switch between four
 * cities, a rail of scenario cards, and a row of intent cards — three
 * different ways of being sent somewhere else to begin, and no way of
 * beginning here. A first-time reader had to recognise that "Tell us
 * about your life" meant a nine-question form before anything would be
 * worked out for them.
 *
 * Four answers is enough for a real figure: which city, how many of
 * you, how you hold your home, and what you pay for it. Everything else
 * the engine has a defensible preset for, and the result page says
 * plainly which parts came from the reader and which from us.
 *
 * It is a plain GET form. No JavaScript, no state, no submit handler —
 * the answers become the query string the planner already reads, so
 * this is a shortcut into the existing flow rather than a second
 * implementation of it.
 *
 * And it stays shut until somebody asks. Four fields open on the front
 * page is a form put to a reader who has not yet decided they want
 * one; a button is an offer.
 */
export function BudgetStarter({
  cities,
  defaults,
}: {
  cities: { id: string; name: string }[]
  /** Pre-filled from the cookie when we already know the reader. */
  defaults?: { cityId?: string; household?: string; tenure?: string; housingMonthly?: number }
}) {
  const households = [
    { value: '1:0', label: 'Just me' },
    { value: '2:0', label: 'Two adults' },
    { value: '2:2', label: 'Two adults, two children' },
    { value: '1:2', label: 'One adult, two children' },
  ]

  return (
    /* Closed until asked for.
     *
     * The form sat open on the front page, four fields deep, before the
     * reader had decided they wanted it — which is a form asking a
     * question nobody put. As a disclosure it is one button until it is
     * wanted, and `<details>` means that works with no JavaScript: the
     * browser has known how to open and close a section since long
     * before any of this. */
    <details className="liz-starter" name="liz-start">
      <summary className="liz-starter__open">
        <span className="liz-starter__open-label">
          <Icon name="tune" size={19} aria-hidden />
          Simulate your life in Zim
        </span>
        <Icon name="expand_more" size={20} aria-hidden />
      </summary>

      <form method="get" action="/plan" className="liz-starter__form">
        {/* Straight to the answer. The reader has told us the four things
            that matter most; making them walk nine screens to see a
            figure is how a start becomes an abandonment. Every other
            question stays available from the result. */}
        <input type="hidden" name="step" value="result" />

        <div className="liz-starter__grid">
          <label className="liz-starter__field">
            <span className="liz-starter__label">Which city?</span>
            <select name="cityId" defaultValue={defaults?.cityId ?? cities[0]?.id} className="liz-input">
              {cities.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </label>

          <label className="liz-starter__field">
            <span className="liz-starter__label">Who lives there?</span>
            <select name="household" defaultValue={defaults?.household ?? '2:2'} className="liz-input">
              {households.map((h) => (
                <option key={h.value} value={h.value}>{h.label}</option>
              ))}
            </select>
          </label>

          <label className="liz-starter__field">
            <span className="liz-starter__label">Your home</span>
            <select name="tenure" defaultValue={defaults?.tenure ?? 'rent'} className="liz-input">
              {TENURES.map((t) => (
                <option key={t.id} value={t.id}>{t.label}</option>
              ))}
            </select>
          </label>

          <label className="liz-starter__field">
            <span className="liz-starter__label">
              Rent or bond a month <span className="liz-starter__opt">optional</span>
            </span>
            <span className="liz-starter__money">
              <span aria-hidden>US$</span>
              <input
                type="number"
                name="housingMonthly"
                min={0}
                step="any"
                inputMode="decimal"
                placeholder="leave blank for our band"
                defaultValue={defaults?.housingMonthly ?? ''}
                className="liz-input"
              />
            </span>
          </label>
        </div>

        <div className="liz-starter__foot">
          <Button type="submit" variant="filled" size="lg" trailingIcon="arrow_forward">
            Work out my month
          </Button>
          <p className="liz-starter__note">
            <Icon name="info" size={14} />
            Four answers gets you a real figure with a band and a grade. The rest starts from a
            stated assumption you can change, and the result says which is which.
          </p>
        </div>
      </form>
    </details>
  )
}
