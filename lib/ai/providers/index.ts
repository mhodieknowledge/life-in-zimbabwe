/**
 * Provider abstraction.
 *
 * One interface, several implementations, ordered fallback, and a
 * deterministic engine that always works. The platform is never wholly
 * dependent on any single vendor, and runs with no API key at all.
 */
import { GreyProvider } from './grey'

export type ChatMessage = { role: 'system' | 'user' | 'assistant' | 'tool'; content: string; toolCallId?: string; name?: string }

export type ToolSpec = { name: string; description: string; parameters: Record<string, unknown> }

export type ProviderResponse = {
  text: string
  toolCalls: { id: string; name: string; args: Record<string, unknown> }[]
  /** Pages a search-grounded answer drew on, when the provider reports them. */
  citations?: { url: string; title: string }[]
  tokens?: number
}

/**
 * What a provider may tell the caller while it is still working.
 *
 * `onNotice` exists for one honest reason: a provider that rotates
 * between models can spend twenty seconds on an attempt that fails and
 * then answer on the next one. Without a word from inside the call, the
 * page shows the same step frozen for that whole time — which is the
 * blank screen streaming was meant to remove, only with a caption on it.
 * Providers that never retry simply ignore it.
 */
export type ChatOpts = { maxTokens?: number; onNotice?: (message: string) => void }

export interface LLMProvider {
  id: string
  available(): boolean
  chat(messages: ChatMessage[], tools: ToolSpec[], opts?: ChatOpts): Promise<ProviderResponse>
}

const TIMEOUT_MS = 30_000

/** Anthropic Messages API. */
export class AnthropicProvider implements LLMProvider {
  id = 'anthropic'
  private key = process.env.ANTHROPIC_API_KEY
  private model = process.env.ANTHROPIC_MODEL ?? 'claude-sonnet-5'

  available() {
    return !!this.key
  }

  async chat(messages: ChatMessage[], tools: ToolSpec[], opts: ChatOpts = {}): Promise<ProviderResponse> {
    const system = messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n\n')
    const rest = messages.filter((m) => m.role !== 'system')

    const body = {
      model: this.model,
      max_tokens: opts.maxTokens ?? 1200,
      system,
      messages: rest.map((m) =>
        m.role === 'tool'
          ? { role: 'user' as const, content: [{ type: 'tool_result', tool_use_id: m.toolCallId, content: m.content }] }
          : { role: m.role === 'assistant' ? ('assistant' as const) : ('user' as const), content: m.content },
      ),
      tools: tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.parameters })),
    }

    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-api-key': this.key!,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })

    if (!res.ok) throw new Error(`Anthropic ${res.status}: ${(await res.text()).slice(0, 300)}`)
    const json = (await res.json()) as {
      content: { type: string; text?: string; id?: string; name?: string; input?: Record<string, unknown> }[]
      usage?: { input_tokens: number; output_tokens: number }
    }

    return {
      text: json.content.filter((c) => c.type === 'text').map((c) => c.text ?? '').join(''),
      toolCalls: json.content
        .filter((c) => c.type === 'tool_use')
        .map((c) => ({ id: c.id!, name: c.name!, args: c.input ?? {} })),
      tokens: (json.usage?.input_tokens ?? 0) + (json.usage?.output_tokens ?? 0),
    }
  }
}

/**
 * Fields a compatible API needs beyond the OpenAI shape, merged into every
 * request.
 *
 * OPENAI_EXTRA_BODY, a JSON object, wins when set. Without it, z.ai gets
 * `thinking: disabled`: its GLM-4.7 models reason at length before
 * answering unless told not to, and in production that stalled every
 * call past the 30-second limit while the assistant waited.
 */
export function openAIExtraBody(base: string, raw = process.env.OPENAI_EXTRA_BODY): Record<string, unknown> {
  const text = raw?.trim()
  if (text) {
    try {
      const v = JSON.parse(text)
      if (v && typeof v === 'object' && !Array.isArray(v)) return v as Record<string, unknown>
    } catch {
      /* reported below */
    }
    console.warn('[ai] OPENAI_EXTRA_BODY is not a JSON object; ignoring it.')
    return {}
  }
  let host = ''
  try {
    host = new URL(base).hostname
  } catch {
    return {}
  }
  if (host === 'z.ai' || host.endsWith('.z.ai')) return { thinking: { type: 'disabled' } }
  return {}
}

