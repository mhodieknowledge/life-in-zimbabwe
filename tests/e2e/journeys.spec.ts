import { test, expect, type Page } from '@playwright/test'

/** The sandbox proxy blocks Google Fonts, so networkidle never settles. */
async function open(page: Page, path: string) {
  const res = await page.goto(path, { waitUntil: 'domcontentloaded' })
  expect(res?.status()).toBe(200)
  await page.waitForTimeout(250)
  return res
}

/* The assistant is the only thing in this suite that waits on a model.
   The free endpoint answers a tool-using question in anything from ten
   seconds to a minute, so the tests that wait on one set their own
   deadline; the suite's 45-second default would cut them off on the
   clock rather than on the product. */
const MODEL_WAIT = 150_000

const PUBLIC_PAGES = [
  '/', '/cost-of-living', '/cost-of-living/electricity', '/cost-of-living/fuel',
  '/cost-of-living/food-produce', '/cost-of-living/government-fees',
  '/products', '/products?aisle=staples',
  '/trends', '/data', '/data/currency',
  '/calculators', '/calculators/electricity', '/calculators/fuel',
  '/ask', '/contribute', '/about',
  // Every question in the planner, each of which is its own screen.
  '/plan', '/plan?step=home', '/plan?step=who', '/plan?step=food',
  '/plan?step=power', '/plan?step=travel', '/plan?step=phone', '/plan?step=bundle',
  '/plan?transportMode=car&step=travelDetail', '/plan?transportMode=public&step=travelDetail',
]

/* Routes that were pages and are now redirects. They keep resolving
   because people have them bookmarked and shared; the destination is
   asserted in "the two builders became one" below. */
const REDIRECTED = ['/build', '/simulate']

test.describe('every public page', () => {
  for (const path of PUBLIC_PAGES) {
    test(`${path} renders without error or horizontal overflow`, async ({ page }) => {
      const errors: string[] = []
      page.on('pageerror', (e) => errors.push(String(e)))

      await open(page, path)

      // Exactly one h1, and it is not empty.
      const h1 = page.locator('h1')
      await expect(h1).toHaveCount(1)
      expect((await h1.textContent())?.trim().length).toBeGreaterThan(3)

      // No horizontal scroll at any viewport — a hard mobile requirement.
      const overflows = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
      )
      expect(overflows, `${path} scrolls horizontally`).toBe(false)

      expect(errors, `${path} threw: ${errors.join(' | ')}`).toHaveLength(0)
    })
  }
})

test('browsing requires no account anywhere', async ({ page }) => {
  for (const path of ['/', '/plan', '/data', '/ask', '/contribute']) {
    await open(page, path)
    await expect(page.locator('text=/sign in|log in|create an account/i')).toHaveCount(0)
  }
})

test('the homepage is a board of cards, each one leading with its figure', async ({ page }) => {
  await open(page, '/')

  /* The page used to open with a city switcher, a comparison between two
     cities and a monthly picture labelled with a place — built on rent
     bands that were compiled rather than observed, over price
     observations that were never tied to a location. All of it is gone,
     and what is left is what the data can actually support. */
  await expect(page.getByRole('heading', { level: 1 })).toContainText(/intelligence layer/i)

  for (const card of ['Basic food basket', 'Typical month of electricity', 'Market overview']) {
    await expect(page.getByRole('heading', { name: card, exact: true })).toBeVisible()
  }

  /* Every group of numbers lives in a container. Loose figures on the
     page background were the thing this layout replaced. */
  expect(await page.locator('.liz-board > .liz-card').count()).toBeGreaterThanOrEqual(3)

  /* One figure leads each card, and it is large enough to be the thing
     you read first. */
  const headline = page.locator('.liz-headline__figure').first()
  await expect.poll(
    async () => headline.evaluate((el) => parseFloat(getComputedStyle(el).fontSize)),
    { timeout: 30_000 },
  ).toBeGreaterThanOrEqual(34)
})

test('there is one button below the banner, and it is not on a card', async ({ page }) => {
  await open(page, '/')

  /* Every card shouting its own call to action is a page with no
     hierarchy. Inside a card the actions are text links. */
  const cardButtons = page.locator('.liz-board .liz-card button')
  expect(await cardButtons.count()).toBe(0)

  /* The way out of a card is a link, not a button. */
  await expect(page.getByRole('link', { name: /work out my own bill/i })).toBeVisible()
  await expect(page.getByRole('link', { name: /all rates/i })).toBeVisible()
})

test('the search bar sits under the banner, not at the foot of the page', async ({ page }) => {
  await open(page, '/')

  const ask = page.locator('.liz-ask')
  await expect(ask).toBeVisible()

  /* Above every card on the board: the platform is query-driven, and
     burying the query box under the dashboard said the opposite. */
  const askY = (await ask.boundingBox())!.y
  const firstCardY = (await page.locator('.liz-board > .liz-card').first().boundingBox())!.y
  expect(askY).toBeLessThan(firstCardY)

  // It is a real form, and works with no JavaScript.
  await expect(page.locator('form.liz-ask[action="/ask"]')).toHaveAttribute('method', /get/i)
})

test('nowhere on the front page is there a city, or a rent', async ({ page }) => {
  await open(page, '/')
  const body = await page.evaluate(() => document.body.innerText)

  /* The one rule this restructure exists to keep. We hold no rent
     figures for anywhere in Zimbabwe and all but a handful of our price
     observations were collected nationally, so a figure wearing a city
     name would be a national number pretending to be a local one. */
  expect(body).not.toMatch(/\brent\b/i)
  expect(body).not.toMatch(/\b(Harare|Bulawayo|Mutare|Gweru|Kwekwe|Kadoma|Masvingo|Chitungwiza|Chinhoyi)\b/)
  await expect(page.locator('a[href*="/compare"], a[href*="/cities"]')).toHaveCount(0)
})

test('the basket total is the sum of the products under it', async ({ page }) => {
  await open(page, '/')

  await expect.poll(async () => page.locator('.liz-good').count(), { timeout: 30_000 }).toBeGreaterThan(3)

  /* The card shows three rows and hides the rest behind a disclosure,
     so the sum has to be taken over the opened list — the figure above
     is the total of all thirteen, not of the three you can see. */
  await page.locator('.liz-more__open').click()
  const costs = await page.locator('.liz-good__cost').allInnerTexts()
  const sum = costs.reduce((acc, t) => acc + Number(t.replace(/[^0-9.]/g, '')), 0)
  const total = Number(
    (await page.locator('.liz-basketcard .liz-headline__figure').innerText()).replace(/[^0-9.]/g, ''),
  )
  expect(Math.abs(sum - total)).toBeLessThan(0.05)
})

