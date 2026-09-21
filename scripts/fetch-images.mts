/**
 * Fetch Zimbabwe photography from Wikimedia Commons.
 *
 * The homepage needs to look like Zimbabwe, not like a dashboard, and
 * that means real photographs. Commons is the one large library where the
 * licence is explicit per file and permissive enough to redistribute, so
 * this queries it by category, keeps only files whose licence allows
 * reuse, downloads an optimised copy into the repository, and records the
 * author and licence for each one.
 *
 * Nothing is hotlinked. A remote URL in the markup would put the
 * homepage's appearance at the mercy of someone else's server and their
 * file-rename policy.
 *
 * Re-running is safe: a slot that already has a file is skipped unless
 * --force is passed.
 */
import { mkdir, writeFile, readFile, access } from 'node:fs/promises'
import { join } from 'node:path'
import sharp from 'sharp'

const UA = 'LifeInZimBot/1.0 (https://lifeinzim.co.zw; info@afcl.africa) image-fetch'
const API = 'https://commons.wikimedia.org/w/api.php'
const OUT = 'public/images/home'
const MANIFEST = 'public/images/home/credits.json'

/** Licences whose terms permit redistribution with attribution. */
const ALLOWED = /^(cc0|cc[- ]by([- ]sa)?([- ][0-9.]+)?|public domain|pd[- ])/i

type Slot = {
  /** Where it lands: images/home/<group>/<name>.webp */
  group: string
  name: string
  /** Commons categories to draw from, best first. */
  categories: string[]
  /** Words that must appear in the filename for it to be a real match. */
  prefer?: RegExp
  width: number
  alt: string
  /**
   * An exact Commons filename, chosen by a person who looked at it.
   *
   * Category search plus a filename regex is a good way to fill twenty
   * slots at once and a bad way to fill the four a reader actually looks
   * at. It gave the scenario headed "Student" a photograph of a geology
   * field trip, and "Family with children" a rural homestead — both real
   * Zimbabwe, neither the life the card is about. Where the picture
   * carries meaning, it is named here and the search is skipped. The
   * licence is still read from Commons and still has to pass ALLOWED;
   * naming a file chooses it, it does not exempt it.
   */
  file?: string
}

