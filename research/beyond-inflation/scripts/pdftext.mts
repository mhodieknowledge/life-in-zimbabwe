import { extractText, getDocumentProxy } from 'unpdf'
import { readFileSync } from 'node:fs'
const f = process.argv[2]
const pdf = await getDocumentProxy(new Uint8Array(readFileSync(f)))
const { text } = await extractText(pdf, { mergePages: false })
for (const [i, t] of (text as string[]).entries()) { console.log(`--- page ${i + 1} ---`); console.log(t) }