test('the basket shows three rows and offers the rest', async ({ page }) => {
  /* Thirteen products is most of a phone spent scrolling past
     groceries, and two columns bought the height back by truncating
     every name. Three rows, then a button. */
  await page.setViewportSize({ width: 390, height: 844 })
  await open(page, '/')
  await expect.poll(async () => page.locator('.liz-good').count(), { timeout: 30_000 }).toBeGreaterThan(3)

  const visible = page.locator('.liz-good:visible')
  expect(await visible.count()).toBe(3)

  /* The three on show are the three doing the most work in the figure
     above them, so they are the dearest rather than the first. */
  const shown = await visible.locator('.liz-good__cost').allInnerTexts()
  const values = shown.map((t) => Number(t.replace(/[^0-9.]/g, '')))
  expect([...values]).toEqual([...values].sort((a, b) => b - a))

  const opener = page.getByRole('group').first()
  await page.locator('.liz-more__open').click()
  expect(await page.locator('.liz-good:visible').count()).toBeGreaterThan(3)
  expect(opener).toBeTruthy()
})

test('the appliances read sideways, each with its hours, units and cost', async ({ page }) => {
  await open(page, '/')

  const tiles = page.locator('.liz-appliance')
  expect(await tiles.count()).toBeGreaterThan(2)

  /* The units are the honest middle term: a cost on its own cannot be
     argued with, and hours on their own cannot be priced. */
  const first = tiles.first()
  await expect(first.locator('.liz-appliance__name')).not.toBeEmpty()
  await expect(first.locator('.liz-appliance__hours')).toContainText(/day/i)
  await expect(first.locator('.liz-appliance__kwh')).toContainText(/kWh/)
  await expect(first.locator('.liz-appliance__cost')).not.toBeEmpty()

  // A rail, and one that does not drag the page sideways with it.
  const rail = page.locator('.liz-appliances')
  expect(await rail.evaluate((el) => el.scrollWidth > el.clientWidth + 8)).toBe(true)
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth),
  ).toBeLessThanOrEqual(1)
})

test('each card converts at its own rate, and names it', async ({ page }) => {
  /* A ZESA token is bought at the government's rate; a trolley is paid
     for at a till, and the shops were 19% away from the official rate
     on the day this was written. One switch over two different rates
     would be the mistake this platform exists to avoid. */
  await open(page, '/?basket=zwg&power=zwg')
  await expect.poll(async () => page.locator('.liz-good').count(), { timeout: 30_000 }).toBeGreaterThan(3)

  const basket = page.locator('.liz-basketcard')
  const power = page.locator('.liz-powercard')

  await expect(basket.locator('.liz-headline__figure')).toContainText(/ZiG/)
  await expect(power.locator('.liz-headline__figure')).toContainText(/ZiG/)

  /* The rates are not named on the cards any more, so the proof they
     differ is arithmetic: convert both figures back and the implied
     rates must not match. A trolley at the government's rate would be
     a fifth cheaper than the till a reader actually meets. */
  const implied = async (card: typeof basket, usdUrl: string) => {
    const zig = Number((await card.locator('.liz-headline__figure').innerText()).replace(/[^0-9.]/g, ''))
    await open(page, usdUrl)
    await expect.poll(async () => page.locator('.liz-good').count(), { timeout: 30_000 }).toBeGreaterThan(3)
    const usd = Number((await card.locator('.liz-headline__figure').innerText()).replace(/[^0-9.]/g, ''))
    return zig / usd
  }

  const basketRate = await implied(basket, '/?power=zwg')
  await open(page, '/?basket=zwg&power=zwg')
  await expect.poll(async () => page.locator('.liz-good').count(), { timeout: 30_000 }).toBeGreaterThan(3)
  const powerRate = await implied(power, '/?basket=zwg')

  expect(Math.abs(basketRate - powerRate)).toBeGreaterThan(1)
})

test('one card can be in ZiG while the other stays in dollars', async ({ page }) => {
  await open(page, '/?basket=zwg')
  await expect.poll(async () => page.locator('.liz-good').count(), { timeout: 30_000 }).toBeGreaterThan(3)

  await expect(page.locator('.liz-basketcard .liz-headline__figure')).toContainText(/ZiG/)
  await expect(page.locator('.liz-powercard .liz-headline__figure')).toContainText(/US\$/)

  /* The switch is two links, so it survives a reload, can be sent to
     somebody, and works with JavaScript off. Switching one carries the
     other's choice rather than resetting it. */
  await page.locator('.liz-powercard .liz-fx__opt').filter({ hasText: 'ZiG' }).click()
  /* Wait on the parameter that is actually changing. Waiting on
     `basket=zwg` resolved instantly, because the page already had it. */
  await page.waitForURL(/power=zwg/)
  expect(page.url()).toMatch(/basket=zwg/)
  await expect(page.locator('.liz-powercard .liz-headline__figure')).toContainText(/ZiG/)
})

test('market overview carries all three currencies the feed publishes', async ({ page }) => {
  await open(page, '/')

  const market = page.locator('.liz-market')
  await expect(market).toBeVisible()

  /* The mirror that republishes the Reserve Bank's rates carries the
     rand and the pula on the same daily series as the ZiG, and those
     are what imports and cross-border trips are priced in. Showing only
     the ZiG left two thirds of a collected feed in the database. */
  for (const label of ['ZiG', 'ZAR', 'BWP']) {
    await expect(market.getByText(label, { exact: true })).toBeVisible()
  }

  /* Every figure under that heading is the same kind of figure. The
     cash rate is the same currency at a different rate, and sitting in
     this row it would read as a fourth currency; it belongs with the
     other four bases on /data/currency, which this card links to. */
  await expect(market.getByText(/cash/i)).toHaveCount(0)
  await expect(market.getByRole('link', { name: /all rates/i })).toHaveAttribute('href', '/data/currency')
})

test('the market card reads across, not down', async ({ page }) => {
  /* Five figures stacked as rows is five rows of card on a phone, for
     numbers that fit across it. The three currencies share one line. */
  await page.setViewportSize({ width: 390, height: 844 })
  await open(page, '/')

  const stats = page.locator('.liz-market__group').first().locator('.liz-stat')
  expect(await stats.count()).toBe(3)

  const tops = await stats.evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top)))
  expect(new Set(tops).size).toBe(1)

  // And no figure is cut off to achieve it.
  const clipped = await page
    .locator('.liz-stat__figure')
    .evaluateAll((els) => els.filter((e) => e.scrollWidth > e.clientWidth + 1).length)
  expect(clipped).toBe(0)
})

