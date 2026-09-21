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

  const { question, history = [] } = parsed.data

  /* Streaming, when the client asks for it.
     The wait is real — ten to twenty seconds of looking things up, longer
     with a web search — and a blank screen for that long reads as a
     broken app. So the work is narrated as it happens and the answer
     follows in pieces.

     The answer is only sent once the grounding check has passed on the
     whole of it. Streaming the model's tokens as it writes would show an
     invented figure a second before the check could reject it, which is
     not a trade worth making for the appearance of speed. */
  if (new URL(req.url).searchParams.get('stream') === '1') {
    const encoder = new TextEncoder()

    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        const send = (e: unknown) => {
          try {
            controller.enqueue(encoder.encode(`${JSON.stringify(e)}\n`))
          } catch {
            /* The reader has gone — someone closed the tab mid-answer. */
          }
        }

        try {
          const answer = await ask(question, history, (e) => {
            if (e.type === 'step') send(e)
          })

          /* Sentence by sentence rather than character by character:
             words appearing is the signal that it is alive, and a
             half-written number on screen is not worth the extra
             smoothness. */
          for (const piece of answer.text.split(/(?<=[.!?])\s+/)) {
            if (piece) send({ type: 'chunk', text: piece + ' ' })
          }

          send({
            type: 'done',
            provider: answer.provider,
            grounded: answer.grounded,
            sources: answer.sources,
            assumptions: answer.assumptions,
            tools: answer.toolCalls.map((c) => ({ name: c.name, ok: c.result.ok })),
          })
        } catch (e) {
          console.error('ask failed', e)
          send({ type: 'error', error: 'The assistant could not answer that right now.' })
        }
        controller.close()
      },
    })

    return new Response(stream, {
      headers: {
        'content-type': 'application/x-ndjson; charset=utf-8',
        'cache-control': 'no-cache, no-transform',
        /* Proxies that buffer a response defeat the entire point. */
        'x-accel-buffering': 'no',
      },
    })
  }

  try {
    const answer = await ask(question, history)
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
