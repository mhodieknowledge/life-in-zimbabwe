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
  '/cities', '/cities/harare-city',
  '/compare', '/compare?from=harare-city&to=kadoma&household=1:0',
  '/compare/harare-city/kadoma?household=1:0', '/products', '/products?aisle=staples',
  '/trends', '/data', '/data/currency',
  '/calculators', '/calculators/electricity', '/calculators/fuel',
  '/ask', '/contribute', '/about',
  // Every question in the planner, each of which is its own screen.
  '/plan', '/plan?step=area', '/plan?step=who', '/plan?step=food',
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

test('the homepage leads with the question, not the catalogue', async ({ page }) => {
  await open(page, '/')

  /* The product is "tell me what my life will cost", not "browse a price
     database". The homepage had drifted into the second: category tiles
     with counts, a movers grid, and the number of observations as the
     headline fact. */
  await expect(page.getByRole('heading', { level: 1 })).toContainText(/really cost you/i)
  await expect(page.locator('form[action="/ask"] input[name=q]')).toBeVisible()

  /* The hero's call to action points at the form on this page rather
     than at the planner's first question. It used to send the reader
     away to a nine-screen wizard to do the thing the button offered;
     the four answers that matter now live here. */
  await expect(page.locator('.liz-vhero a[href="#start"]')).toBeVisible()

  /* The questions wait behind a button. Four selects sitting open on
     arrival read as a form to fill in before the page will talk to you;
     as a button they read as an offer. It is a <details>, so it works
     with no JavaScript at all. */
  const starter = page.locator('#start form[action="/plan"]')
  const opener = page.locator('.liz-starter__open')
  await expect(opener).toBeVisible()
  await expect(opener).toContainText(/simulate your life in zim/i)
  await expect(starter.locator('select[name=cityId]')).toBeHidden()

  await opener.click()

  /* And what opens is a real form: four fields and a submit that
     produces a budget, not a card that links somewhere else. */
  await expect(starter.locator('select[name=cityId]')).toBeVisible()
  await expect(starter.locator('select[name=household]')).toBeVisible()
  await expect(starter.locator('select[name=tenure]')).toBeVisible()
  await expect(starter.locator('button[type=submit]')).toBeVisible()

  /* The hero is a photograph of Zimbabwe, not a gradient. A page about
     living somewhere should look like the place. It rotates through
     several, so the assertion is on the first frame — the one that is
     preloaded and the one a reader sees on arrival. */
  const heroFrames = page.locator('.liz-vhero__img img')
  await expect(heroFrames.first()).toBeVisible()
  expect(await heroFrames.count()).toBeGreaterThan(1)

  /* Every major city is offered, not only the two we hold suburbs for.
     This used to be a rail of ten photographed cities under three
     separate disclaimers — the order is not a ranking, rent is the only
     line that differs, the band is compiled not observed — which is
     what a section looks like when it cannot honestly do the job it is
     shaped for. The choice survives as the form's first field. */
  const cityOptions = page.locator('#start select[name=cityId] option')
  expect(await cityOptions.count()).toBeGreaterThanOrEqual(8)

  // The category catalogue belongs on Explore, not here.
  await expect(page.locator('.liz-grid-movers')).toHaveCount(0)
  await expect(page.getByText(/browse what things cost/i)).toHaveCount(0)

  /* The price count may appear as proof at the foot of the page, but not
     as the thing the page is about. */
  const body = await page.evaluate(() => document.body.innerText)
  const headline = body.slice(0, body.indexOf('Or start from') >= 0 ? body.indexOf('Or start from') : 600)
  expect(headline).not.toMatch(/\d{3,} (prices|observations)/i)
})