test('every rate on the board is an official one, quoted per US dollar', async ({ page }) => {
  await open(page, '/')

  /* Three currencies against one base. Mixing a USD/ZWG rate with a
     ZAR/ZWG cross would put three numbers under one heading that cannot
     be read against each other. */
  const group = page.locator('.liz-market__group').first()
  await expect(group.locator('.liz-market__group-label')).toContainText(/one us dollar/i)
  expect(await group.locator('.liz-stat').count()).toBe(3)
})

test('a trend arrow is only drawn where there is an earlier reading', async ({ page }) => {
  await open(page, '/')

  /* An arrow is a claim, and the easiest kind to fake — a flat grey
     dash looks like data and costs nothing to render. We hold 265 dated
     observations of the official rate and exactly one of the cash rate,
     so one of these carries a direction and the other must not. */
  const stat = (label: string) => page.locator('.liz-stat').filter({ hasText: label })

  await expect(stat('Cash').locator('.liz-trend')).toHaveCount(0)
  await expect(stat('Gap').locator('.liz-trend')).toHaveCount(0)

  /* And where one is drawn, it is a real percentage rather than a
     placeholder. */
  const trends = page.locator('.liz-trend')
  for (let i = 0; i < (await trends.count()); i++) {
    await expect(trends.nth(i)).toContainText(/\d+\.\d%/)
  }
})

test('the removed pages redirect rather than breaking', async ({ page }) => {
  /* Anybody holding a link to a city page or a comparison gets taken
     somewhere that answers from real data, not a 404. */
  for (const [from, to] of [
    ['/cities', '/'],
    ['/cities/harare-city', '/'],
    ['/compare', '/plan'],
    ['/compare/harare-city/mutare', '/plan'],
  ]) {
    const res = await page.goto(from, { waitUntil: 'domcontentloaded' })
    expect(res?.status()).toBe(200)
    expect(new URL(page.url()).pathname).toBe(to)
  }
})

test('a plan says what is driving the cost and what would change it', async ({ page }) => {
  await open(page, '/plan?adults=2&children=2'
    + '&lifestyle=balanced&transportMode=car&tripDistance=medium&tripFrequency=daily-return'
    + '&bedrooms=3&propertyType=house&step=result')

  // The category that owns the month, named.
  await expect(page.getByText(/is your biggest variable/i)).toBeVisible()

  // And priced alternatives, each stating the month it produces.
  await expect(page.getByText('Want to bring this down?')).toBeVisible()
  const levers = page.locator('.liz-lever')
  expect(await levers.count()).toBeGreaterThan(0)
  await expect(levers.first().locator('.liz-lever__after')).toContainText(/Your month becomes/i)

  // A lever is a link into a real plan, not a dead card.
  await expect(levers.first()).toHaveAttribute('href', /\/plan\?/)
})

test('the planner answers in three steps, as a range with a grade', async ({ page }) => {
  await open(page, '/plan?household=2:2&lifestyle=balanced&step=result')

  // A band, not false precision, and never a bare figure to two decimals.
  const headline = page.locator('.t-metric-xl').first()
  await expect(headline).toContainText('–')
  await expect(headline).not.toContainText(/\.\d\d/)

  await expect(page.getByText(/confidence/i).first()).toBeVisible()
  await expect(page.getByText('Where it goes')).toBeVisible()

  // Housing is present and priced, not an empty row beside a total that
  // looks complete.
  await expect(page.getByText('Housing').first()).toBeVisible()
})

test('one shelf, priced in the middle, with no shop named', async ({ page }) => {
  await open(page, '/products')

  /* Products are pictured tiles, not rows, and every price is in US
     dollars because that is the currency the shops quote. */
  const tiles = page.locator('.liz-ptile')
  expect(await tiles.count()).toBeGreaterThan(20)
  await expect(tiles.first().locator('img')).toBeVisible()
  await expect(tiles.first().locator('.liz-ptile__usd')).toContainText('US$')

  /* Aisles are reachable from the top rather than by scrolling past
     everything between here and the cleaning shelf. */
  expect(await page.locator('.liz-aislebar .liz-aisletab').count()).toBeGreaterThanOrEqual(5)

  /* The whole point of pooling: no shop is named anywhere on the page.
     A price here is the middle of the market, not anyone's till. */
  const body = await page.evaluate(() => document.body.innerText)
  for (const shop of ['Pick n Pay', 'SPAR', 'Greens', 'OK ', 'Choppies', 'FoodWorld']) {
    expect(body).not.toContain(shop)
  }

  // And it can be searched.
  await page.locator('.liz-prodsearch input[name=q]').fill('rice')
  await page.locator('.liz-prodsearch button').click()
  await page.waitForLoadState('networkidle')
  expect(await page.locator('.liz-ptile').count()).toBeGreaterThan(0)
})

test('the shopping step suggests but never chooses', async ({ page }) => {
  await open(page, '/plan?step=food')

  /* Nothing is ticked until the shopper taps something. The whole
     complaint about the old flow was that it decided the shopping and
     then priced it without showing the list. */
  await expect(page.locator('input[name=foodItems]:checked')).toHaveCount(0)

  // Items are grouped into aisles, with a picture and price on each card.
  await expect(page.getByText('Staples & bread').first()).toBeVisible()
  await expect(page.getByText('Meat & chicken').first()).toBeVisible()
  await expect(page.locator('.liz-pick').first().locator('img')).toBeVisible()
  expect(await page.locator('.liz-aislebar .liz-aisletab').count()).toBeGreaterThanOrEqual(5)

  // A suggestion fills the list in.
  await page.locator('.liz-suggest').first().click()
  await page.waitForLoadState('networkidle')
  const ticked = await page.locator('input[name=foodItems]:checked').count()
  expect(ticked).toBeGreaterThan(5)

  /* And anything in it can be taken out again. Which products a
     suggestion ticks depends on what the shops are stocking, so the test
     unticks whichever one it actually picked rather than naming a
     product that may not be on the shelf this month. */
  const checked = page.locator('input[name=foodItems]:checked').first()
  const card = page.locator('label.liz-pick').filter({ has: checked }).first()
  await card.scrollIntoViewIfNeeded()
  await card.click({ force: true })
  await expect(page.locator('input[name=foodItems]:checked')).toHaveCount(ticked - 1)
})

/* The five comparison journeys that stood here are gone with the pages
   they walked. Compare Cities set two cities against each other on rent
   bands that were compiled rather than observed, over price
   observations that were never tied to a place — so the only line that
   ever differed between two cities was the one line we had no evidence
   for. The redirects are covered above; what replaced the comparison is
   the planner, covered below. */

