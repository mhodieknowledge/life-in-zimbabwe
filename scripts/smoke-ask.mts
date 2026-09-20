/**
 * A live check of the assistant end to end: real provider, real tools,
 * real database. Unit tests prove the protocol parses; this proves a
 * question comes back answered and grounded.
 */
import { ask } from '../lib/ai/assistant'

for (const q of process.argv.slice(2)) {
  console.log(`\n=== ${q}`)
  const t0 = Date.now()
  try {
    const a = await ask(q)
    console.log('  via      :', a.provider, `(${Date.now() - t0}ms)`)
    console.log('  grounded :', a.grounded)
    console.log('  tools    :', a.toolCalls.map((c) => c.name).join(', ') || '(none)')
    console.log('  answer   :', a.text.slice(0, 600).replace(/\n/g, '\n             '))
  } catch (e) {
    console.log('  FAILED:', e instanceof Error ? e.message : e)
  }
}
