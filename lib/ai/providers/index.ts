/**
 * Provider abstraction.
 *
 * One interface, several implementations, ordered fallback, and a
 * deterministic engine that always works. The platform is never wholly
 * dependent on any single vendor, and runs with no API key at all.
 */
export type ChatMessage = { role: 'system' | 'user' | 'assistant' | 'tool'; content: string; toolCallId?: string; name?: string }

export type ToolSpec = { name: string; description: string; parameters: Record<string, unknown> }

export type ProviderResponse = {
  text: string
  toolCalls: { id: string; name: string; args: Record<string, unknown> }[]
  /** Pages a search-grounded answer drew on, when the provider reports them. */
  citations?: { url: string; title: string }[]
  tokens?: number
}

export interface LLMProvider {
  id: string
  available(): boolean
  chat(messages: ChatMessage[], tools: ToolSpec[], opts?: { maxTokens?: number }): Promise<ProviderResponse>
}

const TIMEOUT_MS = 30_000

/** Whole-attempt budget for Gemini, across every model it falls through. */
const GEMINI_BUDGET_MS = 35_000

/** Anthropic Messages API. */
export class AnthropicProvider implements LLMProvider {
  id = 'anthropic'
  private key = process.env.ANTHROPIC_API_KEY
  private model = process.env.ANTHROPIC_MODEL ?? 'claude-sonnet-5'

  available() {
    return !!this.key
  }

