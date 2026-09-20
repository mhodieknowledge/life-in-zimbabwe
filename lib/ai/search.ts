/**
 * Live web search, for the questions our own collectors cannot reach.
 *
 * Kombi fares, a minister's announcement this morning, a tariff that
 * changed last week — none of it is in our tables and none of it is in a
 * model's training data. The model supplies the language; the search
 * supplies what is true today.
 *
 * Brave is the provider, and it needs a key. DuckDuckGo's HTML endpoint is
 * kept behind it as an opportunistic fallback, but it is not a foundation
 * and the comment should say so: it answered a dozen queries from this
 * host and then began returning a bot challenge to every request, curl
 * and fetch alike. Scraping a search page works until the search engine
 * notices. With no Brave key, expect this to return nothing — which the
 * assistant reports as "no live search available" rather than filling the
 * gap from memory.
 *
 * THE LINE THAT MATTERS: a figure that comes back from here is not our
 * data. Our numbers are collected from named sources on known dates and
 * can be traced; a search result is a sentence on somebody's website. The
 * results are labelled as such, they carry their URL, and the assistant
 * is instructed to attribute them rather than state them as ours. That
 * distinction is the whole product, so it is enforced in the shape of the
 * result rather than left to the model's judgement.
 */

export type SearchResult = {
  title: string
  url: string
  snippet: string
  /** Where the page says it was published, when it says so at all. */
  age?: string
}

const TIMEOUT_MS = 12_000
const UA = 'Mozilla/5.0 (compatible; LifeInZim/1.0; +https://lifeinzim.co.zw)'

/**
 * Brave's LLM Context endpoint — the one built for this job.
 *
 * Web search returns a results page for a person to read. This returns
 * grounding content for a model to read: the passages themselves,
 * several per source, trimmed to a token budget. For "what is a kombi
 * fare" that is the difference between a list of headlines and the
 * paragraphs that contain the number.
 *
 * It may not be on every plan, so a 403 or 404 here falls through to
 * ordinary web search rather than failing the question.
 */
async function braveContext(query: string, limit: number): Promise<SearchResult[]> {
  const key = process.env.BRAVE_API_KEY?.trim()
  if (!key) return []

  const url = new URL('https://api.search.brave.com/res/v1/llm/context')
  /* The query is capped at 600 characters and 75 words. */
  url.searchParams.set('q', query.slice(0, 600))
  url.searchParams.set('country', 'zw')
  url.searchParams.set('maximum_number_of_urls', String(Math.min(limit, 50)))
  url.searchParams.set('maximum_number_of_tokens', '4096')

  const res = await fetch(url, {
    headers: { Accept: 'application/json', 'x-subscription-token': key },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  })
  /* Not on this plan, or not enabled. Ordinary search still works, so
     this is not fatal — but it is reported rather than passed off as an
     empty result set, because "no results" and "not available to you"
     need different fixes. */
  if (res.status === 403 || res.status === 404 || res.status === 422) {
    throw new Error(`not available on this plan (${res.status})`)
  }
  if (!res.ok) throw new Error(`Brave context ${res.status}`)

  const json = (await res.json()) as {
    grounding?: { generic?: { url?: string; title?: string; snippets?: string[] }[] }
  }

  return (json.grounding?.generic ?? [])
    .filter((r) => r.url && r.title)
    .slice(0, limit)
    .map((r) => ({
      title: strip(r.title!),
      url: r.url!,
      /* Several passages per source, which is the whole point of this
         endpoint — one description rarely contains the figure. */
      snippet: strip((r.snippets ?? []).join(' … ')),
    }))
}