/**
 * OpenAI-compatible chat completions. Covers Groq, OpenRouter, Together,
 * z.ai and a local Ollama server through one adapter, so a free or
 * self-hosted model is a configuration change rather than a code change.
 */
export class OpenAICompatibleProvider implements LLMProvider {
  id = 'openai'
  private key = process.env.OPENAI_API_KEY
  private base = process.env.OPENAI_BASE_URL ?? 'https://api.openai.com/v1'
  private model = process.env.OPENAI_MODEL ?? 'gpt-4o-mini'

  available() {
    // A local server (Ollama) needs no key, so a custom base URL is enough.
    return !!this.key || !!process.env.OPENAI_BASE_URL
  }

  async chat(messages: ChatMessage[], tools: ToolSpec[], opts: ChatOpts = {}): Promise<ProviderResponse> {
    const body = {
      ...openAIExtraBody(this.base),
      model: this.model,
      max_tokens: opts.maxTokens ?? 1200,
      messages: messages.map((m) =>
        m.role === 'tool'
          ? { role: 'tool' as const, tool_call_id: m.toolCallId, content: m.content }
          : { role: m.role, content: m.content },
      ),
      tools: tools.map((t) => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.parameters } })),
    }

    const res = await fetch(`${this.base}/chat/completions`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(this.key ? { authorization: `Bearer ${this.key}` } : {}),
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })

    if (!res.ok) throw new Error(`OpenAI-compatible ${res.status}: ${(await res.text()).slice(0, 300)}`)
    const json = (await res.json()) as {
      choices: { message: { content: string | null; tool_calls?: { id: string; function: { name: string; arguments: string } }[] } }[]
      usage?: { total_tokens: number }
    }

    const msg = json.choices[0]?.message
    return {
      text: msg?.content ?? '',
      toolCalls: (msg?.tool_calls ?? []).map((c) => {
        let args: Record<string, unknown> = {}
        try {
          args = JSON.parse(c.function.arguments)
        } catch {
          /* malformed arguments surface as a tool validation error */
        }
        return { id: c.id, name: c.function.name, args }
      }),
      tokens: json.usage?.total_tokens,
    }
  }
}

/**
 * Which providers to try, in order.
 *
 * Every one of them answers through the same grounded loop, so none can
 * state a number a tool did not produce. Swapping providers changes who
 * writes the sentence, never what the figure is.
 */
const DEFAULT_ORDER = ['grey', 'anthropic', 'openai']

export function availableProviders(): LLMProvider[] {
  /* Grey first because it needs no key and rotates its own models, so it
     is the one that works on a fresh clone with nothing configured. A
     paid key, where somebody has set one, is better and goes in front by
     setting AI_PROVIDER_ORDER. */
  const all: Record<string, LLMProvider> = {
    grey: new GreyProvider(),
    anthropic: new AnthropicProvider(),
    openai: new OpenAICompatibleProvider(),
  }

  const configured = (process.env.AI_PROVIDER_ORDER ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)

  /* A name we do not have is a configuration that has drifted, not a
     preference. AI_PROVIDER_ORDER still read "gemini,anthropic,openai"
     in production long after the Gemini provider was deleted: gemini
     resolved to nothing, the other two had no keys, and the list came
     out empty — so every question went straight to the deterministic
     engine in milliseconds and the assistant looked like it had simply
     decided not to think. Silence is the wrong response to that. */
  for (const id of configured) {
    if (!all[id]) console.warn(`[ai] AI_PROVIDER_ORDER names "${id}", which is not a provider. Ignoring it.`)
  }

  const chosen = configured.map((id) => all[id]).filter((p): p is LLMProvider => !!p && p.available())
  if (chosen.length) return chosen

  /* Nothing configured, or nothing configured that exists. Fall back to
     the built-in order rather than turning the assistant off — the
     default provider needs no key, so an empty list is never the
     correct answer. */
  if (configured.length) {
    console.warn(`[ai] AI_PROVIDER_ORDER="${configured.join(',')}" matched no usable provider; using the defaults.`)
  }
  return DEFAULT_ORDER.map((id) => all[id]).filter((p): p is LLMProvider => !!p && p.available())
}