const SLOTS: Slot[] = [
  { group: 'hero', name: 'harare-skyline', categories: ['Buildings in Harare', 'Streets in Harare', 'Harare'], prefer: /skyline|cbd|aerial|avenue|street|tower|centre|center|building/i, width: 1600, alt: 'The city of Harare' },

  /* Harare and Bulawayo are the two cities most readers are choosing
     between, so their cards are named rather than searched. A category
     search gave Harare the inside of a curio shop and Bulawayo somebody's
     garden fence — both in those cities, neither a picture of them. */
  { group: 'cities', name: 'harare', file: 'Harare - Harare3492.jpg', categories: ['Harare'], width: 900, alt: 'A jacaranda-lined street in Harare' },
  { group: 'cities', name: 'bulawayo', file: 'Mership House and Mimosa House.jpg', categories: ['Bulawayo'], width: 900, alt: 'A cyclist crossing a wide avenue in central Bulawayo' },
  { group: 'cities', name: 'mutare', categories: ['Mutare'], prefer: /mutare/i, width: 900, alt: 'Mutare' },
  { group: 'cities', name: 'gweru', categories: ['Gweru'], prefer: /gweru/i, width: 900, alt: 'Gweru' },
  { group: 'cities', name: 'masvingo', categories: ['Masvingo', 'Masvingo Province'], prefer: /masvingo|great zimbabwe/i, width: 900, alt: 'Masvingo' },
  { group: 'cities', name: 'victoria-falls', categories: ['Victoria Falls, Zimbabwe', 'Victoria Falls'], prefer: /victoria|falls/i, width: 900, alt: 'Victoria Falls' },
  { group: 'cities', name: 'kwekwe', categories: ['Kwekwe'], prefer: /kwekwe/i, width: 900, alt: 'Kwekwe' },
  { group: 'cities', name: 'chinhoyi', categories: ['Chinhoyi'], prefer: /chinhoyi/i, width: 900, alt: 'Chinhoyi' },
  { group: 'cities', name: 'kadoma', categories: ['Kadoma, Zimbabwe', 'Mashonaland West Province'], prefer: /kadoma|mashonaland/i, width: 900, alt: 'Kadoma' },
  { group: 'cities', name: 'chitungwiza', categories: ['Chitungwiza', 'Housing in Zimbabwe', 'Harare Province'], prefer: /chitungwiza|township|housing|suburb|street|road/i, width: 900, alt: 'Chitungwiza' },

  { group: 'lifestyle', name: 'market', categories: ['Markets in Zimbabwe', 'Mbare', 'Economy of Zimbabwe'], prefer: /market|mbare|vendor|stall|produce/i, width: 900, alt: 'A market in Zimbabwe' },
  { group: 'lifestyle', name: 'transport', categories: ['Buses in Zimbabwe', 'Road transport in Zimbabwe', 'Transport in Zimbabwe'], prefer: /bus|kombi|minibus|taxi|commut|terminus|rank/i, width: 900, alt: 'Getting around in Zimbabwe' },
  { group: 'lifestyle', name: 'food', categories: ['Food of Zimbabwe', 'Cuisine of Zimbabwe', 'Agriculture in Zimbabwe'], prefer: /food|maize|sadza|meal|crop|vegetab/i, width: 900, alt: 'Food in Zimbabwe' },
  { group: 'lifestyle', name: 'people', categories: ['People of Zimbabwe', 'Women of Zimbabwe'], prefer: /people|woman|man|family|child|student/i, width: 900, alt: 'People in Zimbabwe' },
  { group: 'lifestyle', name: 'power', categories: ['Kariba Dam', 'Power stations in Zimbabwe', 'Electric power in Zimbabwe'], prefer: /kariba|dam|station|turbine|pylon|transmission|solar|panel/i, width: 900, alt: 'Where Zimbabwe\'s power comes from' },
  { group: 'lifestyle', name: 'landscape', categories: ['Landscapes of Zimbabwe', 'Nature of Zimbabwe'], prefer: /landscape|hills|msasa|savanna|balancing/i, width: 1600, alt: 'The Zimbabwean landscape' },

  /* ---------------------------------------------------------------- */
  /* Named files, below                                                */
  /*                                                                   */
  /* Everything above is chosen by category and filename. Everything   */
  /* below is chosen by a person, because the reader reads these as a  */
  /* claim: a photograph under "Getting around" is an assertion about  */
  /* how people get around. Each one is an ordinary, current, urban    */
  /* Zimbabwean scene — which is what this product is about, and what  */
  /* a category search reliably fails to find.                         */
  /* ---------------------------------------------------------------- */

  /* The hero rotates through three. One skyline is a postcard; a
     skyline, a working street and a market is a country. */
  { group: 'hero', name: 'bulawayo-street', file: 'Bulawayo Street view.jpg', categories: ['Streets in Bulawayo'], width: 1600, alt: 'A street in central Bulawayo, shops along both sides' },
  { group: 'hero', name: 'market-day', file: '2010 market Harare Zimbabwe 5866073403.jpg', categories: ['Mbare'], width: 1600, alt: 'Traders at a produce market in Harare' },

  /* Scenario cards, second attempt.

     The first attempt reached for a photograph OF the person — a family,
     a student — and Commons answered with somebody's rural homestead and
     a geology field trip. Worse, one search returned a portrait of a
     named individual outside his house, which is not a stock photograph
     of "housing" whatever the licence says.

     The honest framing is the place, not the person. A card headed
     "Family with children" over a Zimbabwean school claims only that
     school is part of what a family pays for, which is true and is the
     point of the card. */
  { group: 'scenarios', name: 'professional', file: 'First Street, Harare, Zimbabwe.jpg', categories: ['Streets in Harare'], width: 900, alt: 'First Street, the pedestrian mall in central Harare' },
  { group: 'scenarios', name: 'family', file: 'Schooling.jpg', categories: ['Schools in Zimbabwe'], width: 900, alt: 'A Zimbabwean school under the national flag' },
  { group: 'scenarios', name: 'student', file: 'Harare 2024 1.jpg', categories: ['Harare'], width: 900, alt: 'A tree-lined avenue in Harare' },
  { group: 'scenarios', name: 'arrival', file: 'Harare Roadport.jpg', categories: ['Buses in Zimbabwe'], width: 900, alt: 'Coaches at Harare Roadport, where cross-border buses arrive' },
  { group: 'scenarios', name: 'retire', file: 'Bulawayo City Hall.jpg', categories: ['Buildings in Bulawayo'], width: 900, alt: 'Bulawayo City Hall behind palms and flowerbeds' },
  { group: 'scenarios', name: 'two-cities', file: '9th Avenue.jpg', categories: ['Streets in Bulawayo'], width: 900, alt: 'Ninth Avenue in Bulawayo at dusk' },

  /* Everyday shopping: the section that turns collected prices into a
     basket needs a picture of somewhere people actually shop. */
  { group: 'lifestyle', name: 'shopping', file: 'Bulawayo Centre Out door plaza.jpg', categories: ['Buildings in Bulawayo'], width: 900, alt: 'Shoppers in the outdoor plaza at Bulawayo Centre' },
  { group: 'lifestyle', name: 'housing', file: "Mbare's maze.jpg", categories: ['Mbare'], width: 900, alt: 'Washing lines strung between flats in Mbare, Harare' },
]

