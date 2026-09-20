import { NextResponse } from 'next/server'
import { z } from 'zod'
import { ask } from '@/lib/ai/assistant'
import { rateLimit, clientKey } from '@/lib/ratelimit'
import { envPositiveInt } from '@/lib/env'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * Long enough for a model to answer.
 *
 * Without this the platform default applies, which is ten seconds. A
 * grounded answer is two or three round trips — look the item up, price
 * it, write the sentence — and lands at ten to thirty. So on Vercel the
 * provider was killed mid-flight every time, the error was caught, and
 * the deterministic engine answered instead. Locally, with no such
 * limit, the same question came back from the model in fourteen seconds.
 * The feature looked broken only in production, which is the worst place
 * to look broken.
 */
export const maxDuration = 60

/* NOTE: this is a request, not a guarantee. On a deployment that caps
   functions at ten seconds it is silently ignored, and every model call
   is killed mid-flight — the symptom is an assistant that answers
   deterministically in production and perfectly in development. On
   Vercel the setting that grants it is Fluid compute. */

const bodySchema = z.object({
  question: z.string().min(2).max(500),
  /* Prior turns, so a follow-up like "and in Bulawayo?" means something.
     Bounded because the client supplies it and a long thread is a cost
     as well as a context problem. */
  history: z
    .array(z.object({ role: z.enum(['user', 'assistant']), content: z.string().max(4000) }))
    .max(12)
    .optional(),
})

export async function POST(req: Request) {
  /* Ten an hour suited a one-shot search box. Ask is a conversation now,
     and a real one runs to five or ten turns, so ten meant a visitor got
     a single short exchange per hour and then a wall. The daily ceiling
     is still what caps spend. */
  const limit = rateLimit(
    `ask:${clientKey(req.headers)}`,
    envPositiveInt('AI_RATE_LIMIT_ANON', 40),
  )
  if (!limit.allowed) {
    return NextResponse.json(
      { error: `Rate limit: ${limit.reason}. Try again later.` },
      { status: 429, headers: { 'retry-after': String(Math.ceil((limit.resetAt - Date.now()) / 1000)) } },
    )
  }

  let parsed
  try {
    parsed = bodySchema.safeParse(await req.json())
  } catch {
    return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 })
  }
  if (!parsed.success) {
    return NextResponse.json({ error: 'A question between 2 and 500 characters is required.' }, { status: 400 })
  }

  try {
    const answer = await ask(parsed.data.question, parsed.data.history ?? [])
    return NextResponse.json({
      text: answer.text,
      provider: answer.provider,
      grounded: answer.grounded,
      sources: answer.sources,
      assumptions: answer.assumptions,
      tools: answer.toolCalls.map((c) => ({ name: c.name, ok: c.result.ok })),
    })
  } catch (e) {
    console.error('ask failed', e)
    return NextResponse.json({ error: 'The assistant could not answer that right now.' }, { status: 500 })
  }
}