test('Ask is a conversation, and the composer is one line until it needs more', async ({ page }) => {
  await open(page, '/ask')

  // Suggestions rather than an empty box, and a composer under the
  // messages instead of an input at the foot of a marketing page.
  await expect(page.locator('.liz-chat__suggestion').first()).toBeVisible()
  const composer = page.locator('.liz-chat__composer')
  await expect(composer).toBeVisible()

  /* A global rule gives textareas a 96px floor for comment boxes. The
     composer opted out; without that it opens as a four-line slab. */
  const resting = (await composer.boundingBox())!.height
  expect(resting).toBeLessThan(90)

  await page.locator('.liz-chat__input').fill(
    'A much longer question that should wrap onto several lines so that the composer grows to fit it',
  )
  await expect.poll(async () => (await composer.boundingBox())!.height).toBeGreaterThan(resting)

  // A question puts a user bubble in the thread and an answer after it.
  test.setTimeout(MODEL_WAIT + 30_000)
  await page.locator('.liz-chat__input').fill('What is the exchange rate?')
  await page.locator('.liz-chat__send').click()
  await expect(page.locator('.liz-msg--user')).toHaveCount(1)
  await expect.poll(
    async () => page.locator('.liz-typing').count(),
    { timeout: MODEL_WAIT },
  ).toBe(0)
  await expect(page.locator('.liz-msg--assistant')).toHaveCount(1)
})

test('a stale step opens the first question rather than failing', async ({ page }) => {
  /* Links to `step=city` and `step=area` are in the wild. Those steps
     are gone with the cities they asked about, and naming one used to
     render a step that did not exist and return a 500. */
  for (const stale of ['city', 'area', 'not-a-step']) {
    const res = await page.goto(`/plan?step=${stale}`, { waitUntil: 'domcontentloaded' })
    expect(res?.status()).toBe(200)
    await expect(page.getByRole('heading', { level: 1 })).not.toBeEmpty()
  }
})

test('the planner asks for each part instead of assuming it', async ({ page }) => {
  // Every question is its own screen, and the phone bundles are the real
  // collected packages for the network chosen on the screen before.
  for (const [step, heading] of [
    ['home', /what do you pay for your home/i],
    ['who', /who are you planning for/i],
    ['power', /what do you run at home/i],
    ['travel', /how do you get around/i],
  ] as const) {
    await open(page, `/plan?step=${step}`)
    await expect(page.getByRole('heading', { level: 1 })).toContainText(heading)
  }

  await open(page, '/plan?network=econet&step=bundle')
  // Sizes read as people buy them, not as raw fractions of a gigabyte.
  await expect(page.getByText(/\d+ MB|\d+(\.\d+)? GB/).first()).toBeVisible()
  await expect(page.getByText('0.1171875')).toHaveCount(0)
})

test('a budget missing a major category says so above the number', async ({ page }) => {
  // Mutare holds no housing ranges, so rent cannot be estimated there.
  await open(page, '/plan?household=2:2&lifestyle=balanced&step=result')

  const body = await page.evaluate(() => document.body.innerText)
  if (body.includes('This is not a full budget')) {
    await expect(page.getByText(/not a full budget/i)).toBeVisible()
  } else {
    // If it is complete, housing must actually be priced — the one thing
    // that must never happen is a complete-looking total without it.
    await expect(page.getByText('Housing').first()).toBeVisible()
  }
})

test('the planner walks through its steps and keeps the answers', async ({ page }) => {
  await open(page, '/plan?step=who')
  await page.locator('input[name="adults"]').fill('2')
  await page.locator('input[name="children"]').fill('2')
  await page.locator('form.anim-rise button[type="submit"]').click()

  // Earlier answers ride along rather than being asked for again.
  await expect(page).toHaveURL(/step=food/)
  await expect(page).toHaveURL(/adults=2/)
  await expect(page).toHaveURL(/children=2/)
})

test('a plan produces a traceable breakdown', async ({ page }) => {
  await open(page, '/plan?adults=2&children=2&incomeMonthly=800'
    + '&appliances=fridge,lights,tv,stove&transportMode=car&vehicleType=saver'
    + '&tripDistance=medium&tripFrequency=daily-return&lifestyle=balanced&step=result')

  /* Gaps are declared, not hidden. Scoped to the heading: the same
     words also appear inside a closed disclosure, which is not visible
     and is not the assertion being made. */
  await expect(page.getByRole('heading', { name: 'Not included' })).toBeVisible()
  /* Water is absent AND enterable. The copy used to stop at "not
     collected", which is true and leaves the reader nowhere; it now
     says what they can do about it, and the planner has a field for
     the answer. */
  await expect(page.getByText(/Municipal water tariffs are not collected/i)).toBeVisible()
  await expect(page.getByText(/Enter your bill to include it/i)).toBeVisible()

  // Every calculation can be expanded into its steps.
  const details = page.locator('details')
  expect(await details.count()).toBeGreaterThan(0)
  await details.first().locator('summary').click()
  await expect(details.first().locator('li').first()).toBeVisible()
})

test.describe('the two builders became one', () => {
  /* There were two flows answering the same question on two different
     engines, which is not a duplicate page but a correctness problem:
     they could disagree about the same household. /build and /simulate
     now translate their answers into the planner's vocabulary and
     forward them, so old bookmarks and shared links still resolve. */
  for (const path of REDIRECTED) {
    test(`${path} lands in the planner`, async ({ page }) => {
      await open(page, path)
      expect(new URL(page.url()).pathname).toBe('/plan')
    })
  }

  test('a builder deep link arrives with its household intact', async ({ page }) => {
    await open(page, '/build?step=result&adults=2&children=2&locationId=bulawayo-city&lifestyle=modest')

    const url = new URL(page.url())
    expect(url.pathname).toBe('/plan')
    expect(url.searchParams.get('adults')).toBe('2')
    expect(url.searchParams.get('children')).toBe('2')
    // Its tier is translated; the city is dropped, because there is no
    // longer anywhere to put one.
    expect(url.searchParams.get('cityId')).toBeNull()
    expect(url.searchParams.get('locationId')).toBeNull()
    expect(url.searchParams.get('lifestyle')).toBe('balanced')
    expect(url.searchParams.get('step')).toBe('result')
  })

  test('a simulate deep link keeps the household and drops the deltas', async ({ page }) => {
    await open(page, '/simulate?adults=2&children=2&incomeMonthly=800&rentChange=50&fuelPriceChangePct=20')

    const url = new URL(page.url())
    expect(url.pathname).toBe('/plan')
    expect(url.searchParams.get('adults')).toBe('2')
    expect(url.searchParams.get('incomeMonthly')).toBe('800')
    /* A delta is not an answer to a planner question, so it is dropped
       rather than silently reinterpreted as one. */
    expect(url.searchParams.get('rentChange')).toBeNull()
    expect(url.searchParams.get('fuelPriceChangePct')).toBeNull()
  })
})

