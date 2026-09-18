import { chromium } from '@playwright/test'
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium-1194/chrome-linux/chrome' })
const pages = process.argv[2].split(',')
for (const p of pages) {
  const name = p.replace(/[\/]/g,'_')||'home'
  for (const [label,w,h] of [['desktop',1280,900],['mobile',390,844]]) {
    const ctx = await b.newContext({ viewport:{width:w,height:h}, deviceScaleFactor:1 })
    const pg = await ctx.newPage()
    const errs = []
    pg.on('console', m => m.type()==='error' && errs.push(m.text()))
    pg.on('pageerror', e => errs.push(String(e)))
    const r = await pg.goto('http://localhost:3000'+p, { waitUntil:'domcontentloaded', timeout:30000 })
    await pg.waitForTimeout(1200)
    await pg.screenshot({ path:`/tmp/shots/${name}-${label}.png`, fullPage: label==='desktop' })
    const overflow = await pg.evaluate(()=>document.documentElement.scrollWidth > document.documentElement.clientWidth+1)
    console.log(`${p} ${label}: HTTP ${r.status()} overflow=${overflow} errors=${errs.length}${errs.length?' :: '+errs.slice(0,2).join(' | '):''}`)
    await ctx.close()
  }
}
await b.close()