test.describe('the front page works out a month', () => {
  test('labels a stranger\'s month as an example, and recomputes when it is changed', async ({ page }) => {
    await open(page, '/')

    /* Nothing is known about this reader, so the figure must not be
       offered as theirs. */
    const picture = page.locator('.liz-picture')
    await expect(picture.locator('.liz-picture__eyebrow')).toHaveText(/an example/i)
    await expect(picture.getByRole('heading', { level: 2 })).toContainText(/a month in/i)

    // A band with a grade, never a bare figure to the cent.
    const figure = picture.locator('.liz-picture__figure')
    await expect(figure).toContainText('–')
    await expect(figure).not.toContainText(/\.\d\d/)
    await expect(picture.locator('.liz-picture__grade')).toContainText(/confidence|no data/i)

    /* One city, and a way into simulating your own.

       There were city and household switchers here, which made the
       section a second planner competing with the real one and ran it
       to a full phone screen and a half. Choosing between cities is
       what /compare is for; this section's job is to show one month
       honestly and offer to work out the reader's. */
    await expect(picture.locator('.liz-switcher__chip')).toHaveCount(0)
    await expect(picture.getByRole('link', { name: /simulate a life in zim/i })).toBeVisible()

    /* Every line carries a band, not a single figure, and the gaps are
       named rather than absorbed into the total. */
    await expect(picture.locator('.liz-picture__line').first()).toBeVisible()
    await expect(picture.locator('.liz-picture__gaps')).toContainText(/not (in this figure|collected)/i)
  })

  test('opens on the household the planner was last given', async ({ browser }) => {
    const ctx = await browser.newContext()
    const page = await ctx.newPage()

    /* Produce a real plan, which is what writes the situation down. The
       write happens on hydration, so wait for the cookie rather than for
       a fixed number of milliseconds. */
    await open(page, '/plan?cityId=bulawayo-city&household=2:2&lifestyle=balanced&step=result')
    await expect
      .poll(async () => (await ctx.cookies()).some((c) => c.name === 'liz-situation'), { timeout: 10_000 })
      .toBe(true)

    await open(page, '/')

    const picture = page.locator('.liz-picture')
    await expect(picture.locator('.liz-picture__eyebrow')).toHaveText(/your situation/i)
    await expect(picture.getByRole('heading', { level: 2 })).toContainText(/your month in bulawayo/i)
    await expect(picture.locator('.liz-picture__who')).toContainText('2 adults · 2 children')

    // And it can be forgotten again from the page that remembered it.
    await picture.getByRole('button', { name: /not you/i }).click()
    await expect(page.locator('.liz-picture__eyebrow')).toHaveText(/an example/i)
    await ctx.close()
  })

  test('never shows a total without saying what the total leaves out', async ({ page }) => {
    await open(page, '/')

    /* Water and home internet are not collected, and rent is a reference
       band. A figure that quietly omitted them would be wrong by more
       than everything else combined. */
    const picture = page.locator('.liz-picture')
    await expect(picture.locator('.liz-picture__gaps')).toBeVisible()
    await expect(picture.locator('.liz-picture__gaps')).toContainText(/not collected|not in this figure/i)
  })

  test('a price movement carries where it was seen, when, and by whom', async ({ page }) => {
    await open(page, '/')

    const cards = page.locator('.liz-change')
    const n = await cards.count()
    test.skip(n === 0, 'no two-period price history in this database')

    const first = cards.first()
    // A percentage with no price, date or source behind it is a rumour.
    await expect(first.locator('.liz-change__price')).toContainText(/\$/)
    await expect(first.locator('.liz-change__since')).toContainText(/up from|down from/i)
    await expect(first.locator('.liz-change__meta')).toContainText(/seen/i)

    /* Single products moving are not inflation, and the page has to say
       so where a reader could confuse the two. */
    await expect(page.getByText(/that is not inflation/i)).toBeVisible()
  })

  test('the simulator is a way in, not the product', async ({ page }) => {
    await open(page, '/')

    /* "Open the Simulator" told the reader to go and operate machinery.
       The front page offers the job instead, and the engine stays under
       it where it belongs. */
    const body = await page.evaluate(() => document.body.innerText)
    expect(body).not.toMatch(/open the simulator/i)
    await expect(
      page.locator('.liz-vhero').getByText(/work out my costs|see your month/i),
    ).toBeVisible()
  })
})