test('changing the household changes what the plan reports', async ({ page }) => {
  /* This replaced a test that asserted a rate-basis column matrix, then
     one that compared two cities. Both premises are gone; the invariant
     is not. The answer has to respond to who is being fed. */
  await open(page, '/plan?household=1:0&lifestyle=balanced&step=result')
  const alone = await page.locator('.liz-budget__total, .liz-result__figure, .num').first().innerText()

  await open(page, '/plan?household=2:2&lifestyle=balanced&step=result')
  const family = await page.locator('.liz-budget__total, .liz-result__figure, .num').first().innerText()

  expect(family).not.toBe(alone)
})

test('a rent is never produced for a reader who did not give one', async ({ page }) => {
  /* The single rule this restructure turns on. We hold no rent figures
     for anywhere in Zimbabwe, so a plan with no rent entered must say
     the total is short rather than filling the largest line with a
     number nobody observed. */
  await open(page, '/plan?household=2:2&lifestyle=balanced&step=result')

  const body = await page.evaluate(() => document.body.innerText)
  expect(body).toMatch(/housing|rent/i)
  /* And it is named as missing, not priced. */
  expect(body).toMatch(/not in this figure|add what you pay|missing|not included/i)
})

test('the assistant answers from data', async ({ page }) => {
  test.setTimeout(MODEL_WAIT + 30_000)

  // A question in the URL opens the thread with it already asked.
  await open(page, '/ask?q=' + encodeURIComponent('How much will 350 units of electricity cost?'))
  await expect.poll(async () => page.locator('.liz-typing').count(), { timeout: MODEL_WAIT }).toBe(0)

  /* The engine's exact figure for 350 units including the 6% REA levy.
     Written either way — the grounding check compares values, not
     strings, so "63.6" and "63.60" are the same number and only one of
     them is a test failure. */
  await expect(page.locator('.liz-msg--assistant').first()).toContainText(/\b63\.60?\b/)
  // And it is not flagged as ungrounded.
  await expect(page.locator('text=/could not be traced/i')).toHaveCount(0)
})

test('the assistant declines when it has no data', async ({ page }) => {
  /* The example has to be something we genuinely do not hold, and it has
     to stay that way. This asked about rent in Gweru until we started
     holding a city-wide rent band, at which point the test was failing
     for the best possible reason — the assistant had an answer. Kombi
     fares are the durable gap: nobody publishes them and they are not
     collectable, which is why the coverage tool names them. */
  test.setTimeout(MODEL_WAIT + 30_000)

  await open(page, '/ask?q=' + encodeURIComponent('What is the kombi fare from Mbare to town?'))

  /* Wait for a settled thread rather than for the indicator to clear.
     The route streams a "step" line for each tool it runs, so a
     question that goes to web search can hold the indicator up for as
     long as the provider keeps talking — and on the free endpoint that
     is sometimes longer than any window worth setting. Either an answer
     lands or the app's own 75-second abort puts its retry notice in the
     thread; both are terminal, and the assertions below can tell them
     apart. */
  const settled = await expect
    .poll(async () => (await page.locator('.liz-typing').count()) === 0, { timeout: MODEL_WAIT })
    .toBe(true)
    .then(() => true)
    .catch(() => false)

  test.skip(!settled, 'the free model endpoint was still working after the test window')

  /* Three answers are correct here and the test accepts all three,
     because which one arrives depends on whether the model endpoint is
     up and whether web search returns anything.

       1. The assistant says it does not hold kombi fares, and stops.
       2. It says that, then cites an outside report by name and date —
          "we do not track this, but Pindula reported US$1 to US$2".
       3. No model is reachable, so the deterministic engine offers the
          nearest figure it genuinely holds, a ZUPCO bus fare, and says
          plainly that it may not be what was asked.

     What would be wrong in all three is stating a kombi fare as ours,
     because there is no such observation to state. So the assertion is
     on the rule rather than the wording: the answer must say we do not
     hold this, or hedge what it offered instead, and nothing in it may
     be a number the grounding check could not trace.

     The wording matters less than it looks, which is why this is a
     family of patterns and not a sentence. It has already failed twice
     on a synonym — once on a seventh way of saying "we do not know",
     once on the word "directly" sitting between "not" and "track". */
  const answer = page.locator('.liz-msg--assistant').first()

  const declines =
    /do(?:es)? not\s+(?:\w+\s+)?(?:hold|have|track|know)|don'?t\s+(?:\w+\s+)?(?:hold|have|track|know)|not (?:held|tracked|collected)|no current price|no data|will not guess|cannot (?:provide|look up|give|tell|confirm)|can'?t (?:provide|look up|give|tell|confirm)|unable to/i
  const hedges = /may not be exactly what you asked|not exactly what you asked/i

  const text = await answer.innerText()

  /* A fifth outcome, and the only one that is not an answer: the free
     endpoint did not come back inside the app's own window and the
     thread shows its retry notice. That is the product behaving
     correctly under a slow provider, but there is no answer to assert
     against, so the test says so rather than failing as though the
     assistant had said something wrong. */
  test.skip(/took too long to come back/i.test(text), 'model endpoint did not answer in time')

  expect(declines.test(text) || hedges.test(text)).toBe(true)

  await expect(page.locator('text=/could not be traced/i')).toHaveCount(0)
})

test('admin is protected', async ({ page }) => {
  const res = await page.goto('/admin', { waitUntil: 'domcontentloaded' })
  expect(res?.status()).toBeLessThan(400)
  await expect(page.locator('text=/sign in/i').first()).toBeVisible()
})

test('the contribution form is reachable without an account and states the process', async ({ page }) => {
  await open(page, '/contribute')
  await expect(page.locator('input[name="itemName"]')).toBeVisible()
  await expect(page.locator('text=/no account needed/i')).toBeVisible()
  await expect(page.locator('text=/moderat/i').first()).toBeVisible()
})

