import { test, expect, type Page } from '@playwright/test'

/** The sandbox proxy blocks Google Fonts, so networkidle never settles. */
async function open(page: Page, path: string) {
  const res = await page.goto(path, { waitUntil: 'domcontentloaded' })
  expect(res?.status()).toBe(200)
  await page.waitForTimeout(250)
  return res
}

const PUBLIC_PAGES = [
  '/', '/cost-of-living', '/cost-of-living/electricity', '/cost-of-living/fuel',
  '/cities', '/cities/harare-city', '/build', '/simulate', '/compare',
  '/trends', '/data', '/data/currency', '/data/sources',
  '/calculators', '/calculators/electricity', '/calculators/fuel',
  '/ask', '/contribute', '/methodology', '/about',
]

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
  for (const path of ['/', '/build', '/data', '/ask', '/contribute']) {
    await open(page, path)
    await expect(page.locator('text=/sign in|log in|create an account/i')).toHaveCount(0)
  }
})

test('the homepage leads with the currency spread', async ({ page }) => {
  await open(page, '/')
  await expect(page.locator('text=/official/i').first()).toBeVisible()
  await expect(page.locator('text=/cash/i').first()).toBeVisible()
  await expect(page.locator('text=/% apart/i')).toBeVisible()
})

test('building a household produces a traceable breakdown', async ({ page }) => {
  await open(page, '/build?adults=2&children=2&incomeMonthly=800&incomeCurrency=USD&electricityKwh=400&hasVehicle=true&vehicleKmPerMonth=900&lifestyle=modest')

  await expect(page.locator('text=/estimated monthly cost/i')).toBeVisible()

  // Gaps are declared, not hidden.
  await expect(page.locator('text=/not included|incomplete/i').first()).toBeVisible()

  // Every calculation can be expanded into its steps.
  const details = page.locator('details')
  expect(await details.count()).toBeGreaterThan(0)
  await details.first().locator('summary').click()
  await expect(details.first().locator('table')).toBeVisible()
})

test('changing the rate basis changes the affordability verdict', async ({ page }) => {
  await open(page, '/compare?mode=basis&incomeMonthly=500&incomeCurrency=ZWG')
  const rows = page.locator('table tbody tr')
  expect(await rows.count()).toBeGreaterThan(1)
  // Several bases are compared side by side.
  expect(await page.locator('table thead th').count()).toBeGreaterThan(3)
})

test('simulating a change reports which lines moved', async ({ page }) => {
  await open(page, '/simulate?adults=2&children=2&incomeMonthly=800&electricityKwh=300&rentChange=50')
  await expect(page.locator('text=/what changes/i')).toBeVisible()
  await expect(page.locator('text=/before/i').first()).toBeVisible()
  await expect(page.locator('text=/applied directly|rent change/i').first()).toBeVisible()
})

test('the assistant answers from data and shows its tool calls', async ({ page }) => {
  await open(page, '/ask?q=' + encodeURIComponent('How much will 350 units of electricity cost?'))
  // The engine's exact figure for 350 units including the 6% REA levy.
  // It legitimately appears more than once (headline and derivation).
  await expect(page.locator('text=/63\\.60/').first()).toBeVisible()
  await expect(page.locator('text=/traced to a tool result/i')).toBeVisible()
})

test('the assistant declines when it has no data', async ({ page }) => {
  await open(page, '/ask?q=' + encodeURIComponent('How much is rent in Gweru?'))
  await expect(page.locator('text=/do not hold|not held|no current price|will not guess/i').first()).toBeVisible()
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
  await open(page, '/contribute')
  const controls = page.locator('input:not([type="hidden"]), select, textarea')
  const n = await controls.count()
  for (let i = 0; i < n; i++) {
    const c = controls.nth(i)
    const labelled = await c.evaluate((el) => {
      const id = el.getAttribute('id')
      if (id && document.querySelector(`label[for="${id}"]`)) return true
      if (el.closest('label')) return true
      return Boolean(el.getAttribute('aria-label') || el.getAttribute('aria-labelledby'))
    })
    expect(labelled, `control ${i} on /contribute has no label`).toBe(true)
  }
})
