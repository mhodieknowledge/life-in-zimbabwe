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
}

const SLOTS: Slot[] = [
  { group: 'hero', name: 'harare-skyline', categories: ['Buildings in Harare', 'Streets in Harare', 'Harare'], prefer: /skyline|cbd|aerial|avenue|street|tower|centre|center|building/i, width: 1600, alt: 'The city of Harare' },

  { group: 'cities', name: 'harare', categories: ['Harare'], prefer: /harare/i, width: 900, alt: 'Harare' },
  { group: 'cities', name: 'bulawayo', categories: ['Bulawayo'], prefer: /bulawayo/i, width: 900, alt: 'Bulawayo' },
  { group: 'cities', name: 'mutare', categories: ['Mutare'], prefer: /mutare/i, width: 900, alt: 'Mutare' },
  { group: 'cities', name: 'gweru', categories: ['Gweru'], prefer: /gweru/i, width: 900, alt: 'Gweru' },
  { group: 'cities', name: 'masvingo', categories: ['Masvingo', 'Masvingo Province'], prefer: /masvingo|great zimbabwe/i, width: 900, alt: 'Masvingo' },
  { group: 'cities', name: 'victoria-falls', categories: ['Victoria Falls, Zimbabwe', 'Victoria Falls'], prefer: /victoria|falls/i, width: 900, alt: 'Victoria Falls' },
  { group: 'cities', name: 'kwekwe', categories: ['Kwekwe'], prefer: /kwekwe/i, width: 900, alt: 'Kwekwe' },
  { group: 'cities', name: 'chinhoyi', categories: ['Chinhoyi'], prefer: /chinhoyi/i, width: 900, alt: 'Chinhoyi' },
  { group: 'cities', name: 'kadoma', categories: ['Kadoma, Zimbabwe', 'Mashonaland West Province'], prefer: /kadoma|mashonaland/i, width: 900, alt: 'Kadoma' },
  { group: 'cities', name: 'chitungwiza', categories: ['Chitungwiza', 'Housing in Zimbabwe', 'Harare Province'], prefer: /chitungwiza|township|housing|suburb|street|road/i, width: 900, alt: 'Chitungwiza' },

  /* Scenario cards. These need to show the person, not the country:
     a card headed "Family with children" over a photograph of twenty
     people in a vegetable field is worse than no photograph, because the
     reader concludes the pictures are decoration. */
  { group: 'scenarios', name: 'arrival', categories: ['Beitbridge', 'Airports in Zimbabwe', 'Transport in Zimbabwe'], prefer: /border|beitbridge|airport|terminal|arrival|luggage|bus/i, width: 900, alt: 'Arriving in Zimbabwe' },
  { group: 'scenarios', name: 'professional', categories: ['Streets in Harare', 'Business in Zimbabwe', 'Buildings in Harare'], prefer: /office|business|street|avenue|worker|cbd/i, width: 900, alt: 'Working in a Zimbabwean city' },
  { group: 'scenarios', name: 'family', categories: ['Children in Zimbabwe', 'People of Zimbabwe', 'Women of Zimbabwe'], prefer: /family|mother|father|child|children|baby|parent|siblings/i, width: 900, alt: 'A family in Zimbabwe' },
  { group: 'scenarios', name: 'student', categories: ['University of Zimbabwe', 'Education in Zimbabwe', 'Schools in Zimbabwe'], prefer: /universit|student|school|campus|classroom|librar/i, width: 900, alt: 'Students in Zimbabwe' },
  { group: 'scenarios', name: 'retire', categories: ['Houses in Zimbabwe', 'Buildings in Bulawayo', 'Parks in Zimbabwe'], prefer: /house|home|veranda|cottage|bungalow|park|garden/i, width: 900, alt: 'A quiet home in Zimbabwe' },
  { group: 'scenarios', name: 'two-cities', categories: ['Bulawayo', 'Streets in Bulawayo'], prefer: /street|avenue|city|centre|building/i, width: 900, alt: 'A street in Bulawayo' },

  { group: 'lifestyle', name: 'market', categories: ['Markets in Zimbabwe', 'Mbare', 'Economy of Zimbabwe'], prefer: /market|mbare|vendor|stall|produce/i, width: 900, alt: 'A market in Zimbabwe' },
  { group: 'lifestyle', name: 'transport', categories: ['Buses in Zimbabwe', 'Road transport in Zimbabwe', 'Transport in Zimbabwe'], prefer: /bus|kombi|minibus|taxi|commut|terminus|rank/i, width: 900, alt: 'Getting around in Zimbabwe' },
  { group: 'lifestyle', name: 'housing', categories: ['Buildings in Zimbabwe', 'Buildings in Harare', 'Buildings in Bulawayo'], prefer: /house|home|residen|suburb|flat|apartment|roof|cottage/i, width: 900, alt: 'Homes in Zimbabwe' },
  { group: 'lifestyle', name: 'food', categories: ['Food of Zimbabwe', 'Cuisine of Zimbabwe', 'Agriculture in Zimbabwe'], prefer: /food|maize|sadza|meal|crop|vegetab/i, width: 900, alt: 'Food in Zimbabwe' },
  { group: 'lifestyle', name: 'people', categories: ['People of Zimbabwe', 'Women of Zimbabwe'], prefer: /people|woman|man|family|child|student/i, width: 900, alt: 'People in Zimbabwe' },
  { group: 'lifestyle', name: 'power', categories: ['Kariba Dam', 'Power stations in Zimbabwe', 'Electric power in Zimbabwe'], prefer: /kariba|dam|station|turbine|pylon|transmission|solar|panel/i, width: 900, alt: 'Where Zimbabwe\'s power comes from' },
  { group: 'lifestyle', name: 'landscape', categories: ['Landscapes of Zimbabwe', 'Nature of Zimbabwe'], prefer: /landscape|hills|msasa|savanna|balancing/i, width: 1600, alt: 'The Zimbabwean landscape' },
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
    for (const category of slot.categories) {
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