  async chat(messages: ChatMessage[], tools: ToolSpec[], opts: { maxTokens?: number } = {}): Promise<ProviderResponse> {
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
 * OpenAI-compatible chat completions. Covers Groq, OpenRouter, Together and
 * a local Ollama server through one adapter, so a free or self-hosted model
 * is a configuration change rather than a code change.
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

  async chat(messages: ChatMessage[], tools: ToolSpec[], opts: { maxTokens?: number } = {}): Promise<ProviderResponse> {
    const body = {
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
 * Gemini.
 *
 * Its native API names things differently from OpenAI's — `contents` with
 * `parts`, `functionDeclarations`, `functionCall`/`functionResponse` — so
 * it gets its own adapter rather than being forced through the
 * OpenAI-compatible shim, where tool calling silently degrades.
 *
 * The key is read on the server only and never reaches the browser: this
 * module is imported by the assistant route, which runs server-side.
 *
 * Gemini answers through the same grounded loop as every other provider,
 * so it still cannot state a number a tool did not produce.
 */
export class GeminiProvider implements LLMProvider {
  id = 'gemini'
  private key = process.env.GEMINI_API_KEY
  /**
   * Models to try, in order.
   *
   * Two things go wrong with a single hard-coded model, and both did:
   * Google retires numbered versions (gemini-2.0-flash was pinned here and
   * had already gone, so every call 404'd), and the free tier returns 429
   * or 503 for whichever model is busy. Either way the assistant fell back
   * to the deterministic engine with nothing to show why.
   *
   * So: a list, tried in turn, with the alias first. Setting GEMINI_MODEL
   * pins one and disables the fallbacks.
   */
  private models = process.env.GEMINI_MODEL
    ? [process.env.GEMINI_MODEL]
    : ['gemini-flash-latest', 'gemini-3.5-flash', 'gemini-3.6-flash']
  private base = process.env.GEMINI_BASE_URL ?? 'https://generativelanguage.googleapis.com/v1beta'

  available() {
    return !!this.key
  }

  async chat(
    messages: ChatMessage[],
    tools: ToolSpec[],
    opts: { maxTokens?: number; googleSearch?: boolean } = {},
  ): Promise<ProviderResponse> {
    /* Gemini carries the system prompt separately and has no "tool" role:
       a tool result is a functionResponse part in a user turn. */
    const system = messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n\n')

    const contents: unknown[] = []
    for (const m of messages) {
      if (m.role === 'system') continue
      if (m.role === 'tool') {
        contents.push({
          role: 'user',
          parts: [{
            functionResponse: {
              name: m.name ?? 'tool',
              response: { result: m.content },
            },
          }],
        })
        continue
      }
      contents.push({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: m.content }],
      })
    }

    const body: Record<string, unknown> = {
      contents,
      generationConfig: {
        maxOutputTokens: opts.maxTokens ?? 1200,
        temperature: 0,
        /* Gemini 3.x reasons before answering, and those thinking tokens
           come out of maxOutputTokens. A short budget gets spent entirely
           on thinking and returns finishReason MAX_TOKENS with empty text
           — an answer that looks like a silent failure. Nothing here needs
           it: the arithmetic is done by our tools and the model reports
           the result. */
        thinkingConfig: { thinkingBudget: 0 },
      },
    }
    if (system) body.systemInstruction = { parts: [{ text: system }] }
    if (tools.length) {
      body.tools = [{
        functionDeclarations: tools.map((t) => ({
          name: t.name,
          description: t.description,
          parameters: t.parameters,
        })),
      }]
    }

    /* Google Search grounding. Off by default and never enabled for the
       assistant: at request time every figure must come from our own
       tools, and a search result is not one. It is switched on only by
       the rent collector, which treats what comes back as a source to
       record with its citations, not as an answer to repeat. */
    if (opts.googleSearch) {
      body.tools = [{ google_search: {} }]
    }

    /* 429 and 503 are "busy, try again" rather than "wrong". Retry the
       same model once, then move down the list. A 400 or 403 is a real
       fault — a bad key, a malformed request — and retrying it only
       delays the error, so it is thrown straight away. */
    let res: Response | null = null
    let lastError = ''

    /* Somebody is waiting on this. Walking four models at thirty seconds
       each would spend two minutes before admitting defeat, so the whole
       attempt shares one budget and gives up inside it. */
    const deadline = Date.now() + GEMINI_BUDGET_MS

    for (const model of this.models) {
      const left = deadline - Date.now()
      if (left < 3_000) break

      let r: Response
      try {
        r = await fetch(`${this.base}/models/${model}:generateContent`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-goog-api-key': this.key! },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(Math.min(TIMEOUT_MS, left)),
        })
      } catch (e) {
        // A timeout or network fault on one model: try the next.
        lastError = `${model} → ${e instanceof Error ? e.message : String(e)}`
        continue
      }

      if (r.ok) { res = r; break }

      lastError = `${model} → ${r.status}: ${(await r.text()).slice(0, 200)}`
      /* 429 and 503 mean busy; 404 means this model is not available to
         this key, which the models endpoint does not reliably predict —
         it lists several that then 404. All three are reasons to try the
         next model. A 400 or 403 is a real fault, a bad key or a
         malformed request, and trying more models only delays it. */
      const tryNext = r.status === 404 || r.status === 429 || r.status === 503 || r.status >= 500
      if (!tryNext) throw new Error(`Gemini ${lastError}`)
    }

    if (!res) throw new Error(`Gemini unavailable after trying ${this.models.length} model(s). Last: ${lastError}`)

    const json = (await res.json()) as {
      candidates?: {
        content?: { parts?: { text?: string; functionCall?: { name: string; args?: Record<string, unknown> } }[] }
        groundingMetadata?: { groundingChunks?: { web?: { uri: string; title?: string } }[] }
      }[]
      usageMetadata?: { totalTokenCount?: number }
    }

    const parts = json.candidates?.[0]?.content?.parts ?? []
    const text = parts.map((p) => p.text ?? '').join('').trim()

    /* Where the grounded claims came from. Kept so a figure sourced from
       the web can be recorded with the page it came from, rather than
       appearing as something the platform simply asserts. */
    const citations = (json.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [])
      .map((c) => c.web)
      .filter((w): w is { uri: string; title?: string } => !!w?.uri)
      .map((w) => ({ url: w.uri, title: w.title ?? '' }))
    const toolCalls = parts
      .filter((p) => p.functionCall)
      .map((p, i) => ({
        // Gemini does not issue call ids; the loop needs one to pair the
        // result back to the call.
        id: `gemini-${i}-${p.functionCall!.name}`,
        name: p.functionCall!.name,
        args: p.functionCall!.args ?? {},
      }))

    return { text, toolCalls, citations, tokens: json.usageMetadata?.totalTokenCount }
  }
}

export function availableProviders(): LLMProvider[] {
  const order = (process.env.AI_PROVIDER_ORDER ?? 'gemini,anthropic,openai').split(',').map((s) => s.trim())
  const all: Record<string, LLMProvider> = {
    gemini: new GeminiProvider(),
    anthropic: new AnthropicProvider(),
    openai: new OpenAICompatibleProvider(),
  }
  return order.map((id) => all[id]).filter((p): p is LLMProvider => !!p && p.available())
}
