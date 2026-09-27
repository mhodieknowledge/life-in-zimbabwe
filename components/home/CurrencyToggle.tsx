/**
 * US dollars or ZiG, per card.
 *
 * Both figures are in the page, and two radio buttons decide which one
 * shows. The switch used to be two links that put the choice in the
 * query string, which meant every tap was a full server render of the
 * front page — a trip to the database and back to flip a label the page
 * already had the numbers for. It also forced the front page to render
 * per request, so it could never be served from cache.
 *
 * Radios keep what the links were for: it works with JavaScript off,
 * and each card holds its own choice. The visibility is pure CSS
 * (`.liz-card:has(...)` in globals.css), so the change is instant.
 * `FxFromUrl` still honours `?basket=zwg` and `?power=zwg` from links
 * shared before this changed, and writes the choice back to the address
 * bar so a shared link keeps it.
 *
 * Each card converts at the rate it is actually paid at — the
 * government's for a ZESA token, the supermarkets' for a trolley — which
 * is why there are two switches rather than one over the whole page.
 */
export type Money = 'usd' | 'zwg'

export function CurrencyToggle({ name, disabled }: { name: string; disabled?: boolean }) {
  return (
    <div className="liz-fx" role="radiogroup" aria-label="Currency">
      <label className="liz-fx__opt">
        <input type="radio" name={name} value="usd" defaultChecked className="sr-only liz-fx__input" />
        USD
      </label>
      <label className="liz-fx__opt">
        <input type="radio" name={name} value="zwg" disabled={disabled} className="sr-only liz-fx__input" />
        ZiG
      </label>
    </div>
  )
}

/**
 * A figure in both currencies; the card's switch decides which is seen.
 *
 * Every price we hold is observed in US dollars, so a ZiG figure is a
 * conversion and is rounded like one — to the whole ZiG, because a shop
 * that converts at 31.67 is not pricing to the cent.
 *
 * Which rate is used is decided by the caller, and the two callers do
 * not use the same one: a ZESA token is bought at the government's
 * rate, a trolley at the supermarkets'. The choice lives in
 * `conversionRates` where it can be read in one place.
 */
export function MoneyFigure({ usd, rate }: { usd: number; rate: number | null }) {
  const dollars = `US$${usd.toFixed(2)}`
  if (rate == null) return <>{dollars}</>
  return (
    <>
      <span className="liz-money__usd">{dollars}</span>
      <span className="liz-money__zwg">ZiG {Math.round(usd * rate).toLocaleString('en-GB')}</span>
    </>
  )
}
