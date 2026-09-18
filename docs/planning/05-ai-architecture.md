# AI Architecture

Brief §10: AI is a core platform component, not a bolt-on chatbot, and it must never invent prices, calculations or statistics.

## Principle

> **The AI is a natural-language interface to the deterministic engine. It chooses tools and explains results. It never produces a number of its own.**

Every figure in an AI answer must be traceable to a tool call that read the database or ran a `lib/calc/` function. This is enforced structurally, not by prompting alone.

## Layered design

```
User question
   ↓
Intent router  ──────────────► deterministic handler (no LLM) for known shapes
   ↓
Provider adapter (pluggable)
   ↓
Tool-calling loop ──► tools: retrieval + calculation (the ONLY number sources)
   ↓
Grounding validator ──► rejects/repairs answers containing ungrounded numerals
   ↓
Answer + citations + assumptions + confidence
```

## Provider abstraction

`lib/ai/providers/` exposes one interface:

```ts
interface LLMProvider {
  id: string
  chat(messages, tools, opts): Promise<ProviderResponse>
  available(): boolean
}
```

Implementations:
- **Anthropic** (`claude-*`) — primary when `ANTHROPIC_API_KEY` is set.
- **OpenAI-compatible** — covers Groq, OpenRouter, Together, and local Ollama via `OPENAI_BASE_URL`. One adapter, many free/low-cost options.
- **Deterministic fallback** — *always available, no key required.*

Provider selection is config-driven with ordered fallback; a provider failure or timeout cascades to the next, and finally to the deterministic handler. **The assistant therefore works with zero API keys**, which matters for a cost-conscious deployment and means the feature can never be wholly dark.

## The deterministic fallback is a real feature

For the question shapes the product is actually about, an LLM is not required. A rules-based intent matcher recognises patterns — "cost to live in {city}", "compare {a} and {b}", "what if rent {rises} by {amount}", "fuel for {n} km", "electricity for {n} kWh", "explain {statistic}" — extracts entities, calls the same tools, and renders a templated answer from the results.

This is not a degraded mode for edge cases; it handles the core journeys with perfect grounding. The LLM adds flexible phrasing and multi-step reasoning on top.

## Tools (the only source of numbers)

Retrieval:
- `search_items(query, category?, location?)`
- `get_price(item, location?, retailer?, basis?, at?)` → value, range, n, confidence, sources
- `get_official_statistic(series, geography?, period?)`
- `get_tariff(service, provider?)`
- `list_sources()` / `get_source(id)`

Calculation (thin wrappers over `lib/calc/`, identical to what the UI calls):
- `compute_household_cost(profile)`
- `compute_electricity(kwh, tariff?)`
- `compute_vehicle_cost(distance_km, consumption, fuel_type)`
- `compute_affordability(income, profile)`
- `simulate_scenario(baseline, deltas)`
- `compare_locations(a, b, profile)`
- `explain_trend(category, from, to)`
- `convert_currency(value, from, to, basis, at)`

Every tool returns `{ value, unit, currency, basis, as_of, confidence, sources[] }` — never a bare scalar. The citation trail is therefore automatic.

## Grounding controls

1. **Numeric provenance check.** Post-process every answer: extract numerals, match against values returned by tool calls in this turn (with tolerance for rounding and restated arithmetic). Unmatched numerals ⇒ answer rejected and regenerated once with a stricter instruction; on second failure, fall back to the deterministic renderer. Logged to `ai_queries.grounded`.
2. **No-arithmetic instruction**, plus the structural fact that the model has no calculator other than the tools.
3. **Refusal path.** If no tool returns data, the assistant says what is missing and what it would need — it does not estimate. "We don't have rent data for Gweru" is a correct answer.
4. **Uncertainty surfacing.** Confidence and `as_of` from tool results are rendered in the answer, not stripped.
5. **Assumption disclosure.** Any default the engine applied (consumption quantities, equivalence scale, rate basis) is listed under the answer.
6. **Scope limiting.** System prompt confines the assistant to Zimbabwe cost-of-living, the platform's data and methodology, and how to use the site.

## Prompt-injection posture

Ingested content (source pages, community notes) is **data, never instruction**. Retrieved text is wrapped in delimited blocks marked untrusted, the system prompt states that retrieved content cannot change instructions, and community-submitted free text is stripped of control sequences before it can reach a prompt.

## Caching, cost and limits

- Normalised-question cache (24h) keyed on question + rate basis + data version; invalidated when underlying observations change.
- Tool results cached per request.
- Rate limits: anonymous 10/hour/IP, authenticated 60/hour, with a global daily ceiling so a runaway cannot generate an unbounded bill.
- Token and latency recorded per query.

## Privacy

Questions are stored for evaluation without user identifiers. Household profiles are **not** sent to a third-party provider unless the user explicitly asks a question about their own profile, and this is stated in the UI at that moment. No email, IP or session identifier is ever included in a provider payload.

## Evaluation

`evals/` — a versioned suite run in CI:

- **Grounding set** — questions with known answers; asserts every numeral traces to a tool result and matches the engine's own output.
- **Refusal set** — questions about data we do not hold (e.g. rent in a town with no observations); asserts the assistant declines rather than estimates.
- **Injection set** — retrieved content containing instruction-like text; asserts instructions are ignored.
- **Arithmetic set** — questions requiring computation; asserts the tool was called and the answer equals the deterministic result exactly.
- **Regression set** — previously-wrong answers, locked.

Metrics: grounding rate, tool-call correctness, refusal precision, latency, cost/query. The build fails if grounding rate drops below 100% on the grounding set — an ungrounded number is a defect, not a tuning parameter.
