/**
 * Print the manuscript's HTML to PDF with headless Chromium.
 *   node research/beyond-inflation/scripts/pdf.mjs in.html out.pdf
 */
import { chromium } from 'playwright'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { existsSync } from 'node:fs'

const [, , input, output] = process.argv
// Use a preinstalled Chromium when Playwright's own build is absent (CHROMIUM_PATH overrides).
const executablePath = process.env.CHROMIUM_PATH || (existsSync('/opt/pw-browsers/chromium-1194/chrome-linux/chrome') ? '/opt/pw-browsers/chromium-1194/chrome-linux/chrome' : undefined)
const browser = await chromium.launch(executablePath ? { executablePath } : {})
const page = await browser.newPage()
await page.goto(pathToFileURL(resolve(input)).href, { waitUntil: 'load' })
await page.pdf({
  path: output,
  format: 'A4',
  margin: { top: '22mm', bottom: '22mm', left: '22mm', right: '22mm' },
  displayHeaderFooter: true,
  headerTemplate: '<span></span>',
  footerTemplate: '<div style="font-size:8px;width:100%;text-align:center;color:#555;font-family:serif"><span class="pageNumber"></span></div>',
  printBackground: true,
})
await browser.close()
