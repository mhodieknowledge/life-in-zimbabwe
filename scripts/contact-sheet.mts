import { readdir } from 'node:fs/promises'
import { join } from 'node:path'
import sharp from 'sharp'

const dir = process.argv[3] ?? join(process.cwd(), "public/images/products")
const files = (await readdir(dir)).filter((f) => f.endsWith('.webp')).sort()
const CELL = 150, COLS = 8, LABEL = 18
const rows = Math.ceil(files.length / COLS)

const tiles = await Promise.all(files.map(async (f, i) => ({
  input: await sharp(join(dir, f)).resize(CELL, CELL, { fit: 'contain', background: '#fff' }).png().toBuffer(),
  left: (i % COLS) * CELL,
  top: Math.floor(i / COLS) * (CELL + LABEL),
})))
const labels = files.map((f, i) => ({
  input: Buffer.from(`<svg width="${CELL}" height="${LABEL}"><rect width="100%" height="100%" fill="#111"/><text x="4" y="13" font-size="11" fill="#fff" font-family="sans-serif">${f.replace('.webp','')}</text></svg>`),
  left: (i % COLS) * CELL,
  top: Math.floor(i / COLS) * (CELL + LABEL) + CELL,
}))

await sharp({ create: { width: COLS * CELL, height: rows * (CELL + LABEL), channels: 3, background: '#fff' } })
  .composite([...tiles, ...labels]).png().toFile(process.argv[2])
console.log('wrote', process.argv[2], files.length, 'tiles')