test('charts carry text alternatives for screen readers', async ({ page }) => {
  // Charts are SVG where a path is needed and HTML where the chart is
  // really a ledger with bars. Both must be readable without sight.
  for (const path of ['/data', '/trends?item=petrol']) {
    await open(page, path)

    const svgCharts = page.locator('svg[role="img"]')
    const htmlCharts = page.locator('figure[role="group"]')
    const total = (await svgCharts.count()) + (await htmlCharts.count())
    expect(total, `${path} renders no charts at all`).toBeGreaterThan(0)

    for (let i = 0; i < (await svgCharts.count()); i++) {
      const label = await svgCharts.nth(i).getAttribute('aria-label')
      const titles = await svgCharts.nth(i).locator('title').count()
      expect(Boolean(label) || titles > 0, `svg chart ${i} on ${path} has no text alternative`).toBe(true)
    }

    for (let i = 0; i < (await htmlCharts.count()); i++) {
      const label = await htmlCharts.nth(i).getAttribute('aria-label')
      const captions = await htmlCharts.nth(i).locator('caption').count()
      expect(Boolean(label) || captions > 0, `html chart ${i} on ${path} has no text alternative`).toBe(true)
    }
  }
})

test('form controls all have labels', async ({ page }) => {
  for (const path of ['/contribute', '/plan?step=who', '/plan?step=travel', '/plan?step=food', '/calculators/fuel', '/admin/login']) {
    await open(page, path)
    const controls = page.locator('input:not([type="hidden"]), select, textarea')
    const n = await controls.count()
    for (let i = 0; i < n; i++) {
      const c = controls.nth(i)
      const labelled = await c.evaluate((el) => {
        const id = el.getAttribute('id')
        if (id && document.querySelector(`label[for="${id}"]`)) return true
        if (el.closest('label')) return true
        if (el.closest('fieldset')?.querySelector('legend')) return true
        return Boolean(el.getAttribute('aria-label') || el.getAttribute('aria-labelledby'))
      })
      expect(labelled, `control ${i} on ${path} has no label`).toBe(true)
    }
  }
})

test('nothing overflows at the narrowest supported phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  for (const path of ['/', '/cost-of-living/government-fees', '/plan', '/ask', '/data']) {
    await open(page, path)
    const overflows = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
    )
    expect(overflows, `${path} scrolls horizontally at 390px`).toBe(false)
  }
})

test('the menu opens and closes without JavaScript state', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await open(page, '/')

  const menu = page.locator('.liz-drawer')
  await expect(menu).toBeHidden()

  await page.locator('.liz-menu-btn').click()
  await expect(menu).toBeVisible()

  /* A drawer anchored to the edge, and its destinations are a list.
     They were tiles in a card floating mid-screen, which is the shape
     of a dialogue interrupting you rather than of navigation. */
  expect(await menu.locator('.liz-drawer__link').count()).toBeGreaterThanOrEqual(8)
  await expect(menu.getByRole('link', { name: /explore/i }).first()).toBeVisible()

  // And the scrim behind it is actually drawn.
  expect(
    Number(await page.locator('.liz-scrim').evaluate((el) => getComputedStyle(el).opacity)),
  ).toBeGreaterThan(0.5)
})

test('the menu is offered at every width, not only on a phone', async ({ page }) => {
  /* The inline nav carries four destinations and the menu carries
     eleven, so hiding the menu on a desktop left seven of them
     reachable only through the footer. */
  await page.setViewportSize({ width: 1280, height: 900 })
  await open(page, '/')

  await page.locator('.liz-menu-btn').click()
  await expect(page.locator('.liz-drawer')).toBeVisible()
})

test.describe('appearance', () => {
  test('defaults to the operating system preference', async ({ browser }) => {
    for (const [scheme, expected] of [['light', 'rgb(255, 255, 255)'], ['dark', 'rgb(18, 18, 18)']] as const) {
      const ctx = await browser.newContext({ colorScheme: scheme })
      const page = await ctx.newPage()
      await open(page, '/')
      // No explicit choice stored, so the media query is in charge.
      expect(await page.evaluate(() => document.documentElement.getAttribute('data-theme'))).toBeNull()
      expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe(expected)
      await ctx.close()
    }
  })

  test('an explicit choice overrides the system and survives a reload', async ({ browser }) => {
    // Chosen against the grain: a light theme on a device set to dark.
    const ctx = await browser.newContext({ colorScheme: 'dark', viewport: { width: 1280, height: 900 } })
    const page = await ctx.newPage()
    await open(page, '/')

    /* The switch reports when its handler is live; clicking before that
       lands on inert markup and silently does nothing. On a device set
       to dark it starts checked, so one flip is the light choice. */
    const sw = page.locator('.liz-switch--compact')
    await expect(sw).toHaveAttribute('data-ready', 'true')
    await expect(sw).toHaveAttribute('aria-checked', 'true')
    await sw.click()
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
    expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(255, 255, 255)')

    await page.reload({ waitUntil: 'domcontentloaded' })
    // Read before any effect could have run: the pre-paint script must have
    // already applied it, or the page flashes the wrong theme.
    expect(await page.evaluate(() => document.documentElement.getAttribute('data-theme'))).toBe('light')

    /* There is no way back to "follow my phone" now, and that is the
       trade a switch makes: two states, no third. Flipping it again is
       an explicit dark, not a return to the device's preference. */
    const back = page.locator('.liz-switch--compact')
    await expect(back).toHaveAttribute('data-ready', 'true')
    await expect(back).toHaveAttribute('aria-checked', 'false')
    await back.click()
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
    expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(18, 18, 18)')
    await ctx.close()
  })

  test('the control is reachable on a phone, in the menu', async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
    const page = await ctx.newPage()
    await open(page, '/')

    await page.locator('.liz-menu-btn').click()

    /* A switch, not three radio buttons. Nobody arrives wanting to
       decide whether they are following their phone. */
    const sw = page.locator('.liz-drawer__foot [role=switch]')
    await expect(sw).toBeVisible()
    await expect(sw).toHaveAttribute('data-ready', 'true')

    const before = await sw.getAttribute('aria-checked')
    await sw.click()
    await expect(sw).toHaveAttribute('aria-checked', before === 'true' ? 'false' : 'true')
    await expect(page.locator('html')).toHaveAttribute('data-theme', before === 'true' ? 'light' : 'dark')
    await ctx.close()
  })
})

/**
 * The builder's adaptive branches.
 *
 * The point of the rebuild is that the questions change with the answers,
 * so these walk the flow the way a person would — clicking cards, not
 * setting query parameters — and check that irrelevant questions are never
 * asked.
 */
