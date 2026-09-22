import { chromium } from 'playwright'
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium-1194/chrome-linux/chrome' })
const p = await b.newPage({ viewport: { width: 420, height: 900 } })
await p.goto('http://localhost:3000/plan', { waitUntil: 'domcontentloaded' })
for (let i = 0; i < 12; i++) {
  const h = await p.locator('h1').first().innerText().catch(() => '?')
  const eyebrow = await p.locator('.liz-pageheader__eyebrow, [class*=eyebrow]').first().innerText().catch(() => '')
  console.log(String(i).padStart(2), eyebrow.padEnd(18), h)
  const next = p.locator('button[type=submit]').first()
  if (!(await next.count())) break
  await next.click()
  await p.waitForLoadState('domcontentloaded')
  if (await p.locator('.t-metric-xl').count()) {
    console.log('   → result:', await p.locator('.t-metric-xl').first().innerText())
    break
  }
}
await b.close()
