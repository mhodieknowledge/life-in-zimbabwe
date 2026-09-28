/**
 * A shop's till name, split into the product and the pack it is sold in.
 *
 * "RED SEAL ROLLER MEAL 10KG" is roller meal in a 10 kg bag. Most names
 * end in their size like that, but six thousand of them do not, and each
 * way they differ used to turn into a wrong price on the shelf:
 *
 *   PETALS DAISY TOILET TISSUE 4s        a pack of four, read as one roll
 *   REVIVE TROPICAL JUICE 6X1L           six litres, read as one
 *   GOLD P BOILED RICE 1X2KG             one bag, with "1X" left in the name
 *   IRVINES STD EGGS 2.5 DOZEN           thirty eggs, read as one
 *   TOMATOES /KG                         sold by weight, read as each
 *   DENDAIRY BUTTER 250G SALTED          the size in the middle, missed
 *   GREENS WHT BREAD 1X1                 bookkeeping, left in the name
 *
 * The product name keeps a multipack's count ("REVIVE TROPICAL JUICE
 * 6X"), because a six-pack and a single bottle are different things on
 * the shelf; the quantity is the whole pack, so the price per litre is
 * right, and lib/packs.ts prints it as "6 × 1 L".
 */
import { decodeEntities } from '../packs'

export type TillName = { name: string; unit: string; quantity: number }

const SIZE = String.raw`(\d+(?:[.,]\d+)?)\s*(kg|grams?|grm|gms?|gr|gm|g|ml|l|lt|ltr|litres?|liters?)`

function unitOf(u: string): string {
  const x = u.toLowerCase()
  if (x === 'lt' || x === 'ltr' || x.startsWith('litre') || x.startsWith('liter')) return 'l'
  /* "250GR", "500GMS": grams, the way some tills spell them. */
  if (x !== 'g' && x.startsWith('g')) return 'g'
  return x
}

const num = (s: string) => Number(s.replace(',', '.'))

/** Spaces collapsed, and no stray punctuation left where a size was cut out. */
function clean(s: string): string {
  return s
    .replace(/\s{2,}/g, ' ')
    /* A separator left dangling where the size was: "BEANS X", "OIL,". */
    .replace(/(?:\s*[,*]+|\s+[xX-])+\s*$/, '')
    .replace(/^[\s,]+/, '')
    .trim()
}