/** Brave's web search. Needs BRAVE_API_KEY. */
async function braveSearch(query: string, limit: number): Promise<SearchResult[]> {
  const key = process.env.BRAVE_API_KEY?.trim()
  if (!key) return []

  /* Two attempts, because Brave answers 422 for a parameter your plan
     does not include as readily as for one that is malformed — and which
     parameters a plan includes is not visible from here. extra_snippets
     in particular is not on every tier. So: ask for everything useful,
     and on 422 ask again for only what every plan has. Losing the
     refinements is a worse search; losing the search is no answer. */
  const build = (rich: boolean) => {
    const url = new URL('https://api.search.brave.com/res/v1/web/search')
    url.searchParams.set('q', query)
    /* The documented ceiling is 20. */
    url.searchParams.set('count', String(Math.min(limit, 20)))
    if (rich) {
      /* Zimbabwe first, and recent — a fare from 2021 is worse than nothing.
         Country codes are upper case in Brave's own examples. */
      url.searchParams.set('country', 'ZW')
      url.searchParams.set('freshness', 'py')
      /* More of each page than the one-line description, so a figure
         buried mid-article still reaches the model. */
      url.searchParams.set('extra_snippets', 'true')
    }
    return url
  }

  const call = (url: URL) =>
    fetch(url, {
      headers: { Accept: 'application/json', 'x-subscription-token': key },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })

  let res = await call(build(true))
  if (res.status === 422) res = await call(build(false))
  if (!res.ok) throw new Error(`Brave ${res.status}${res.status === 422 ? ' (rejected even the plain query)' : ''}`)

  const json = (await res.json()) as {
    web?: { results?: { title?: string; url?: string; description?: string; age?: string; extra_snippets?: string[] }[] }
  }
  return (json.web?.results ?? [])
    .filter((r) => r.url && r.title)
    .slice(0, limit)
    .map((r) => ({
      title: strip(r.title!),
      url: r.url!,
      snippet: strip([r.description ?? '', ...(r.extra_snippets ?? [])].join(' … ')),
      age: r.age,
    }))
}

/**
 * DuckDuckGo's HTML endpoint, as a last resort.
 *
 * It returns a results page rather than JSON, so this reads the markup —
 * a contract nobody promised us. It also blocks: a run of queries from
 * one host earns a 202 challenge page instead of results, and it does
 * not lift quickly. A parse that finds nothing is reported as finding
 * nothing, because the alternative is an assistant that quietly stops
 * searching and nobody notices.
 */
async function duckSearch(query: string, limit: number): Promise<SearchResult[]> {
  const res = await fetch('https://html.duckduckgo.com/html/', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      'User-Agent': UA,
    },
    body: new URLSearchParams({ q: query }).toString(),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  })
  if (!res.ok) throw new Error(`DuckDuckGo ${res.status}`)

  const html = await res.text()
  const out: SearchResult[] = []

  const blocks = html.split('result__body').slice(1)
  for (const block of blocks) {
    const href = block.match(/class="result__a"\s+href="([^"]+)"/)?.[1]
    const title = block.match(/class="result__a"[^>]*>([\s\S]*?)<\/a>/)?.[1]
    const snippet = block.match(/class="result__snippet"[^>]*>([\s\S]*?)<\/a>/)?.[1]
    if (!href || !title) continue

    out.push({ title: strip(title), url: unwrap(href), snippet: strip(snippet ?? '') })
    if (out.length >= limit) break
  }
  return out
}

/** DuckDuckGo wraps its links in a redirect; the real one is in uddg. */
function unwrap(href: string): string {
  const raw = decodeHtml(href)
  const m = raw.match(/[?&]uddg=([^&]+)/)
  if (!m) return raw.startsWith('//') ? `https:${raw}` : raw
  try {
    return decodeURIComponent(m[1])
  } catch {
    return raw
  }
}

function decodeHtml(s: string): string {
  return s
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16)))
}

function strip(s: string): string {
  return decodeHtml(s.replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim()
}

/** Which providers are configured, best first. */
export function searchProviders(): string[] {
  const brave = process.env.BRAVE_API_KEY?.trim() ? ['brave-context', 'brave'] : []
  return [...brave, 'duckduckgo']
}

/**
 * Search the web, trying each provider until one answers.
 *
 * Returns the provider that served the results, so the caller can say
 * where they came from rather than presenting them as though they
 * appeared from nowhere.
 */
export async function searchWeb(
  query: string,
  limit = 5,
): Promise<{ results: SearchResult[]; provider: string } | { error: string }> {
  const failures: string[] = []

  for (const id of searchProviders()) {
    try {
      const results =
        id === 'brave-context' ? await braveContext(query, limit)
        : id === 'brave' ? await braveSearch(query, limit)
        : await duckSearch(query, limit)
      if (results.length) return { results, provider: id }
      failures.push(`${id}: no results`)
    } catch (e) {
      failures.push(`${id}: ${e instanceof Error ? e.message : 'failed'}`)
    }
  }

  return { error: `No search provider answered (${failures.join('; ')})` }
}