type Credit = {
  file: string
  title: string
  artist: string
  licence: string
  descriptionUrl: string
}

function stripHtml(s: string): string {
  return s.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim()
}

async function api(params: Record<string, string>): Promise<any> {
  const url = `${API}?${new URLSearchParams({ format: 'json', ...params })}`
  const res = await fetch(url, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(40_000) })
  if (!res.ok) throw new Error(`Commons ${res.status}`)
  return res.json()
}

type Candidate = { title: string; url: string; width: number; artist: string; licence: string; descriptionUrl: string }

async function candidates(category: string, width: number): Promise<Candidate[]> {
  const json = await api({
    action: 'query',
    generator: 'categorymembers',
    gcmtitle: `Category:${category}`,
    gcmtype: 'file',
    gcmlimit: '60',
    prop: 'imageinfo',
    iiprop: 'url|extmetadata|size|mime',
    iiurlwidth: String(width),
  })

  const pages = json?.query?.pages ?? {}
  const out: Candidate[] = []

  for (const page of Object.values<any>(pages)) {
    const info = page?.imageinfo?.[0]
    if (!info) continue
    // Diagrams, coats of arms and maps are not photographs of anywhere.
    if (!/^image\/(jpeg|png|webp)$/.test(info.mime ?? '')) continue
    if (/\.(svg|pdf|tif)$/i.test(page.title)) continue
    /* A first pass caught coats of arms but let through a location map
       for Chitungwiza and an energy-generation chart for power. Both are
       drawings of data, and both read as broken on a page selling real
       life. */
    if (/(map|flag|coat of arms|logo|seal|diagram|chart|graph|arms of|location|generation|statistics|census|population|poster|banner|sign|plaque|stamp|postcard)/i.test(page.title)) continue

    /* Commons is full of Rhodesia-era photography, and a search for
       "Harare" surfaces it because the city was Salisbury then. A 1970s
       colonial street scene is the wrong picture of Zimbabwe on every
       level for a product about living here now — and the same goes for
       archival imagery generally, since this page is about what things
       cost this month. Excluded by name and by decade. */
    if (/(rhodesia|salisbury|umtali|gwelo|que que|fort victoria|wankie|colonial|18[0-9]{2}|19[0-9]{2}s?)/i.test(page.title)) continue

    const meta = info.extmetadata ?? {}
    const licence = stripHtml(meta.LicenseShortName?.value ?? meta.License?.value ?? '')
    if (!ALLOWED.test(licence)) continue

    out.push({
      title: String(page.title).replace(/^File:/, ''),
      url: info.thumburl ?? info.url,
      width: info.thumbwidth ?? info.width ?? 0,
      artist: stripHtml(meta.Artist?.value ?? 'Unknown'),
      licence,
      descriptionUrl: info.descriptionurl ?? '',
    })
  }
  return out
}

/** One named file, with the same licence check the category search applies. */
async function byFile(title: string, width: number): Promise<Candidate | null> {
  const json = await api({
    action: 'query',
    titles: `File:${title}`,
    prop: 'imageinfo',
    iiprop: 'url|extmetadata|size|mime',
    iiurlwidth: String(width),
  })
  const page = Object.values<any>(json?.query?.pages ?? {})[0]
  const info = page?.imageinfo?.[0]
  if (!info) return null

  const meta = info.extmetadata ?? {}
  const licence = stripHtml(meta.LicenseShortName?.value ?? meta.License?.value ?? '')
  if (!ALLOWED.test(licence)) {
    console.log(`    "${title}" is ${licence || 'unlicensed'} — not redistributable, skipped`)
    return null
  }

  return {
    title: String(page.title).replace(/^File:/, ''),
    url: info.thumburl ?? info.url,
    width: info.thumbwidth ?? info.width ?? 0,
    artist: stripHtml(meta.Artist?.value ?? 'Unknown'),
    licence,
    descriptionUrl: info.descriptionurl ?? '',
  }
}