test('a plan says what is driving the cost and what would change it', async ({ page }) => {
  await open(page, '/plan?cityId=harare-city&suburbId=hre-borrowdale&adults=2&children=2'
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
  await open(page, '/plan?cityId=bulawayo-city&suburbId=byo-kumalo&household=2:2&lifestyle=balanced&step=result')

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

test('choosing two cities opens a comparison with an address of its own', async ({ page }) => {
  /* Three pages ago this was a matrix of rate-basis columns over COICOP
     rows. Two pages ago it was every city ranked cheapest first, which
     answered a question almost nobody arrives with and answered it in
     the most confident format available — a league table built on rent
     bands. Then it was a form with the answer underneath it, which put
     the thing the reader came for halfway down the screen and gave the
     comparison no URL to send to anybody.

     Now: /compare asks, /compare/a/b answers. */
  await open(page, '/compare')
  await expect(page.getByRole('heading', { level: 1 })).toContainText(/here, or there/i)

  await page.selectOption('select[name=from]', 'harare-city')
  await page.selectOption('select[name=to]', 'bulawayo-city')
  await page.selectOption('select[name=household]', '2:2')
  await page.getByRole('button', { name: 'Compare these two' }).click()

  await page.waitForURL(/\/compare\/harare-city\/bulawayo-city/)
  await expect(page.getByRole('heading', { level: 1 })).toContainText(/Harare.*Bulawayo/i)

  /* The ranking survives, but not as the answer: it stays behind a
     disclosure on the asking page, under its own caveat. */
  await open(page, '/compare')
  await expect(page.getByText(/every city we can price/i)).toBeVisible()
})

test('an old compare link still lands on the answer', async ({ page }) => {
  /* Every link already in the wild — from a city page, from the front
     page, from a two-year-old message — is a query string on /compare.
     Those must resolve, not 404. */
  await open(page, '/compare?from=harare-city&to=kadoma&household=2:2')
  await expect(page).toHaveURL(/\/compare\/harare-city\/kadoma/)

  // And the household the link carried survives the redirect.
  await expect(page.getByText('Family with children')).toBeVisible()
})

test('the comparison is a table, read line by line', async ({ page }) => {
  await open(page, '/compare/harare-city/bulawayo-city?household=2:2')

  // Both cities head their own column.
  const head = page.locator('.liz-cmptable__head')
  await expect(head).toContainText('Harare')
  await expect(head).toContainText('Bulawayo')

  // The lines a person weighs, named in words rather than codes.
  for (const line of ['Housing', 'Food', 'Transport']) {
    await expect(page.getByText(line, { exact: true }).first()).toBeVisible()
  }
  await expect(page.getByText(/COICOP|rate basis/i)).toHaveCount(0)

  // Swapping the two is a link, so it has a URL as well.
  await page.getByRole('link', { name: /swap them round/i }).click()
  await page.waitForURL(/\/compare\/bulawayo-city\/harare-city/)
})

test('a city nobody holds prices for is not a comparison', async ({ page }) => {
  /* Rather than an empty table or a page of dashes: the route does not
     exist, and says so. */
  const res = await page.goto('/compare/harare-city/atlantis')
  expect(res?.status()).toBe(404)
})

test('compare never turns a missing category into a difference of zero', async ({ page }) => {
  /* Water and home internet are not collected for anywhere in Zimbabwe.
     A comparison that showed them as "US$0 difference" would be
     claiming the two cities charge alike for something we have never
     priced — the exact failure the whole page exists to avoid. */
  await open(page, '/compare/harare-city/bulawayo-city?household=2:2')

  const water = page.locator('.liz-cmptable__row').filter({ hasText: 'Water' })
  await expect(water.getByText('Not held', { exact: true })).toBeVisible()
  await expect(water.getByText('Not shown')).toBeVisible()

  /* And a line that IS identical on both sides says why it is identical,
     rather than letting the reader read it as a measured finding. */
  await expect(page.getByText(/one national figure/i).first()).toBeVisible()
})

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

test('changing city changes the suburb list, and never keeps the old suburb', async ({ page }) => {
  /* The bug this guards: city and suburb used to be two selects in one
     GET form, so the suburb list was rendered from the city submitted
     last time. Pick Harare and you were still offered Bulawayo's
     suburbs — and a Bulawayo suburb carried into a Harare plan priced
     rent for the wrong city without saying so. */
  await open(page, '/plan?cityId=harare-city&step=area')
  const options = page.locator('select[name=suburbId] option')
  await expect(options.filter({ hasText: 'Borrowdale' })).toHaveCount(1)
  await expect(options.filter({ hasText: 'Kumalo' })).toHaveCount(0)

  // A suburb from the other city is dropped rather than carried.
  await open(page, '/plan?cityId=harare-city&suburbId=byo-kumalo&step=area')
  await expect(page.locator('select[name=suburbId]')).toHaveValue('')
  await expect(page.locator('input[type=hidden][name=suburbId]')).toHaveCount(0)
})

test('the planner asks for each part instead of assuming it', async ({ page }) => {
  // Every question is its own screen, and the phone bundles are the real
  // collected packages for the network chosen on the screen before.
  for (const [step, heading] of [
    ['city', /which city/i],
    ['who', /who are you planning for/i],
    ['power', /what do you run at home/i],
    ['travel', /how do you get around/i],
  ] as const) {
    await open(page, `/plan?cityId=harare-city&step=${step}`)
    await expect(page.getByRole('heading', { level: 1 })).toContainText(heading)
  }

  await open(page, '/plan?cityId=harare-city&network=econet&step=bundle')
  // Sizes read as people buy them, not as raw fractions of a gigabyte.
  await expect(page.getByText(/\d+ MB|\d+(\.\d+)? GB/).first()).toBeVisible()
  await expect(page.getByText('0.1171875')).toHaveCount(0)
})

test('a budget missing a major category says so above the number', async ({ page }) => {
  // Mutare holds no housing ranges, so rent cannot be estimated there.
  await open(page, '/plan?cityId=mutare&household=2:2&lifestyle=balanced&step=result')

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
  await open(page, '/plan?cityId=harare-city&adults=2&children=2&incomeMonthly=800'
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
    // Renamed to the planner's key, and its tier translated.
    expect(url.searchParams.get('cityId')).toBe('bulawayo-city')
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

test('changing the household changes what compare reports', async ({ page }) => {
  /* This replaces a test that asserted a rate-basis column matrix. That
     matrix is gone on purpose: comparing the official rate against the
     cash rate is an engine question, not the question someone choosing a
     city is asking. What must still hold is that the answer responds to
     the household. */
  await open(page, '/compare/harare-city/bulawayo-city?household=1:0')
  const alone = await page.locator('.liz-verdict__figure').first().innerText()

  await open(page, '/compare/harare-city/bulawayo-city?household=2:2')
  const family = await page.locator('.liz-verdict__figure').first().innerText()

  expect(family).not.toBe(alone)
})

/* The page that answered "change one thing, see what moves" is gone; the
   question is not. It is answered on the planner's result, by levers that
   each state the month they would produce — covered by "a plan says what
   is driving the cost and what would change it" above — and by the
   assistant's `simulate` tool, whose engine is covered directly in
   tests/calc.test.ts. */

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
  await expect.poll(async () => page.locator('.liz-typing').count(), { timeout: MODEL_WAIT }).toBe(0)

  /* Matched loosely on purpose. There are a dozen ways to say "we do
     not know this", and pinning the test to six of them makes it fail
     when the model picks a seventh — which is a change of wording, not
     a change of behaviour. What must hold is that it says it cannot
     give the figure. */
  const declines =
    /do(?:es)? not (?:hold|have|track|know)|don'?t (?:hold|have|track|know)|not held|no current price|no data|will not guess|cannot (?:provide|look up|give|tell|confirm)|can'?t (?:provide|look up|give|tell|confirm)|unable to/i
  await expect(page.locator('.liz-msg--assistant').first()).toContainText(declines)

  /* And the decline is a real one: nothing in it was flagged as a
     figure the grounding check could not trace, because there is no
     figure in it to trace. */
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
  for (const path of ['/', '/cost-of-living/government-fees', '/plan?step=area', '/compare', '/ask', '/data']) {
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

  const menu = page.locator('.liz-menu')
  await expect(menu).toBeHidden()

  await page.locator('.liz-menu-btn').click()
  await expect(menu).toBeVisible()
  /* Destinations are tiles in a grid, not rows in a column. */
  expect(await menu.locator('.liz-menu__tile').count()).toBeGreaterThanOrEqual(8)
  await expect(menu.getByRole('link', { name: /explore/i }).first()).toBeVisible()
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

    // The control reports when its handler is live; clicking before that
    // lands on inert markup and silently does nothing.
    await expect(page.locator('.liz-theme--compact')).toHaveAttribute('data-ready', 'true')
    await page.locator('.liz-theme--compact .liz-theme__opt[aria-label="Light"]').click()
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
    expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(255, 255, 255)')

    await page.reload({ waitUntil: 'domcontentloaded' })
    // Read before any effect could have run: the pre-paint script must have
    // already applied it, or the page flashes the wrong theme.
    expect(await page.evaluate(() => document.documentElement.getAttribute('data-theme'))).toBe('light')

    await expect(page.locator('.liz-theme--compact')).toHaveAttribute('data-ready', 'true')
    await page.locator('.liz-theme--compact .liz-theme__opt[aria-label="System"]').click()
    await expect(page.locator('html')).not.toHaveAttribute('data-theme', 'light')
    expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(18, 18, 18)')
    await ctx.close()
  })

  test('the control is reachable on a phone, in the menu', async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
    const page = await ctx.newPage()
    await open(page, '/')

    // The compact header control is hidden at phone width by design.
    await expect(page.locator('.liz-theme--compact')).toBeHidden()

    await page.locator('.liz-menu-btn').click()
    const drawerControl = page.locator('.liz-menu__foot .liz-theme')
    await expect(drawerControl).toBeVisible()
    await expect(drawerControl).toHaveAttribute('data-ready', 'true')
    await drawerControl.locator('.liz-theme__opt', { hasText: 'Dark' }).click()
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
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
    await open(page, `/plan?cityId=bulawayo-city&adults=${adults}&children=${children}&step=food`)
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
      await open(page, '/plan?cityId=harare-city&adults=2&children=2&transportMode=public'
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
      await open(page, `/plan?cityId=bulawayo-city&adults=${adults}&children=${children}`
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
      await open(page, `/plan?cityId=harare-city&adults=${adults}&children=0`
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
    await open(page, '/plan?cityId=harare-city&adults=1&children=0&network=econet'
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
      await open(page, '/plan?cityId=bulawayo-city&adults=2&children=2'
        + `&appliances=${appliances}&transportMode=walk&step=result`)
      return page.locator('.liz-list > div', { hasText: 'Electricity' }).first().innerText()
    }

    const plain = await billFor('fridge,lights')
    const withGeyser = await billFor('fridge,lights,geyser')
    expect(plain).not.toBe(withGeyser)
  })

  test('every line on the result can be adjusted', async ({ page }) => {
    await open(page, '/plan?cityId=harare-city&adults=2&children=1&housingMonthly=300'
      + '&appliances=fridge,lights,tv&transportMode=public&farePerTrip=0.5'
      + '&network=econet&bundleItemId=private-wifi-10gb&step=result')
    const adjust = page.locator('a:has-text("Adjust"), a:has-text("Add")')
    expect(await adjust.count()).toBeGreaterThan(0)
  })

  test('a household shortcut sets who lives there and nothing else', async ({ page }) => {
    await open(page, '/plan?household=2:2&step=city')

    // It must not land on a finished total for a household nobody described.
    const url = new URL(page.url())
    expect(url.searchParams.get('step')).toBe('city')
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
    await open(page, '/plan?cityId=harare-city&adults=2&children=0&step=food&q=matemba')

    await expect(page.getByText(/Found for/i)).toBeVisible()
    const hit = page.locator('label.liz-pick', { hasText: /matemba/i }).first()
    await expect(hit).toBeVisible()

    await hit.click()
    await next(page)
    await expect(page).toHaveURL(/foodItems=[^&]*kapenta-matemba/)
  })

  test('searching does not empty the basket already ticked', async ({ page }) => {
    await open(page, '/plan?cityId=harare-city&adults=2&step=food&foodItems=sugar&foodItems=rice&q=oil')

    const carried = page.locator('form.liz-picksearch input[name=foodItems]')
    await expect(carried).toHaveCount(2)
  })

  test('an unfindable search says so instead of returning silence', async ({ page }) => {
    await open(page, '/plan?cityId=harare-city&adults=1&step=food&q=zzzqqq')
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