test.describe('the planner adapts to the answers', () => {
  /* These walk the flow the way a person would — clicking cards, not
     setting query parameters — and check that irrelevant questions are
     never asked. They were written against /build; that flow is now a
     redirect, and everything it did that the planner could not do was
     ported across before it became one. */
  async function startInterview(page: Page, adults = 2, children = 2) {
    await open(page, `/plan?adults=${adults}&children=${children}&step=food`)
    await next(page)
  }

  async function next(page: Page) {
    // The basket step carries a second form for search, so target the step's.
    await page.locator('form.anim-rise button[type=submit]').click()
    await page.waitForLoadState('domcontentloaded')
  }

  async function pick(page: Page, name: string, value: string) {
    // The radio itself is visually hidden; the card is the control.
    await page.locator(`label.liz-choice:has(input[name=${name}][value="${value}"])`).click()
  }

  const stepOf = (page: Page) => new URL(page.url()).searchParams.get('step')

  /** food -> power -> travel. */
  async function toTravel(page: Page, adults = 2, children = 2) {
    await startInterview(page, adults, children)
    expect(stepOf(page)).toBe('power')
    await next(page)
    expect(stepOf(page)).toBe('travel')
  }

  test('a car owner is asked about the car and never about fares', async ({ page }) => {
    await toTravel(page)
    await pick(page, 'transportMode', 'car')
    await next(page)

    expect(stepOf(page)).toBe('travelDetail')
    await expect(page.locator('select[name=vehicleType]')).toBeVisible()
    await expect(page.locator('input[name=farePerTrip]')).toHaveCount(0)
  })

  test('a kombi rider is asked the fare and never about a car', async ({ page }) => {
    await toTravel(page)
    await pick(page, 'transportMode', 'public')
    await next(page)

    expect(stepOf(page)).toBe('travelDetail')
    await expect(page.locator('input[name=farePerTrip]')).toBeVisible()
    await expect(page.locator('select[name=vehicleType]')).toHaveCount(0)
  })

  test('someone who walks skips the travel follow-up entirely', async ({ page }) => {
    await toTravel(page)
    await pick(page, 'transportMode', 'walk')
    await next(page)

    // Not merely hidden — the question redirects straight past itself.
    expect(stepOf(page)).toBe('phone')
  })

  test('the fare a rider gives is the fare that gets priced', async ({ page }) => {
    /* Nobody publishes kombi fares, so the reader is the only source
       there is. A question whose answer changed nothing would be worse
       than not asking. */
    const transportAt = async (fare: string) => {
      await open(page, '/plan?adults=2&children=2&transportMode=public'
        + `&tripDistance=medium&tripFrequency=daily-return&farePerTrip=${fare}&step=result`)
      return page.locator('.liz-list > div', { hasText: 'Transport' }).first().innerText()
    }

    const cheap = await transportAt('0.5')
    const dear = await transportAt('1.5')
    expect(cheap).not.toBe(dear)
  })

  test('the home arrives plausibly furnished, and every hour is editable', async ({ page }) => {
    /* The builder ticked a list of appliances; the planner asks when
       each one is actually on, which is the question that decides a
       stepped-tariff bill. A fridge starts at 24 hours and a router at
       nothing, because that is what an ordinary home looks like — and
       every one of them can be set to "Not used". */
    await startInterview(page, 2, 2)
    expect(stepOf(page)).toBe('power')

    const hours = page.locator('select[name=applianceHours]')
    expect(await hours.count()).toBeGreaterThan(5)

    const values = await Promise.all((await hours.all()).map((h) => h.inputValue()))
    expect(values.some((v) => v.endsWith(':0'))).toBe(true)
    expect(values.some((v) => !v.endsWith(':0'))).toBe(true)

    // Every appliance offers "not used" as an answer.
    for (const sel of await hours.all()) {
      const off = await sel.locator('option[value$=":0"]').count()
      expect(off).toBe(1)
    }
  })

  test('a bigger household costs more to run on the same appliances', async ({ page }) => {
    /* Which appliances a home owns barely depends on headcount — nobody
       buys a second fridge for a third child. What the household does
       change is how much cooking those appliances do, and the engine
       scales that rather than the tick list. */
    const billFor = async (adults: number, children: number) => {
      await open(page, `/plan?adults=${adults}&children=${children}`
        + '&appliances=fridge,lights,stove&transportMode=walk&step=result')
      return page.locator('.liz-list > div', { hasText: 'Electricity' }).first().innerText()
    }

    expect(await billFor(1, 0)).not.toBe(await billFor(2, 3))
  })

  test('a bundle is bought once per adult, not once per household', async ({ page }) => {
    /* Choosing a bundle used to replace the engine's one-per-adult
       default with a single phone, so answering the question made a
       couple's bill go DOWN. */
    const mobileFor = async (adults: number) => {
      await open(page, `/plan?adults=${adults}&children=0`
        + '&network=econet&bundleItemId=private-wifi-10gb&step=result')
      return page.locator('.liz-list > div', { hasText: 'Mobile' }).first().innerText()
    }

    const alone = await mobileFor(1)
    const couple = await mobileFor(2)
    expect(alone).not.toBe(couple)
  })

  test('the result names the bundle it priced', async ({ page }) => {
    /* "Each person is priced at the bundle they chose" is not traceable
       unless the page says which one. */
    await open(page, '/plan?adults=1&children=0&network=econet'
      + '&bundleItemId=private-wifi-10gb&step=result')
    const mobile = page.locator('.liz-list > div', { hasText: 'Mobile' }).first()
    await mobile.locator('summary').click()
    await expect(mobile.getByText('Private WiFi 10GB')).toBeVisible()
  })

  test('the electricity line is built from appliances, not a kWh box', async ({ page }) => {
    await startInterview(page, 2, 2)

    // Neither flow ever asked for kilowatt-hours outright.
    await expect(page.locator('input[name=electricityKwh]')).toHaveCount(0)
    await expect(page.locator('select[name=applianceHours]').first()).toBeAttached()

    /* And a geyser has to cost what a geyser costs: it is the single
       largest thing on a Zimbabwean bill. */
    const billFor = async (appliances: string) => {
      await open(page, '/plan?adults=2&children=2'
        + `&appliances=${appliances}&transportMode=walk&step=result`)
      return page.locator('.liz-list > div', { hasText: 'Electricity' }).first().innerText()
    }

    const plain = await billFor('fridge,lights')
    const withGeyser = await billFor('fridge,lights,geyser')
    expect(plain).not.toBe(withGeyser)
  })

  test('every line on the result can be adjusted', async ({ page }) => {
    await open(page, '/plan?adults=2&children=1&housingMonthly=300'
      + '&appliances=fridge,lights,tv&transportMode=public&farePerTrip=0.5'
      + '&network=econet&bundleItemId=private-wifi-10gb&step=result')
    const adjust = page.locator('a:has-text("Adjust"), a:has-text("Add")')
    expect(await adjust.count()).toBeGreaterThan(0)
  })

  test('a household shortcut sets who lives there and nothing else', async ({ page }) => {
    await open(page, '/plan?household=2:2&step=home')

    // It must not land on a finished total for a household nobody described.
    const url = new URL(page.url())
    expect(url.searchParams.get('step')).toBe('home')
    for (const assumed of ['appliances', 'transportMode', 'housingMonthly', 'foodItems']) {
      expect(url.searchParams.get(assumed)).toBeNull()
    }
  })

  test('bundles are shown as real offers with names and prices', async ({ page }) => {
    await open(page, '/plan?adults=1&children=0&network=econet&step=bundle')

    const rows = page.locator('label.liz-choice')
    expect(await rows.count()).toBeGreaterThan(5)

    // A named offer, its size and its price — not an abstract tier.
    const first = await rows.first().innerText()
    expect(first).toMatch(/GB|MB/)
    expect(first).toMatch(/\$/)
    await expect(page.getByText('Private WiFi 10GB').first()).toBeVisible()
  })

  test('groceries can be searched and added from the database', async ({ page }) => {
    /* The aisles carry the three hundred things most households buy.
       Anything else in the catalogue is reachable by name — which is
       what /build had and the planner did not, and the main reason two
       flows existed. */
    await open(page, '/plan?adults=2&children=0&step=food&q=matemba')

    await expect(page.getByText(/Found for/i)).toBeVisible()
    const hit = page.locator('label.liz-pick', { hasText: /matemba/i }).first()
    await expect(hit).toBeVisible()

    await hit.click()
    await next(page)
    await expect(page).toHaveURL(/foodItems=[^&]*kapenta-matemba/)
  })

  test('searching does not empty the basket already ticked', async ({ page }) => {
    await open(page, '/plan?adults=2&step=food&foodItems=sugar&foodItems=rice&q=oil')

    const carried = page.locator('form.liz-picksearch input[name=foodItems]')
    await expect(carried).toHaveCount(2)
  })

  test('an unfindable search says so instead of returning silence', async ({ page }) => {
    await open(page, '/plan?adults=1&step=food&q=zzzqqq')
    await expect(page.getByText(/Nothing in the catalogue matches/i)).toBeVisible()
    // And it points at the one thing that would fix it.
    await expect(page.getByRole('link', { name: /tell us what it cost/i })).toBeVisible()
  })

  test('government fees lead with documents, not fine schedules', async ({ page }) => {
    await open(page, '/cost-of-living/government-fees')
    await expect(page.getByText('Common documents')).toBeVisible()
    await expect(page.getByText('Passport', { exact: true }).first()).toBeVisible()
    // The neighbouring-country link text the passport source carries.
    await expect(page.getByText(/opens official source in a new tab/)).toHaveCount(0)
  })
})