async function exists(path: string): Promise<boolean> {
  try { await access(path); return true } catch { return false }
}

/**
 * Flat artwork compresses to almost nothing. A 900px photograph lands
 * around 40-300KB; a map or a chart lands under 20. That size is the most
 * reliable signal that what came back is not a photograph.
 */
const MIN_BYTES = 22_000

async function main() {
  const force = process.argv.includes('--force')
  const onlyArg = process.argv.find((a) => a.startsWith('--only='))
  const only = onlyArg ? new Set(onlyArg.slice(7).split(',')) : null
  const credits: Credit[] = []
  /* The same photograph filling two slots makes the page look thin, so a
     title is used once. */
  const used = new Set<string>()

  if (await exists(MANIFEST)) {
    try { credits.push(...JSON.parse(await readFile(MANIFEST, 'utf8'))) } catch { /* rebuild it */ }
  }

  for (const c of credits) used.add(c.title)

  for (const slot of SLOTS) {
    if (only && !only.has(`${slot.group}/${slot.name}`)) continue
    const dir = join(OUT, slot.group)
    const out = join(dir, `${slot.name}.webp`)
    await mkdir(dir, { recursive: true })

    if (!force && (await exists(out))) {
      console.log(`  = ${slot.group}/${slot.name} (already present)`)
      continue
    }

    let picked: Candidate | null = null
    if (slot.file) {
      try {
        picked = await byFile(slot.file, slot.width)
      } catch (e) {
        console.log(`    ${slot.file}: ${e instanceof Error ? e.message : e}`)
      }
    }
    for (const category of picked ? [] : slot.categories) {
      let list: Candidate[] = []
      try {
        list = await candidates(category, slot.width)
      } catch (e) {
        console.log(`    ${category}: ${e instanceof Error ? e.message : e}`)
        continue
      }
      // A filename that mentions the subject beats one that merely sits
      // in the category, which is full of tangents.
      const preferred = slot.prefer ? list.filter((c) => slot.prefer!.test(c.title)) : []
      const pool = (preferred.length ? preferred : list).filter((c) => !used.has(c.title))
      // Widest available, as a proxy for "someone cared about this photo".
      pool.sort((a, b) => b.width - a.width)
      if (pool.length) { picked = pool[0]; break }
      await new Promise((r) => setTimeout(r, 300))
    }

    if (!picked) {
      console.log(`  ! ${slot.group}/${slot.name}: nothing suitably licensed found`)
      continue
    }

    const res = await fetch(picked.url, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(60_000) })
    if (!res.ok) {
      console.log(`  ! ${slot.group}/${slot.name}: download ${res.status}`)
      continue
    }
    const buf = Buffer.from(await res.arrayBuffer())

    /* Re-encoded rather than stored as downloaded: the originals run to
       several megabytes, and this page is read on phones. */
    const webp = await sharp(buf)
      .resize({ width: slot.width, withoutEnlargement: true })
      .webp({ quality: 74 })
      .toBuffer()

    if (webp.length < MIN_BYTES) {
      console.log(`  ! ${slot.group}/${slot.name}: "${picked.title}" is ${(webp.length / 1024).toFixed(0)}KB — a drawing, not a photograph. Skipped.`)
      continue
    }

    await writeFile(out, webp)
    used.add(picked.title)

    const rel = `${slot.group}/${slot.name}.webp`
    const i = credits.findIndex((c) => c.file === rel)
    const credit: Credit = {
      file: rel,
      title: picked.title,
      artist: picked.artist,
      licence: picked.licence,
      descriptionUrl: picked.descriptionUrl,
    }
    if (i >= 0) credits[i] = credit
    else credits.push(credit)

    console.log(`  + ${rel} ${(webp.length / 1024).toFixed(0)}KB — ${picked.title} (${picked.licence})`)
    await new Promise((r) => setTimeout(r, 400))
  }

  credits.sort((a, b) => a.file.localeCompare(b.file))
  await writeFile(MANIFEST, JSON.stringify(credits, null, 2) + '\n')
  console.log(`\n${credits.length} images credited in ${MANIFEST}`)
}

await main()
process.exit(0)
