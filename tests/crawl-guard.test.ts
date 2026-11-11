import { describe, expect, it } from 'vitest'
import { MAX_BASKET_ITEMS, isForgedReferer, isOversized, isProbe, isReaderState, isRobot, refuseCrawler } from '@/lib/crawl-guard'

const CHROME = 'Mozilla/5.0 (Linux; Android 13; SM-A145F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36'
const CUBOT = 'Mozilla/5.0 (Linux; Android 11; CUBOT_X30) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36'
const GOOGLE = 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)'
const GPT = 'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; GPTBot/1.2; +https://openai.com/gptbot)'
const WHATSAPP = 'WhatsApp/2.23.20.0 A'

const q = (s: string) => new URLSearchParams(s)

describe('isRobot', () => {
  it('knows crawlers and HTTP libraries', () => {
    for (const ua of [GOOGLE, GPT, 'python-requests/2.31', 'curl/8.4.0', 'Go-http-client/1.1', 'Bytespider', 'Mozilla/5.0 HeadlessChrome/120']) {
      expect(isRobot(ua), ua).toBe(true)
    }
  })
  it('treats a missing user agent as a robot', () => {
    expect(isRobot(null)).toBe(true)
    expect(isRobot('')).toBe(true)
  })
  it('leaves people and link previews alone', () => {
    for (const ua of [CHROME, CUBOT, WHATSAPP, 'facebookexternalhit/1.1', 'TelegramBot (like TwitterBot)']) {
      expect(isRobot(ua), ua).toBe(false)
    }
  })
})

describe('isReaderState', () => {
  it('is a basket, a search or a plan', () => {
    expect(isReaderState('/products', q('foodItems=a,b'))).toBe(true)
    expect(isReaderState('/products', q('q=rice'))).toBe(true)
    expect(isReaderState('/products', q('aisle=dairy&q_milk=2'))).toBe(true)
    expect(isReaderState('/plan', q('adults=2'))).toBe(true)
    expect(isReaderState('/plan', q('open=food'))).toBe(true)
    expect(isReaderState('/ask/plain', q('q=bread'))).toBe(true)
  })
  it('is not a page anybody could link to', () => {
    expect(isReaderState('/products', q(''))).toBe(false)
    expect(isReaderState('/products', q('aisle=dairy&p=3'))).toBe(false)
    expect(isReaderState('/trends', q('item=white-bread'))).toBe(false)
    expect(isReaderState('/plan', q(''))).toBe(false)
    expect(isReaderState('/plan', q('utm_source=whatsapp&fbclid=x'))).toBe(false)
    expect(isReaderState('/data/currency', q('c=usd&range=1y'))).toBe(false)
  })
})

describe('refuseCrawler', () => {
  it('refuses a crawler on a basket, and nobody else', () => {
    expect(refuseCrawler('/products', q('foodItems=7up-soft-drink@2l'), GPT)).toBe(true)
    expect(refuseCrawler('/products', q('foodItems=7up-soft-drink@2l'), CHROME)).toBe(false)
    expect(refuseCrawler('/plan', q('foodItems=a'), WHATSAPP)).toBe(false)
    expect(refuseCrawler('/products', q('aisle=dairy'), GOOGLE)).toBe(false)
    expect(refuseCrawler('/', q(''), GOOGLE)).toBe(false)
  })
})

describe('isForgedReferer', () => {
  it('catches an origin with no path, which no browser sends', () => {
    expect(isForgedReferer('https://www.zimindex.co.zw')).toBe(true)
    expect(isForgedReferer('http://example.com')).toBe(true)
  })
  it('leaves real referrers alone', () => {
    expect(isForgedReferer(null)).toBe(false)
    expect(isForgedReferer('')).toBe(false)
    expect(isForgedReferer('https://www.zimindex.co.zw/')).toBe(false)
    expect(isForgedReferer('https://www.zimindex.co.zw/products?aisle=dairy')).toBe(false)
    expect(isForgedReferer('android-app://com.whatsapp/')).toBe(false)
  })
  it('refuses the scraper on a basket even with a browser user agent', () => {
    const url = q('foodItems=activ-8-blue-berry-blast@0.5l,8pm-whiskey-original-fire-honey@1ct')
    expect(refuseCrawler('/products', url, CHROME, 'https://www.zimindex.co.zw')).toBe(true)
    expect(refuseCrawler('/products', url, CHROME, 'https://www.zimindex.co.zw/products')).toBe(false)
    expect(refuseCrawler('/products', q(''), CHROME, 'https://www.zimindex.co.zw')).toBe(false)
  })
})

describe('isProbe', () => {
  it('knows what scanners try', () => {
    for (const p of ['/wp-admin/', '/wp-login.php', '/xmlrpc.php', '/.env', '/.git/config', '/index.php', '/cgi-bin/x', '/phpmyadmin']) expect(isProbe(p), p).toBe(true)
  })
  it('leaves the site alone', () => {
    for (const p of ['/', '/products', '/plan', '/cost-of-living/bread', '/research/files/a.csv', '/data/currency']) expect(isProbe(p), p).toBe(false)
  })
})

describe('isOversized', () => {
  it('allows a real basket and refuses an absurd one', () => {
    const ids = (n: number) => Array.from({ length: n }, (_, i) => `item-${i}@1kg`).join(',')
    const ok = q(`foodItems=${ids(MAX_BASKET_ITEMS)}`)
    const big = q(`foodItems=${ids(MAX_BASKET_ITEMS + 1)}`)
    expect(isOversized(ok, ok.toString().length)).toBe(false)
    expect(isOversized(big, 100)).toBe(true)
    expect(isOversized(q('aisle=dairy'), 9000)).toBe(true)
  })
})