test.describe('the ZESA calculator', () => {
  /** Start from a known home: nothing ticked. */
  async function clearAll(page: Page) {
    for (const box of await page.locator('.liz-ap__box').all()) {
      if (await box.isChecked()) await box.uncheck()
    }
    await page.waitForTimeout(150)
  }

  function tile(page: Page, name: string) {
    return page.locator('.liz-ap').filter({ hasText: name })
  }

  test('never asks for units, and every appliance is a tile', async ({ page }) => {
    await open(page, '/calculators/electricity')

    /* The whole point of the page: if you knew your kWh you would not
       need it. */
    await expect(page.locator('input[name=kwh]')).toHaveCount(0)
    await expect(page.getByText(/kilowatt|kWh/i)).toHaveCount(0)

    await expect(page.locator('.liz-ap')).toHaveCount(13)
  })

  test('an appliance is adjusted in a dialog, not inline', async ({ page }) => {
    await open(page, '/calculators/electricity')
    const geyser = tile(page, 'Geyser')

    // Unticked: no controls at all, just the tile.
    await expect(geyser.locator('.liz-ap__adjust')).toHaveCount(0)

    await geyser.locator('.liz-ap__box').check()
    await expect(geyser.locator('.liz-ap__adjust')).toBeVisible()

    const dialog = geyser.locator('dialog')
    await expect(dialog).not.toBeVisible()
    await geyser.locator('.liz-ap__adjust').click()
    await expect(dialog).toBeVisible()
  })

  test('a window that crosses midnight becomes the right number of hours', async ({ page }) => {
    await open(page, '/calculators/electricity')
    await clearAll(page)

    const geyser = tile(page, 'Geyser')
    await geyser.locator('.liz-ap__box').check()
    await geyser.locator('.liz-ap__adjust').click()

    const dialog = geyser.locator('dialog')
    await dialog.locator('select').first().selectOption('20')
    await dialog.locator('select').nth(1).selectOption('6')

    // Eight at night to six in the morning is ten hours, not minus fourteen.
    await expect(dialog.locator('.liz-dlg__note')).toContainText('10 hours')
    await dialog.locator('.liz-dlg__done').click()
    await expect(geyser.locator('.liz-ap__when')).toHaveText('8pm – 6am')

    // And it survives the round trip through the query string.
    await page.locator('button[type=submit]').click()
    await page.waitForURL('**go=1**')
    expect(new URL(page.url()).searchParams.get('h_geyser')).toBe('10')
  })

  test('a suggestion card sets the hours in one tap', async ({ page }) => {
    await open(page, '/calculators/electricity')
    const lights = tile(page, 'Lights')
    await lights.locator('.liz-ap__box').check()
    await lights.locator('.liz-ap__adjust').click()

    const dialog = lights.locator('dialog')
    await dialog.getByRole('button', { name: /All night/ }).click()
    await dialog.locator('.liz-dlg__done').click()
    await expect(lights.locator('.liz-ap__when')).toHaveText('8pm – 6am')
  })

  test('no bill is shown until one is asked for', async ({ page }) => {
    await open(page, '/calculators/electricity')
    await expect(page.locator('.liz-bill')).toHaveCount(0)

    await page.locator('button[type=submit]').click()
    await page.waitForURL('**go=1**')
    await expect(page.locator('.liz-bill')).toBeVisible()
  })

  test('the household size does not inflate hours the reader chose', async ({ page }) => {
    /* The regression that made the numbers look "weirdly off": a stated
       two-hour geyser was multiplied by household size and billed as
       four, while the page went on showing two. */
    const q = 'on_geyser=1&h_geyser=2&go=1&people='
    await open(page, `/calculators/electricity?${q}1`)
    const alone = await page.locator('.liz-bill__stat-v').first().innerText()

    await open(page, `/calculators/electricity?${q}6`)
    const crowded = await page.locator('.liz-bill__stat-v').first().innerText()

    expect(crowded).toBe(alone)
  })
})
