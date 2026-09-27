/**
 * Grey API — one endpoint, many models, no key.
 *
 * Two things about it shape this client.
 *
 * First, the upstreams are free and unreliable by design; the service says
 * so itself. A model that answered a minute ago returns 502 now, and —
 * worse — a model that is failing often returns HTTP 200 with an empty
 * message rather than an error. So "did it work" cannot mean "did it
 * return 200". It means "did it return usable content", and anything else
 * moves to the next model in the list.
 *
 * Second, it is OpenAI-shaped but does not implement tool calling. Passing
 * a `tools` array is accepted and silently ignored: the model replies that
 * it has no such tool. Since the whole guarantee of this assistant is that
 * every number comes from the engine, losing tools would lose the product.
 *
 * So tools are carried in the prompt instead. The model is told to reply
 * with one JSON object — either a tool call or a final answer — and this
 * client parses that back into the same `toolCalls` shape a native
 * tool-calling provider returns. Everything above this file, including the
 * loop that runs the tools and the check that every numeral in the answer
 * came from one, is unchanged and unaware.
 */
import type { ChatMessage, ChatOpts, LLMProvider, ProviderResponse, ToolSpec } from './index'
import { envPositiveInt } from '../../env'

const ENDPOINT = process.env.GREY_API_URL?.trim() || 'https://grey-api.vercel.app/v1/chat/completions'

/**
 * Every model Grey offers, in the order we would rather have them.
 *
 * Gemini 3.1 leads because it is the one asked for and because it is the
 * one that reliably keeps to the JSON protocol. The rest follow roughly by
 * capability, and every one of them is a genuine fallback rather than
 * decoration: on any given day most of this list is returning 502, and
 * which ones varies hour to hour.
 */
export const GREY_MODELS = [
  /* 3.8-flash leads: it answers in about two seconds where 3.1 takes
     three and a half, and its knowledge is a year newer. Newer is not
     current — asked what year it is, it says 2025, and today is 2026 —
     which is why the prompt states the date and why every figure still
     comes from a tool. 3.7-flash is demoted; it returns 400 to every
     request at the moment, and a dead model at the front of the list is
     a round of the budget spent on nothing. */
  'gemini-3.8-flash',
  'gemini-3.1',
  'gemini-2.5-flash',
  'gpt-5.2',
  'gpt-5',
  'gpt-4.1',
  'gpt-4o',
  'gpt-4o-pax',
  'claude-3-haiku-20240307',
  'deepseek-chat',
  'deepseek-v4-flash',
  'kimi-k2',
  'glm-4.7-flash',
  'glm-4.6v-flash',
  'step-3.7-flash',
  'gpt-4.1-nano',
  'gemini-3.7-flash',
  'grok',
  'nova-ai',
  'pi-ai',
] as const

/**
 * One model's own timeout. The whole attempt has its own budget below.
 *
 * Measured, not guessed: a first call carrying the full prompt and the
 * tool list comes back in five to fifteen seconds, and it varies run to
 * run on the same question. Eighteen covers the slow end without waiting
 * on a model that has plainly stopped.
 *
 * THE HOST HAS TO ALLOW THE TIME. A grounded answer is at least two
 * calls — look it up, then write the sentence — so ten to thirty seconds
 * is the honest floor, and a deployment that caps a request at ten
 * seconds will kill every one of them. That is not a tuning problem:
 * tuning below the floor only means aborting sooner and falling back
 * anyway, having spent the time. Give the request room, or accept that
 * the deterministic engine is the assistant.
 */
const PER_MODEL_TIMEOUT_MS = envPositiveInt('GREY_MODEL_TIMEOUT_MS', 18_000)

/**
 * How long the whole rotation may take before giving up.
 *
 * Sized against the route's sixty seconds, leaving room for the tools
 * and the render. A question that needs a web search costs an extra
 * round — look in the catalogue, search, then write — and at
 * twenty-five seconds those were running out of budget and falling to
 * the deterministic engine after forty seconds of trying, which is the
 * worst of both: the wait of a model and the answer of a fallback.
 */
const TOTAL_BUDGET_MS = envPositiveInt('GREY_BUDGET_MS', 42_000)

type Choice = { message?: { content?: string | null }; finish_reason?: string }
type Completion = { choices?: Choice[]; error?: { message?: string } }

/**
 * The protocol, explained to the model.
 *
 * Deliberately blunt and repetitive. These are small, cheap, sometimes
 * scraped models; a subtle instruction is an ignored instruction. The two
 * rules that matter most — reply with only JSON, and never state a figure
 * that did not come back from a tool — are each said twice.
 */
function toolProtocol(tools: ToolSpec[]): string {
  const list = tools
    .map((t) => `- ${t.name}(${Object.keys((t.parameters as { properties?: object }).properties ?? {}).join(', ')})\n    ${t.description}`)
    .join('\n')

  return [
    'HOW TO USE TOOLS',
    '',
    'You have no knowledge of Zimbabwean prices, costs or rates. Every figure you state must have come back to you from a tool in this conversation. You may not recall, estimate, average or infer a number. If you have not been given it, you do not have it.',
    '',
    'Tools available to you:',
    list,
    '',
    'Reply with exactly ONE JSON object and nothing else — no prose before it, no explanation after it, no markdown fence.',
    '',
    'To call a tool:',
    '{"tool": "<tool name>", "args": {"<argument>": <value>}}',
    '',
    'To give your final answer:',
    '{"answer": "<your answer, in plain words a reader would use>"}',
    '',
    'Rules:',
    '1. One JSON object per reply. Never both a tool call and an answer.',
    '2. Call tools one at a time. You will be given each result before your next turn.',
    '3. If a tool returns not_found, or an error, or nothing useful, say so plainly in your answer. Do not substitute a number of your own.',
    '4. Never state a figure that did not come from a tool result in this conversation.',
    '5. Round nothing and invent nothing. Quote the figures as the tools gave them.',
  ].join('\n')
}

