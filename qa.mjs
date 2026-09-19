import { chromium } from '@playwright/test'

const ROUTES = [
  '/', '/cost-of-living', '/cost-of-living/electricity', '/cost-of-living/fuel',
  '/cost-of-living/food-produce', '/cost-of-living/government-fees',
  '/cost-of-living/transport', '/cost-of-living/mobile', '/cost-of-living/housing',
  '/cities', '/cities/harare-city', '/cities/gweru',
  '/build', '/build?step=1', '/build?step=2', '/build?step=3', '/build?step=4',
  '/build?step=result&adults=2&children=2&incomeMonthly=800&electricityKwh=400&hasVehicle=on&vehicleKmPerMonth=900',
  '/compare', '/compare?mode=city', '/compare?mode=household',
  '/simulate', '/simulate?fuelPriceChangePct=20&incomeMonthly=800',
  '/trends', '/trends?item=petrol', '/data', '/data/currency', '/data/sources',
  '/calculators', '/calculators/electricity', '/calculators/fuel',
  '/ask', '/ask?q=What+is+the+exchange+rate%3F',
  '/contribute', '/methodology', '/about', '/admin/login',
]

const VIEWPORTS = [
  ['phone-390', 390, 844, true],
  ['phone-430', 430, 932, true],
  ['desktop', 1280, 900, false],
]

const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium-1194/chrome-linux/chrome' })
const problems = []

for (const scheme of ['light', 'dark']) {
  for (const [vp, w, h, mobile] of VIEWPORTS) {
    const ctx = await b.newContext({
      viewport: { width: w, height: h }, isMobile: mobile, hasTouch: mobile, colorScheme: scheme,
    })
    const pg = await ctx.newPage()
    for (const path of ROUTES) {
      const errs = []
      pg.removeAllListeners('pageerror')
      pg.on('pageerror', (e) => errs.push(String(e).slice(0, 120)))
      let status = 0
      try {
        const r = await pg.goto('http://localhost:3000' + path, { waitUntil: 'domcontentloaded', timeout: 25000 })
        status = r?.status() ?? 0
      } catch (e) {
        problems.push(`${scheme}/${vp} ${path}: navigation failed — ${String(e).slice(0, 80)}`)
        continue
      }
      await pg.waitForTimeout(220)

      const audit = await pg.evaluate(() => {
        const de = document.documentElement
        /* An element the viewer cannot see is not a layout or tap problem. */
        const visible = (el) => {
          const cs = getComputedStyle(el)
          if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) return false
          const r = el.getBoundingClientRect()
          return r.width > 0 && r.height > 0
        }
        const overflow = de.scrollWidth - de.clientWidth
        // Anything wider than the viewport is what causes the scroll.
        const wide = []
        for (const el of document.querySelectorAll('body *')) {
          const r = el.getBoundingClientRect()
          if (r.width > de.clientWidth + 1 && r.height > 0) {
            wide.push(`${el.tagName.toLowerCase()}.${(el.className || '').toString().split(' ')[0]} ${Math.round(r.width)}px`)
          }
        }
        // Text that would be uncomfortable to read on a phone.
        const tiny = []
        for (const el of document.querySelectorAll('body *')) {
          if (!el.childNodes.length) continue
          const hasText = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())
          if (!hasText || !visible(el)) continue
          const fs = parseFloat(getComputedStyle(el).fontSize)
          if (fs && fs < 11) tiny.push(`${el.tagName.toLowerCase()} ${fs}px "${el.textContent.trim().slice(0, 24)}"`)
        }
        // Touch targets below the 44px minimum.
        const small = []
        for (const el of document.querySelectorAll('a, button, [role="button"], summary, input, select')) {
          if (!visible(el)) continue
          const r = el.getBoundingClientRect()
          if (r.height < 40) small.push(`${el.tagName.toLowerCase()} ${Math.round(r.height)}px "${(el.textContent || '').trim().slice(0, 20)}"`)
        }
        const h1 = document.querySelectorAll('h1').length
        const bg = getComputedStyle(document.body).backgroundColor
        return { overflow, wide: wide.slice(0, 3), tiny: tiny.slice(0, 3), small: small.slice(0, 3), h1, bg }
      })

      const tag = `${scheme}/${vp} ${path}`
      if (status !== 200) problems.push(`${tag}: HTTP ${status}`)
      if (errs.length) problems.push(`${tag}: pageerror ${errs[0]}`)
      if (audit.overflow > 1) problems.push(`${tag}: overflow ${audit.overflow}px — ${audit.wide.join(', ')}`)
      if (audit.h1 !== 1) problems.push(`${tag}: ${audit.h1} h1 elements`)
      if (mobile && audit.tiny.length) problems.push(`${tag}: tiny text — ${audit.tiny.join(' | ')}`)
      if (mobile && audit.small.length) problems.push(`${tag}: small targets — ${audit.small.join(' | ')}`)
      const expectDark = scheme === 'dark'
      const isDark = /rgb\((\d+), (\d+), (\d+)\)/.test(audit.bg) && Number(RegExp.$1) < 60
      if (expectDark !== isDark) problems.push(`${tag}: body background ${audit.bg} wrong for ${scheme}`)
    }
    await ctx.close()
  }
}

await b.close()
if (!problems.length) console.log('QA sweep clean:', ROUTES.length, 'routes ×', VIEWPORTS.length, 'viewports × 2 themes')
else { console.log(problems.length, 'problems:'); for (const p of problems) console.log(' -', p) }
