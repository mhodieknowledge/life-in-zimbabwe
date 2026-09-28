/**
 * Publish the research folders as static files for the research site
 * (research.zimindex.africa, and /research on the main site).
 *
 *   node scripts/research-publish.mjs
 *
 * Runs before `next build`. For every project under research/ that has a
 * PROJECT.json, copies its files to public/research/files/<project>/,
 * writes a zip of them to public/research/files/<project>.zip, and lists
 * everything in public/research/manifest.json, which the explorer page
 * reads at build time. Nothing here is committed: public/research/ is
 * generated.
 *
 * Left out on purpose: the manuscript's build folder and title page (the
 * author's contact details), caches and editor litter.
 */
import { createHash } from 'node:crypto'
import { mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync, existsSync, copyFileSync } from 'node:fs'
import { dirname, join, relative, sep, extname } from 'node:path'
import { deflateRawSync } from 'node:zlib'

const ROOT = process.cwd()
const SRC = join(ROOT, 'research')
const OUT = join(ROOT, 'public', 'research')
const SKIP = [/(^|\/)manuscript\/build(\/|$)/, /(^|\/)manuscript\/title_page\.md$/, /(^|\/)__pycache__(\/|$)/, /(^|\/)\.DS_Store$/, /\.pyc$/]

function walk(dir) {
  const out = []
  for (const name of readdirSync(dir).sort()) {
    const p = join(dir, name)
    const st = statSync(p)
    if (st.isDirectory()) out.push(...walk(p))
    else out.push(p)
  }
  return out
}

/* ---- a small zip writer (deflate, CRC-32), enough for a download-all ---- */
const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})
function crc32(buf) {
  let c = 0xffffffff
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}
function dosTime(d) {
  const time = (d.getHours() << 11) | (d.getMinutes() << 5) | Math.floor(d.getSeconds() / 2)
  const date = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate()
  return { time, date }
}
function zip(entries) {
  const parts = []
  const central = []
  let offset = 0
  for (const { name, data, mtime } of entries) {
    const nameBuf = Buffer.from(name, 'utf8')
    const comp = deflateRawSync(data, { level: 9 })
    const useDeflate = comp.length < data.length
    const body = useDeflate ? comp : data
    const crc = crc32(data)
    const { time, date } = dosTime(mtime)
    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(0x0800, 6)
    local.writeUInt16LE(useDeflate ? 8 : 0, 8); local.writeUInt16LE(time, 10); local.writeUInt16LE(date, 12)
    local.writeUInt32LE(crc, 14); local.writeUInt32LE(body.length, 18); local.writeUInt32LE(data.length, 22)
    local.writeUInt16LE(nameBuf.length, 26); local.writeUInt16LE(0, 28)
    parts.push(local, nameBuf, body)
    const cen = Buffer.alloc(46)
    cen.writeUInt32LE(0x02014b50, 0); cen.writeUInt16LE(20, 4); cen.writeUInt16LE(20, 6); cen.writeUInt16LE(0x0800, 8)
    cen.writeUInt16LE(useDeflate ? 8 : 0, 10); cen.writeUInt16LE(time, 12); cen.writeUInt16LE(date, 14)
    cen.writeUInt32LE(crc, 16); cen.writeUInt32LE(body.length, 20); cen.writeUInt32LE(data.length, 24)
    cen.writeUInt16LE(nameBuf.length, 28); cen.writeUInt32LE(offset, 42)
    central.push(cen, nameBuf)
    offset += 30 + nameBuf.length + body.length
  }
  const cenBuf = Buffer.concat(central)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10)
  end.writeUInt32LE(cenBuf.length, 12); end.writeUInt32LE(offset, 16)
  return Buffer.concat([...parts, cenBuf, end])
}

/** Data rows in a CSV, not counting the header. A line break inside quotes (a collector's log) is part of its row. */
function csvRows(text) {
  let rows = 0
  let quoted = false
  let content = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (c === '"') quoted = !quoted
    if (c === '\n' && !quoted) {
      if (content) rows++
      content = false
    } else if (c !== '\r') content = true
  }
  if (content) rows++
  return Math.max(0, rows - 1)
}

const KIND = {
  '.csv': 'table', '.tsv': 'table', '.json': 'json', '.md': 'text', '.txt': 'text',
  '.py': 'code', '.mts': 'code', '.mjs': 'code', '.ts': 'code', '.js': 'code', '.css': 'code', '.sql': 'code',
  '.png': 'image', '.jpg': 'image', '.jpeg': 'image', '.svg': 'image', '.webp': 'image', '.pdf': 'pdf',
}

rmSync(OUT, { recursive: true, force: true })
mkdirSync(join(OUT, 'files'), { recursive: true })
const projects = []

if (existsSync(SRC)) {
  for (const id of readdirSync(SRC).sort()) {
    const dir = join(SRC, id)
    const metaPath = join(dir, 'PROJECT.json')
    if (!statSync(dir).isDirectory() || !existsSync(metaPath)) continue
    const meta = JSON.parse(readFileSync(metaPath, 'utf8'))
    const files = []
    const zipEntries = []
    for (const abs of walk(dir)) {
      const rel = relative(dir, abs).split(sep).join('/')
      if (SKIP.some((re) => re.test(rel))) continue
      const st = statSync(abs)
      const dest = join(OUT, 'files', id, rel)
      mkdirSync(dirname(dest), { recursive: true })
      copyFileSync(abs, dest)
      const data = readFileSync(abs)
      zipEntries.push({ name: `${id}/${rel}`, data, mtime: st.mtime })
      const ext = extname(rel).toLowerCase()
      let rows = null
      if (KIND[ext] === 'table') rows = csvRows(data.toString('utf8'))
      files.push({
        path: rel,
        size: st.size,
        kind: KIND[ext] ?? 'file',
        rows,
        sha256: createHash('sha256').update(data).digest('hex').slice(0, 16),
      })
    }
    const zipBuf = zip(zipEntries)
    writeFileSync(join(OUT, 'files', `${id}.zip`), zipBuf)
    projects.push({ id, ...meta, zipSize: zipBuf.length, fileCount: files.length, totalSize: files.reduce((a, f) => a + f.size, 0), files })
  }
}

writeFileSync(join(OUT, 'manifest.json'), JSON.stringify({ generatedAt: new Date().toISOString(), projects }, null, 1))
console.log(`research: ${projects.map((p) => `${p.id} (${p.fileCount} files)`).join(', ') || 'no projects'}`)