/**
 * Every complete top-level JSON object in a reply, in order.
 *
 * Braces inside strings are skipped, and quotes in the prose around the
 * objects are ignored, so chatter and apostrophes do not throw it off.
 */
function jsonObjects(s: string): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = []
  let depth = 0
  let start = -1
  let inString = false
  let escaped = false

  for (let i = 0; i < s.length; i++) {
    const c = s[i]
    if (inString) {
      if (escaped) escaped = false
      else if (c === '\\') escaped = true
      else if (c === '"') inString = false
      continue
    }
    if (c === '"' && depth > 0) inString = true
    else if (c === '{') {
      if (depth === 0) start = i
      depth++
    } else if (c === '}' && depth > 0) {
      depth--
      if (depth === 0 && start >= 0) {
        try {
          const o = JSON.parse(s.slice(start, i + 1)) as unknown
          if (o && typeof o === 'object' && !Array.isArray(o)) out.push(o as Record<string, unknown>)
        } catch {
          /* Not JSON after all; keep scanning. */
        }
        start = -1
      }
    }
  }
  return out
}

/**
 * Read the protocol out of a reply that may be fenced, padded, or — against
 * the instructions — carry more than one object.
 *
 * A model will sometimes send a tool call and a placeholder answer in one
 * reply: {"tool": "get_data_coverage", ...}{"answer": "I'll check first."}.
 * This used to be read as one object from the first brace to the last,
 * which does not parse, so the whole string went back as prose and a
 * reader was shown the raw protocol. The call is what the model meant to
 * do first, so it wins; the answer is only taken when there is no call.
 */
export function parseProtocol(raw: string): { text: string; toolCalls: ProviderResponse['toolCalls'] } {
  let t = raw.trim()

  const fenced = t.match(/```(?:json)?\s*([\s\S]*?)```/)
  if (fenced) t = fenced[1].trim()

  const objects = jsonObjects(t)

  const call = objects.find((o) => typeof o.tool === 'string' && o.tool)
  if (call) {
    return {
      text: '',
      toolCalls: [{
        id: `grey-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        name: call.tool as string,
        args: (call.args && typeof call.args === 'object' ? call.args : {}) as Record<string, unknown>,
      }],
    }
  }

  const answer = objects.find((o) => typeof o.answer === 'string')
  if (answer) return { text: answer.answer as string, toolCalls: [] }

  /* A model that ignored the protocol still said something. Hand it back
     as plain text — the layer above validates every numeral in it against
     the tool results anyway, so a stray sentence cannot smuggle a price
     through. */
  return { text: raw.trim(), toolCalls: [] }
}

export class GreyProvider implements LLMProvider {
  id = 'grey'

  private models: string[] =
    process.env.GREY_MODELS?.split(',').map((s) => s.trim()).filter(Boolean) ?? [...GREY_MODELS]

  /** No key, no setup — so it is always available. */
  available() {
    return true
  }

  async chat(
    messages: ChatMessage[],
    tools: ToolSpec[],
    opts: ChatOpts = {},
  ): Promise<ProviderResponse> {
    const deadline = Date.now() + TOTAL_BUDGET_MS

    /* Tools ride in the system message, because the tools field is
       accepted and ignored. */
    const body = messages.map((m) => ({
      role: m.role === 'tool' ? 'user' : m.role,
      content: m.role === 'tool' ? `TOOL RESULT ${m.name ?? ''}: ${m.content}` : m.content,
    }))

    if (tools.length) {
      const preamble = toolProtocol(tools)
      const first = body[0]
      if (first?.role === 'system') first.content = `${first.content}\n\n${preamble}`
      else body.unshift({ role: 'system', content: preamble })
    }

    const failures: string[] = []

    /* Record the failure for the error message, and — because this
       rotation can burn eighteen seconds on one model before the next
       one answers — tell the caller something is still happening. The
       reader is not told which model; that is our plumbing, not their
       business. What they need to know is that the wait is work, not a
       hang. */
    const drop = (why: string) => {
      failures.push(why)
      if (failures.length === 1) opts.onNotice?.('Taking another run at it')
    }

    for (const model of this.models) {
      if (Date.now() >= deadline) break

      try {
        const controller = new AbortController()
        const timer = setTimeout(() => controller.abort(), Math.min(PER_MODEL_TIMEOUT_MS, deadline - Date.now()))

        const res = await fetch(ENDPOINT, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ model, messages: body, max_tokens: opts.maxTokens ?? 1024 }),
          signal: controller.signal,
        }).finally(() => clearTimeout(timer))

        if (!res.ok) { drop(`${model}:${res.status}`); continue }

        const data = (await res.json()) as Completion
        const content = data.choices?.[0]?.message?.content ?? ''

        /* The failure mode that matters: 200 OK, well-formed JSON, and an
           empty message. Treating that as success would hand the caller a
           blank answer and never try a model that works. */
        if (!content.trim()) { drop(`${model}:empty`); continue }

        const parsed = parseProtocol(content)

        /* A reply with tools on offer that is neither a tool call nor an
           answer is a model that cannot follow the protocol. Another one
           can. */
        if (tools.length && !parsed.toolCalls.length && !parsed.text) {
          drop(`${model}:unparseable`)
          continue
        }

        return { ...parsed, tokens: undefined }
      } catch (e) {
        drop(`${model}:${e instanceof Error ? e.name : 'error'}`)
      }
    }

    throw new Error(`Grey: no model answered (${failures.slice(0, 6).join(', ')}${failures.length > 6 ? ', …' : ''})`)
  }
}