export function splitTillName(raw: string): TillName {
  let t = decodeEntities(raw).trim().replace(/\s+/g, ' ')

  /* One pack of a count: "HUGGIES GOLD JUMBO SIZE 3 1X76". */
  const oneOf = t.match(/^(.*?)\s*\b1\s*[xX]\s*(\d+)$/)
  if (oneOf && Number(oneOf[2]) > 1) return { name: clean(oneOf[1]), unit: 'each', quantity: Number(oneOf[2]) }

  /* Bookkeeping: "1X1" on its own, and "1X" in front of a size or count
     ("1X2KG", "1X30s", "1X1.25L"). One of something is just the thing. */
  t = t.replace(/\b1\s*[xX]\s*1\b(?![.,]?\d)/g, ' ').replace(/\b1\s*[xX*]\s*(?=\d)/g, '')
  t = t.replace(/\s{2,}/g, ' ').trim()

  /* Sold by weight: "TOMATOES /KG", "CARROTS P/KG", "MIXED VEGGIES KG".
     Not "MUFFIN MIX 1 KG", which is a 1 kg pack and read below. */
  const loose = t.match(/^(.*?)\s*(?:\bP\/KG|\/\s*KG|\bPER\s*KG|\bKG)\.?$/i)
  if (loose && loose[1] && !/\d\s*$/.test(loose[1])) {
    return { name: clean(loose[1]), unit: 'kg', quantity: 1 }
  }

  /* Eggs by the dozen: "DOZEN", "2.5 DOZEN", "1/2 DZ". */
  const dz = t.match(/^(.*?)\s*(?:(\d+(?:[.,]\d+)?|1\/2)\s*)?(?:DOZENS?|DOZ|DZN?)\.?$/i)
  if (dz && dz[1]) {
    const n = dz[2] === '1/2' ? 0.5 : dz[2] ? num(dz[2]) : 1
    if (n > 0) return { name: clean(dz[1]), unit: 'each', quantity: Math.round(n * 12) }
  }

  /* Multipacks: "6X1L", "24*125G", "2 X 75G", and backwards, "500GX24". */
  const nFirst = t.match(new RegExp(String.raw`^(.*?)\s*(\d+)\s*[xX*]\s*` + SIZE + String.raw`\b\.?(.*)$`, 'i'))
  const sizeFirst = nFirst ? null : t.match(new RegExp(String.raw`^(.*?)\s*` + SIZE + String.raw`\s*[xX*]\s*(\d+)\b(.*)$`, 'i'))
  if (nFirst || sizeFirst) {
    const [head, count, size, unit, tail] = nFirst
      ? [nFirst[1], nFirst[2], nFirst[3], nFirst[4], nFirst[5]]
      : [sizeFirst![1], sizeFirst![4], sizeFirst![2], sizeFirst![3], sizeFirst![5]]
    const n = Number(count)
    const each = num(size)
    if (n > 0 && each > 0) {
      /* A second multiplier ("99GX4X10") is a case of cases; the name
         keeps it rather than guessing what it covers. */
      const rest = clean(`${head} ${tail.replace(/^\s*[xX*]\s*\d+\b/, '')}`)
      return {
        name: n > 1 ? `${rest} ${n}X` : rest,
        unit: unitOf(unit),
        quantity: n * each,
      }
    }
  }

  /* Counted things: "20S", "20'S", "4s", "6 PACK", "10PK", "12 PCS". */
  const counted = t.match(/^(.*?)[\s,]*(\d+)\s*(?:'?S|PK|PACK|PCS?)\.?$/i)
  if (counted && counted[1] && Number(counted[2]) > 0) {
    const n = Number(counted[2])
    /* "PAN PAN WIPES 24X80s" is a case of twenty-four packs of eighty. */
    const cased = counted[1].match(/^(.*?)\s*(\d+)\s*[xX*]$/)
    if (cased && Number(cased[2]) > 1) {
      return { name: `${clean(cased[1])} ${cased[2]}X`, unit: 'each', quantity: Number(cased[2]) * n }
    }
    /* "UHT MILK FULL CREAM 1L 6S" is six litres, not six of something. */
    const sized = counted[1].match(new RegExp(String.raw`^(.*?)[\s,]*` + SIZE + String.raw`\.?$`, 'i'))
    if (sized && n > 1 && num(sized[2]) > 0) {
      return { name: `${clean(sized[1])} ${n}X`, unit: unitOf(sized[3]), quantity: n * num(sized[2]) }
    }
    return { name: clean(counted[1]), unit: 'each', quantity: n }
  }

  /* "WASHING POWDER LAVENDER 2K": kilograms, at the very end only. */
  const k = t.match(/^(.*?)\s+(\d+(?:[.,]\d+)?)\s*K$/i)
  if (k && num(k[2]) > 0) return { name: clean(k[1]), unit: 'kg', quantity: num(k[2]) }

  /* The size at the end, the usual case. */
  const end = t.match(new RegExp(String.raw`^(.*?)[\s,]*` + SIZE + String.raw`\.?$`, 'i'))
  if (end) {
    const n = num(end[2])
    /* Named exactly as before, so a product that always parsed keeps its
       catalogue entry. */
    if (Number.isFinite(n) && n > 0) return { name: end[1].trim() || t, unit: unitOf(end[3]), quantity: n }
  }

  /* The size in the middle: "PEPSI MAX 2L SOFT DRINK". Only when there is
     exactly one; two sizes in a name is a description, not a pack. */
  const sizes = [...t.matchAll(new RegExp(String.raw`(?<![\d.,])` + SIZE + String.raw`\b`, 'gi'))]
  if (sizes.length === 1) {
    const m = sizes[0]
    const n = num(m[1])
    const at = m.index ?? 0
    const name = clean(`${t.slice(0, at)} ${t.slice(at + m[0].length)}`)
    if (n > 0 && name.length >= 3) return { name, unit: unitOf(m[2]), quantity: n }
  }

  return { name: t, unit: 'each', quantity: 1 }
}
