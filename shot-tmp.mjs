import { chromium } from 'playwright'
const [url, out, width = '390', full = 'true'] = process.argv.slice(2)
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium-1194/chrome-linux/chrome' })
const p = await b.newPage({ viewport: { width: Number(width), height: 1000 }, deviceScaleFactor: 2 })
await p.goto(url, { waitUntil: 'networkidle' })
await p.screenshot({ path: out, fullPage: full === 'true' })
await b.close()
console.log('done')
