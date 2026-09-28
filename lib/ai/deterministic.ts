/**
 * Deterministic assistant.
 *
 * Not a degraded fallback: for the question shapes this product is actually
 * about, a language model is not required. A rules-based matcher recognises
 * the intent, calls the same tools, and renders the result from templates.
 *
 * This runs when no provider key is configured, when every provider fails,
 * and whenever the grounding validator rejects a generated answer twice.
 */
import { runTool, type ToolResult } from './tools'
import { BASIS_LABELS, type RateBasis } from '../currency'
import { unitName } from '../format'

export type AssistantAnswer = {
  text: string
  toolCalls: { name: string; args: Record<string, unknown>; result: ToolResult }[]
  sources: { name: string; url?: string | null }[]
  assumptions: string[]
  provider: string
  grounded: boolean
}

type Intent = {
  id: string
  test: RegExp
  handle: (m: RegExpMatchArray, q: string) => Promise<AssistantAnswer | null>
}

/**
 * The answer first, in one line.
 *
 * A reader asking "can a family of four live on US$1,500" is asking a
 * yes-or-no question and deserves a yes or a no. The arithmetic that
 * justifies it goes underneath, where they can check it if they want to.
 */
function verdict(surplus: number, pressurePct: number, income: string): string {
  if (surplus <= 0) return `**No — ${income} a month does not cover it.**`
  if (pressurePct <= 50) return `**Yes — ${income} a month covers this comfortably.**`
  if (pressurePct <= 80) return `**Yes, but it is tight.** ${income} a month covers it with little room spare.`
  return `**Only just.** ${income} a month is almost entirely spoken for.`
}

/** COICOP headings are for statisticians. */
function plainCategory(c: string): string {
  const map: Record<string, string> = {
    'Food & non-alcoholic drinks': 'Food',
    'Communications': 'Phone and data',
    'Housing': 'Rent',
  }
  return map[c] ?? c
}

function money(v: number, ccy: string, dp = 2) {
  const sym = ccy === 'USD' ? 'US$' : ccy === 'ZWG' ? 'ZiG ' : `${ccy} `
  return `${sym}${v.toLocaleString('en', { minimumFractionDigits: dp, maximumFractionDigits: dp })}`
}

function collectSources(calls: AssistantAnswer['toolCalls']) {
  const out = new Map<string, { name: string; url?: string | null }>()
  for (const c of calls) {
    const d = c.result.data as { sources?: { name: string; url?: string | null }[] } | undefined
    for (const s of d?.sources ?? []) out.set(s.name, s)
  }
  return [...out.values()]
}

const ARCHETYPE_WORDS: Record<string, string> = {
  alone: 'single', single: 'single', 'by myself': 'single', 'one person': 'single',
  family: 'family', 'family of four': 'family', kids: 'family', children: 'family',
  student: 'student', couple: 'couple', 'two of us': 'couple',
}

/** "a family of four", "household of 5" — in words or digits. */
const NUMBER_WORDS: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8,
}

export function detectHouseholdSize(q: string): number | null {
  const m = q.match(/\b(?:family|household|home)\s+of\s+(\d+|one|two|three|four|five|six|seven|eight)\b/i)
  if (!m) return null
  const raw = m[1].toLowerCase()
  const n = NUMBER_WORDS[raw] ?? Number(raw)
  return Number.isFinite(n) && n >= 1 && n <= 12 ? n : null
}

function detectArchetype(q: string): string {
  for (const [word, arch] of Object.entries(ARCHETYPE_WORDS)) {
    if (q.includes(word)) return arch
  }
  /* "a family of four" names a household without using any of the
     archetype words, and answering it as a single person is not a near
     miss — it is a different question. */
  const size = detectHouseholdSize(q)
  if (size != null) return size >= 3 ? 'family' : size === 2 ? 'couple' : 'single'
  return 'single'
}

/** The currencies a reader names, in the words they use for them. */
const CURRENCY_WORDS: [RegExp, string][] = [
  [/^(us\s*dollars?|usd|us\$|\$|dollars?|bucks|greenbacks?)$/i, 'USD'],
  [/^(zig|zwg|zigs|zig\s*dollars?)$/i, 'ZWG'],
  [/^(rand|zar|r)$/i, 'ZAR'],
  [/^(pula|bwp|p)$/i, 'BWP'],
]
const CURRENCY_TOKEN = String.raw`(us\s*dollars?|usd|dollars?|bucks|zig\s*dollars?|zigs?|zwg|rand|zar|pula|bwp)`

function currencyCode(word: string | undefined): string | null {
  if (!word) return null
  const w = word.trim()
  return CURRENCY_WORDS.find(([re]) => re.test(w))?.[1] ?? null
}

/**
 * "What is 500 rand worth in US dollars?", "convert 100 USD to ZiG",
 * "how much is $20 in zig". The amount, the two currencies, and — for
 * the ZiG — which of the rates, since there is no single one.
 */
function parseConversion(q: string): { amount: number; from: string; to: string } | null {
  const m = q.match(
    new RegExp(
      String.raw`(us\$|\$|\br\s?(?=\d))?\s*(\d[\d,]*(?:\.\d+)?)\s*${CURRENCY_TOKEN}?\b[^?]*?\b(?:in|to|into|as|for)\s+(?:us\s+)?${CURRENCY_TOKEN}`,
      'i',
    ),
  )
  if (!m) return null
  const amount = Number(m[2].replace(/,/g, ''))
  const from = currencyCode(m[3]) ?? (m[1] ? (/r/i.test(m[1]) ? 'ZAR' : 'USD') : null)
  const to = currencyCode(m[4])
  if (!from || !to || from === to || !Number.isFinite(amount) || amount <= 0) return null
  return { amount, from, to }
}

const INTENTS: Intent[] = [
  /* Before the exchange-rate intent, which would otherwise catch "rate"
     and list every basis instead of doing the sum that was asked for. */
  {
    id: 'convert',
    test: new RegExp(String.raw`\d[^?]*\b(?:in|to|into|as|for)\s+(?:us\s+)?${CURRENCY_TOKEN}\b`, 'i'),
    handle: async (_m, q) => {
      const c = parseConversion(q)
      if (!c) return null
      const basis = /\bcash\b/.test(q) && (c.from === 'ZWG' || c.to === 'ZWG') ? 'cash' : 'official'

      const r = await runTool('convert_currency', { amount: c.amount, from: c.from, to: c.to, basis })
      if (!r.ok) return null
      const d = r.data as {
        input: number; from: string; to: string; basis_label: string
        result: number; rate: number; rate_inverse: number; rate_date: string; via?: string
      }

      const fmt = (v: number, ccy: string) =>
        ccy === 'USD' ? money(v, 'USD') : ccy === 'ZWG' ? money(v, 'ZWG') : `${ccy === 'ZAR' ? 'R' : 'P'}${v.toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
      const perUsd = d.from === 'USD' ? d.rate : d.to === 'USD' ? d.rate_inverse : null
      const quoted = d.from === 'USD' ? d.to : d.from

      const text = [
        `**${fmt(d.input, d.from)} is ${fmt(d.result, d.to)}** at the ${d.basis_label.toLowerCase().replace(/\s*rate$/, '')} rate, as of ${d.rate_date}.`,
        perUsd != null ? `That rate is ${perUsd.toFixed(4)} ${quoted === 'ZWG' ? 'ZiG' : quoted} per US$1.` : '',
        d.via ? `Converted through the US dollar, since the two are not quoted against each other directly.` : '',
        (c.from === 'ZWG' || c.to === 'ZWG') && basis === 'official'
          ? 'Zimbabwe has several ZiG rates at once — official, interbank, informal and cash — and they differ by around half. Ask for "the cash rate" to see the street figure.'
          : '',
      ].filter(Boolean).join(' ')

      return {
        text,
        toolCalls: [{ name: 'convert_currency', args: { amount: c.amount, from: c.from, to: c.to, basis }, result: r }],
        sources: [], assumptions: [], provider: 'deterministic', grounded: true,
      }
    },
  },

  /**
   * "how much is rent in Kumalo" / "what does a 3-bedroom house cost in Harare"
   *
   * Rent is the largest line in any budget and the most asked-about, so it
   * has to work without a model key. The suburb and bedroom count are
   * pulled out of the sentence; anything not stated falls back to the
   * housing model's own defaults.
   */
  {
    id: 'rent',
    test: /\b(rent|renting|rental|accommodation|house|flat|apartment|bedroom|cottage|lodgings)\b/i,
    handle: async (_m, q) => {
      const all = await runTool('list_suburbs', { city_id: 'bulawayo-city' })
      const hre = await runTool('list_suburbs', { city_id: 'harare-city' })
      type S = { id: string; name: string }
      const suburbs: S[] = [
        ...(((all.data as { suburbs?: S[] })?.suburbs) ?? []),
        ...(((hre.data as { suburbs?: S[] })?.suburbs) ?? []),
      ]

      const suburb = suburbs.find((s) => q.includes(s.name.toLowerCase()))
      const cityId = suburb
        ? (suburb.id.startsWith('hre-') ? 'harare-city' : 'bulawayo-city')
        : /\bharare\b/.test(q) ? 'harare-city'
        : /\bbulawayo\b/.test(q) ? 'bulawayo-city'
        : null

      // Without a city there is nothing to look up, and guessing one would
      // answer a question nobody asked.
      if (!cityId) return null

      const bedrooms = Number(q.match(/(\d)\s*[- ]?\s*bed/)?.[1]) || undefined
      const propertyType =
        /\bflat|apartment\b/.test(q) ? 'flat'
        : /\bcottage\b/.test(q) ? 'cottage'
        : /\broom\b/.test(q) ? 'room'
        : /\bhouse\b/.test(q) ? 'house'
        : undefined

      const r = await runTool('get_housing_estimate', {
        city_id: cityId,
        suburb_id: suburb?.id,
        ...(propertyType && bedrooms ? { property_type: propertyType, bedrooms } : {}),
        ...(bedrooms && !propertyType ? { property_type: 'house', bedrooms } : {}),
      })
      if (!r.ok) return null

      const d = r.data as {
        property: string; monthly_low: number; monthly_typical: number; monthly_high: number
        currency: string; confidence: string; covers: string; based_on: string; basis_note: string
      }
      const where = suburb ? suburb.name : cityId === 'harare-city' ? 'Harare' : 'Bulawayo'

      return {
        text: [
          `**${d.currency}$${d.monthly_low}–${d.monthly_high} a month** for a ${d.property} in ${where}.`,
          '',
          `Typically around ${d.currency}$${d.monthly_typical}. This covers ${d.covers}.`,
          '',
          d.based_on === 'editorial'
            ? `Confidence is ${d.confidence}: rental listings cannot be collected, so this is a reference range rather than observed prices. If you know what you pay, adding it makes this better for everyone.`
            : `Confidence is ${d.confidence}, from ${d.based_on} data.`,
        ].join('\n'),
        toolCalls: [{ name: 'get_housing_estimate', args: { city_id: cityId, suburb_id: suburb?.id }, result: r }],
        sources: [], assumptions: [d.basis_note], provider: 'deterministic' as const, grounded: true,
      }
    },
  },

  // "what is the exchange rate" / "official vs cash rate"
  {
    id: 'exchange_rate',
    test: /\b(exchange rate|rate|usd to zig|zig to usd|dollar rate|cash rate|black market|parallel)\b/i,
    handle: async () => {
      const r = await runTool('get_exchange_rates', {})
      if (!r.ok) return null
      const d = r.data as {
        rates: { basis: string; label: string; retailer: string | null; rate: number; as_of: string }[]
        spread_official_to_cash_pct: number | null
      }
      const main = d.rates.filter((x) => !x.retailer)
      const lines = main.map((x) => `- **${x.label}**: ${x.rate.toFixed(4)} ZiG per US$1`)
      const retail = d.rates.filter((x) => x.retailer)

      const text = [
        `There is no single exchange rate in Zimbabwe. These were all in force on ${main[0]?.as_of}:`,
        '',
        ...lines,
        '',
        retail.length
          ? `Retailers also set their own till rates: ${retail.map((x) => `${x.retailer} at ${x.rate.toFixed(2)}`).join(', ')}.`
          : '',
        '',
        d.spread_official_to_cash_pct != null
          ? `The gap between the official rate and the cash rate is **${d.spread_official_to_cash_pct.toFixed(1)}%**. That is the difference between what a ZiG salary is worth on paper and what it buys in practice.`
          : '',
      ].filter(Boolean).join('\n')

      return {
        text,
        toolCalls: [{ name: 'get_exchange_rates', args: {}, result: r }],
        sources: [{ name: 'ZimPriceCheck', url: 'https://zimpricecheck.com/' }],
        assumptions: [],
        provider: 'deterministic',
        grounded: true,
      }
    },
  },

  // "how much does electricity cost for 300 units"
  {
    id: 'electricity',
    test: /\b(electricity|zesa|zetdc|power|units?|kwh)\b/i,
    handle: async (_m, q) => {
      const num = q.match(/(\d[\d,]*)\s*(units?|kwh)/i) ?? q.match(/(\d[\d,]*)/)
      const kwh = num ? Number(num[1].replace(/,/g, '')) : 200
      if (!Number.isFinite(kwh) || kwh <= 0 || kwh > 10_000) return null

      const r = await runTool('compute_electricity', { kwh })
      if (!r.ok) return null
      const d = r.data as {
        kwh: number; total: number; currency: string; effective_per_unit: number | null
        steps: { band: string; detail: string; cost: number }[]
        as_of: string; sources: { name: string; url?: string | null }[]; assumptions: string[]
      }

      const bandLines = d.steps
        .filter((s) => !['Subtotal', 'Total'].includes(s.band) && !s.band.startsWith('REA'))
        .map((s) => `- ${s.band}: ${s.detail} = ${money(s.cost, d.currency)}`)

      const text = [
        `**${money(d.total, d.currency)}** for ${d.kwh} units.`,
        '',
        'ZETDC bills in steps, so the cost per unit rises as you buy more:',
        '',
        ...bandLines,
        ...d.steps.filter((s) => s.band.startsWith('REA') || s.band === 'Subtotal' || s.band === 'Total')
          .map((s) => `- ${s.band}: ${money(s.cost, d.currency)}`),
        '',
        d.effective_per_unit
          ? `That works out at ${money(d.effective_per_unit, d.currency, 4)} per unit on average — higher than the first band's rate, because of the steps.`
          : '',
        '',
        `Tariff as published on ${d.as_of}.`,
      ].filter(Boolean).join('\n')

      return {
        text,
        toolCalls: [{ name: 'compute_electricity', args: { kwh }, result: r }],
        sources: d.sources, assumptions: d.assumptions,
        provider: 'deterministic', grounded: true,
      }
    },
  },

  // "how much fuel for 1000 km"
  {
    id: 'fuel',
    test: /\b(fuel|petrol|diesel|drive|driving|km|kilometre|kilometer|trip)\b/i,
    handle: async (_m, q) => {
      const num = q.match(/(\d[\d,]*)\s*km/i) ?? q.match(/(\d[\d,]*)/)
      const km = num ? Number(num[1].replace(/,/g, '')) : null

      /* "How much is a litre of diesel?" has no distance in it, and used to
         fall through to a catalogue search for "litre diesel" that found
         nothing. It is the pump price being asked for. */
      if (km == null && /\b(petrol|diesel|fuel)\b/i.test(q)) {
        const which = /\bdiesel\b/i.test(q) && !/\bpetrol\b/i.test(q) ? ['diesel']
          : /\bpetrol\b/i.test(q) && !/\bdiesel\b/i.test(q) ? ['petrol']
          : ['petrol', 'diesel']
        const calls: AssistantAnswer['toolCalls'] = []
        const lines: string[] = []
        for (const id of which) {
          const r = await runTool('get_price', { item_id: id })
          calls.push({ name: 'get_price', args: { item_id: id }, result: r })
          if (!r.ok) continue
          const d = r.data as { item: string; median: number; currency: string; unit: string; as_of: string }
          lines.push(`**${d.item}**: ${money(d.median, d.currency)} per ${unitName(d.unit)}, as of ${d.as_of}.`)
        }
        if (!lines.length) return null
        return {
          text: [...lines, '', 'Pump prices are set by ZERA and change monthly. Ask about a trip — "fuel for 300 km" — and I will work out the cost.'].join('\n'),
          toolCalls: calls,
          sources: [], assumptions: [], provider: 'deterministic', grounded: true,
        }
      }

      if (km == null || !Number.isFinite(km) || km <= 0) return null

      const type = /suv|truck|hilux|ranger|fortuner|4x4/i.test(q) ? 'suv'
        : /hybrid|aqua|prius/i.test(q) ? 'hybrid' : 'saver'

      const r = await runTool('compute_fuel_cost', { distance_km: km, vehicle_type: type })
      if (!r.ok) return null
      const d = r.data as {
        distance_km: number; vehicle: string; km_per_litre: number; total: number; currency: string
        cost_per_km: number | null; steps: { label: string; detail: string; value: number }[]
        as_of: string; sources: { name: string; url?: string | null }[]; assumptions: string[]
      }

      const text = [
        `**${money(d.total, d.currency)}** in fuel for ${d.distance_km.toLocaleString()} km.`,
        '',
        ...d.steps.map((s) => `- ${s.label}: ${s.detail} → ${s.value?.toLocaleString()}`),
        '',
        d.cost_per_km ? `That is ${money(d.cost_per_km, d.currency, 4)} per kilometre.` : '',
        '',
        `Based on a ${d.vehicle.toLowerCase()} at ${d.km_per_litre} km per litre, at pump prices as of ${d.as_of}. If you know your own consumption, the figure changes proportionally.`,
      ].filter(Boolean).join('\n')

      return {
        text,
        toolCalls: [{ name: 'compute_fuel_cost', args: { distance_km: km, vehicle_type: type }, result: r }],
        sources: d.sources, assumptions: d.assumptions,
        provider: 'deterministic', grounded: true,
      }
    },
  },

  /**
   * "what does it cost to live alone in Bulawayo", and — the question
   * people actually type — "can a family of four live on US$1,500 a
   * month?"
   *
   * That second one used to fall through to "I could not match that",
   * directly under a list that offered "whether an income covers it".
   * The pattern had "live alone" and not "live on". Whether an income
   * covers a household is the question this whole platform exists to
   * answer, and it has to work when no model is reachable, so the
   * phrasings are written out rather than assumed.
   */
  {
    id: 'household_cost',
    test: /\b(cost to live|live alone|live on|living cost|cost of living|afford|month(ly)? cost|budget|salary|income|get by|survive on|manage on|enough to live|family of|household of)\b/i,
    handle: async (_m, q) => {
      const archetype = detectArchetype(q)
      const size = detectHouseholdSize(q)
      const household = size
        ? `household of ${size}`
        : archetype === 'family' ? 'family'
        : archetype === 'couple' ? 'couple'
        : archetype === 'student' ? 'student'
        : 'single person'

      /* "on US$1,500 a month", "earns 800", "a salary of 1200". The
         amount has to be a real one: "family of four" must not be read
         as an income of four dollars. */
      const incomeMatch = q.match(/(?:earn(?:s|ing)?|income|salary|budget|on|with)\s*(?:of\s*)?(?:us\$|usd|\$)\s*([\d,]+(?:\.\d+)?)/i)
        ?? q.match(/(?:us\$|usd|\$)\s*([\d,]+(?:\.\d+)?)/i)
      const income = incomeMatch ? Number(incomeMatch[1].replace(/,/g, '')) : 0

      const args: Record<string, unknown> = { archetype, income_monthly: income }
      const r = await runTool('compute_household_cost', args)
      if (!r.ok) return null
      const d = r.data as {
        total: number; essential: number; currency: string; rate_basis: string; as_of: string
        lines: { category: string; amount: number; basis: string; calculated: boolean; missing_reason?: string }[]
        uncalculated_areas: string[]
        affordability: null | {
          income: number; surplus: number; expense_pressure_pct: number
          pressure_band: string; poverty_class: string; poverty_ratio: number | null
          household_poverty_line: number | null
        }
      }

      const calculated = d.lines.filter((l) => l.calculated)
      const text = [
        /* Lead with the answer they asked for, in the words they asked
           it in. The previous version opened with "Based on what we
           currently hold, a **family** household comes to US$470.46 a
           month" and closed with a poverty-line multiple to one decimal
           place. Every figure in it was true and the reader still had to
           do the work: is that a yes or a no? Someone asking whether
           they can live on a salary wants to be told. */
        d.affordability
          ? verdict(d.affordability.surplus, d.affordability.expense_pressure_pct, money(d.affordability.income, d.currency))
          : `A ${household} spends about **${money(d.total, d.currency)}** a month on the things we can price.`,
        '',
        d.affordability
          ? `The bills below come to about ${money(d.total, d.currency)} a month, which leaves roughly ${money(d.affordability.surplus, d.currency)} of that income.`
          : '',
        '',
        ...calculated.map((l) => `- ${plainCategory(l.category)}: ${money(l.amount, d.currency)}`),
        '',
        /* The gap matters more than the total, so it is said in plain
           words rather than filed under a heading called "incomplete". */
        d.uncalculated_areas.length
          ? `Rent is not in that figure — we hold no observed rent for this home, so adding it would be guessing. Expect rent to be the largest bill of the month.`
          : '',
        '',
        `Prices are from ${d.as_of}.`,
      ].filter(Boolean).join('\n')

      return {
        text,
        toolCalls: [{ name: 'compute_household_cost', args, result: r }],
        sources: [{ name: 'ZiMINDEX calculation engine' }],
        assumptions: ['Uses our standard consumption assumptions for this household type; adjust them in the household builder.'],
        provider: 'deterministic', grounded: true,
      }
    },
  },

  // "what is inflation" / "explain the CPI"
  {
    id: 'inflation',
    test: /\b(inflation|cpi|consumer price|poverty line|statistic)\b/i,
    handle: async (_m, q) => {
      const kind = /poverty/i.test(q) ? 'poverty' : /province|provincial|region/i.test(q) ? 'provincial' : 'inflation'
      const r = await runTool('get_official_statistics', { kind })
      if (!r.ok) return null
      const d = r.data as Record<string, unknown>

      let body = ''
      if (kind === 'inflation') {
        const h = d.headline_inflation as { series: string; year_on_year_pct: number | null; month_on_month_pct: number | null; period: string }[]
        body = [
          `Zimbabwe publishes three inflation rates, because households transact in more than one currency. For ${h[0]?.period}:`,
          '',
          ...h.map((x) => `- **${x.series}**: ${x.year_on_year_pct?.toFixed(1)}% year on year, ${x.month_on_month_pct?.toFixed(1)}% month on month`),
          '',
          'The ZiG figure matters if you are paid in ZiG; the US dollar figure if you are paid in dollars. The weighted figure combines them by how much of the economy uses each.',
        ].join('\n')
      } else if (kind === 'provincial') {
        const p = d.provincial_inflation as { province: string; year_on_year_pct: number; currency: string }[]
        body = [
          `Year-on-year ${p[0]?.currency} inflation by province:`,
          '',
          ...p.map((x) => `- ${x.province}: ${x.year_on_year_pct.toFixed(1)}%`),
        ].join('\n')
      } else {
        const pl = d.poverty_lines as { food_poverty_line: number; total_consumption_poverty_line: number; currency: string; period: string } | null
        if (!pl) return null
        body = [
          `ZIMSTAT publishes two poverty lines, per person per month (${pl.period}):`,
          '',
          `- **Food Poverty Line**: ${money(pl.food_poverty_line, pl.currency)} — what one person needs for a daily minimum of 2,100 calories.`,
          `- **Total Consumption Poverty Line**: ${money(pl.total_consumption_poverty_line, pl.currency)} — the food line plus basic non-food consumption.`,
          '',
          'We use these rather than inventing our own threshold, so affordability verdicts rest on government methodology.',
        ].join('\n')
      }

      return {
        text: `${body}\n\nSource: ZIMSTAT (Zimbabwe National Statistics Agency).`,
        toolCalls: [{ name: 'get_official_statistics', args: { kind }, result: r }],
        sources: [{ name: 'ZIMSTAT', url: 'https://zimstat.co.zw/' }],
        assumptions: [], provider: 'deterministic', grounded: true,
      }
    },
  },

  // "how much is X" — a specific item
  {
    id: 'item_price',
    test: /\b(price of|price for|how much (is|are|does|do)|cost of|what (does|do|would) .{2,60}\bcost)\b/i,
    handle: async (_m, q) => {
      // Keep only letters and spaces. A search term is a product name; it
      // should never carry digits, currency symbols or punctuation from the
      // question, both because they do not help the lookup and because the
      // term is echoed back when nothing matches. Reflecting user text
      // verbatim would let an injected phrase like "rent is US$500" appear
      // to be something the platform said.
      const cleaned = q
        .replace(/.*?(?:price of|price for|how much (?:is|are|does|do)|cost of|what (?:does|do|would))\s*/i, '')
        .replace(/[^a-z\s]/gi, ' ')
        .replace(/\b(a|an|the|cost|costs|in|zimbabwe|now|today|currently|is|are|for|of|per|loaf|loaves|litre|liter|litres|bottle|packet|pack|bag|tin|can|bar|kg|kilo|kilogram|dozen|one|single)\b/gi, ' ')
        .trim()
      const words = cleaned.split(/\s+/).filter(Boolean).slice(0, 3)
      const term = words.join(' ').trim()
      if (term.length < 3) return null

      /* The pooled shelf price first: someone asking what bread costs
         means bread, not one shop's branded loaf, and this is the figure
         the site itself shows. */
      const shop = await runTool('get_shop_price', { item: term })
      /* Only when what it priced is what was asked about. The shelf's
         classifier files paraffin under "fuel", and answering a paraffin
         question with the pump price of petrol is worse than not
         answering. A shared word is enough: "mealie meal" and "maize
         meal" are the same thing. */
      const pooledAs = String((shop.data as { item?: string } | undefined)?.item ?? '').toLowerCase().split(/\s+/)
      const sameThing = pooledAs.some((w) => w.length >= 3 && words.some((t) => t.startsWith(w) || w.startsWith(t)))
      if (shop.ok && sameThing) {
        const d = shop.data as {
          item: string; typical: number; usual_low: number; usual_high: number
          products_pooled: number; unit: string; currency: string; as_of: string
          common_packs?: { pack: string; typical: number; products: number }[]
        }
        const name = d.item.charAt(0).toUpperCase() + d.item.slice(1)
        /* "Eggs cost", "sugar costs". */
        const costs = /[^s]s$/i.test(d.item) ? 'cost' : 'costs'
        const perUnit = d.unit === 'count' ? 'an item' : `per ${unitName(d.unit)}`
        /* The pack first: "a 2 kg pack of sugar is about US$2.90" is the
           price a shopper recognises; per kilogram is for comparing. */
        const packs = (d.common_packs ?? []).filter((k) => k.pack && k.pack !== 'single')
        const lead = packs.length
          ? `**${name}** typically ${costs} **${money(packs[0].typical, d.currency)}** for ${packs[0].pack}${
              packs[1] ? `, or ${money(packs[1].typical, d.currency)} for ${packs[1].pack}` : ''
            }, in the shops we track. That works out at about ${money(d.typical, d.currency)} ${perUnit}.`
          : `**${name}** typically ${costs} **${money(d.typical, d.currency)}** ${perUnit} in the shops we track.`
        return {
          text: [
            lead,
            d.usual_low !== d.usual_high
              ? `Most of the shelf sits between ${money(d.usual_low, d.currency)} and ${money(d.usual_high, d.currency)} ${perUnit}, across ${d.products_pooled} product${d.products_pooled === 1 ? '' : 's'}.`
              : '',
            `Prices as of ${d.as_of}.`,
          ].filter(Boolean).join(' '),
          toolCalls: [{ name: 'get_shop_price', args: { item: term }, result: shop }],
          sources: [], assumptions: [], provider: 'deterministic', grounded: true,
        }
      }

      /* The whole phrase only. Searching word by word looked helpful and
         was not: "rent" found "line rental" and "kombi fare in Harare"
         found a Harare–Mutare bus ticket, each quoted as the answer. */
      const search = await runTool('search_items', { query: term, limit: 5 })
      const matches = (search.data as { matches?: { id: string; name: string; has_current_price?: boolean }[] } | undefined)?.matches ?? []
      if (!matches.length) {
        return {
          text: `We do not hold a price for "${term}". You can see everything we do hold under Cost of living, and adding a price you have paid would help.`,
          toolCalls: [{ name: 'search_items', args: { query: term }, result: search }],
          sources: [], assumptions: [], provider: 'deterministic', grounded: true,
        }
      }

      // Priced matches first; an unpriced name match is a worse answer.
      const ordered = [...matches].sort((a, b) => Number(b.has_current_price) - Number(a.has_current_price))
      for (const m of ordered) {
        const r = await runTool('get_price', { item_id: m.id })
        if (!r.ok) continue
        const d = r.data as {
          item: string; median: number; min: number; max: number; unit: string; currency: string
          observations: number; thin_data: boolean; as_of: string; freshness: string
          sources: { name: string; url?: string | null }[]; warnings: string[]
        }
        // The thin-data warning is already stated in prose, so drop the
        // engine's duplicate of it rather than saying it twice.
        const extraWarnings = d.warnings.filter((w) => !/^thin data/i.test(w))
        const text = [
          `**${d.item}**: ${money(d.median, d.currency)} per ${unitName(d.unit)}.`,
          d.min !== d.max ? `Observed range ${money(d.min, d.currency)} to ${money(d.max, d.currency)}.` : '',
          `Based on ${d.observations} observation${d.observations === 1 ? '' : 's'}, most recent ${d.as_of}.`,
          d.thin_data ? 'This is thin data — treat it as indicative rather than settled.' : '',
          extraWarnings.length ? extraWarnings.join(' ') : '',
        ].filter(Boolean).join(' ')

        return {
          text,
          toolCalls: [
            { name: 'search_items', args: { query: term }, result: search },
            { name: 'get_price', args: { item_id: m.id }, result: r },
          ],
          sources: d.sources, assumptions: [], provider: 'deterministic', grounded: true,
        }
      }

      return {
        text: `We have "${ordered[0].name}" in the catalogue but hold no current price for it — only historical observations from before the 2024 currency change, which cannot be carried forward to today.`,
        toolCalls: [{ name: 'search_items', args: { query: term }, result: search }],
        sources: [], assumptions: [], provider: 'deterministic', grounded: true,
      }
    },
  },

  // "what can you tell me" / coverage
  {
    id: 'coverage',
    test: /\b(what (can|do) you|coverage|what data|do you have|gaps?)\b/i,
    handle: async () => {
      const r = await runTool('get_data_coverage', {})
      if (!r.ok) return null
      const d = r.data as {
        total_observations: number; current_era_observations: number; distinct_items: number
        official_statistics: number; known_gaps: string[]
      }
      const text = [
        `We hold ${d.total_observations.toLocaleString()} price observations across ${d.distinct_items.toLocaleString()} items, of which ${d.current_era_observations.toLocaleString()} are in the current currency era, plus ${d.official_statistics} official statistics.`,
        '',
        'I can answer questions about electricity bills, fuel and driving costs, fresh produce prices, exchange rates across every basis, government fees, official inflation and poverty lines, and what a household costs.',
        '',
        '**What we do not have:**',
        ...d.known_gaps.map((g) => `- ${g}`),
      ].join('\n')

      return {
        text,
        toolCalls: [{ name: 'get_data_coverage', args: {}, result: r }],
        sources: [], assumptions: [], provider: 'deterministic', grounded: true,
      }
    },
  },
]

/**
 * Which questions are sure enough of their shape to answer before asking
 * a model.
 *
 * The intent patterns above are written for a fallback: when every model
 * has failed, a loose match beats nothing, so "rate" alone is taken to
 * mean the exchange rate. In front of a working model that is wrong —
 * "what is the inflation rate?" would be answered with the ZiG's — so the
 * fast path asks for more: the exchange rate named as such, electricity
 * with a number of units, a fuel named by name. First match owns the
 * question; if its intent cannot answer, the model gets it.
 */
const FAST: { id: string; test: RegExp; not?: RegExp }[] = [
  { id: 'convert', test: INTENTS.find((i) => i.id === 'convert')!.test },
  { id: 'inflation', test: /\b(inflation|cpi|consumer price index|poverty line)\b/i },
  {
    id: 'exchange_rate',
    test: /\b(exchange rates?|cash rate|official rate|interbank|black market|parallel (?:market|rate)|usd to zig|zig to usd|dollar rate|zig rate|rates? (?:of|for) the (?:zig|us dollar|dollar))\b/i,
    not: /\b(interest|inflation|vat|tax|mortgage|loan|transfer|fee|charge)\b/i,
  },
  { id: 'electricity', test: /\b\d[\d,]*\s*(?:units?|kwh)\b/i },
  {
    id: 'fuel',
    test: /\b(petrol|diesel)\b|\b(fuel|drive|driving|trip)\b.*\b\d[\d,]*\s*km\b|\b\d[\d,]*\s*km\b.*\b(fuel|drive|driving|trip)\b/i,
    not: /\b(better|should|engine|generator|shortage|queue)\b/i,
  },
  {
    id: 'household_cost',
    test: /\b(family of|household of|live on|afford|salary|income|cost of living|living costs?)\b/i,
  },
  { id: 'item_price', test: INTENTS.find((i) => i.id === 'item_price')!.test },
]

/**
 * An answer only when the question is plainly one of the shapes above,
 * and null otherwise. The assistant's fast path.
 */
export async function answerFast(question: string): Promise<AssistantAnswer | null> {
  const q = question.toLowerCase().trim()

  for (const f of FAST) {
    if (!f.test.test(q) || f.not?.test(q)) continue
    const intent = INTENTS.find((i) => i.id === f.id)
    const m = intent && q.match(intent.test)
    if (!intent || !m) return null
    const answer = await intent.handle(m, q)
    if (!answer) return null
    answer.sources = answer.sources.length ? answer.sources : collectSources(answer.toolCalls)
    return answer
  }
  return null
}

export async function answerDeterministically(question: string): Promise<AssistantAnswer> {
  const q = question.toLowerCase().trim()

  for (const intent of INTENTS) {
    const m = q.match(intent.test)
    if (!m) continue
    const answer = await intent.handle(m, q)
    if (answer) {
      answer.sources = answer.sources.length ? answer.sources : collectSources(answer.toolCalls)
      return answer
    }
  }

  /* Nothing matched. Before giving up, try the catalogue — but only if
     the question is actually asking what something costs.

     Without that gate this is worse than a refusal: "tell me about
     school fees" matched SCHOOL SCISSORS and "what is the weather like"
     matched CLOTH LIKE DIAPERS, both offered with a price and a date as
     though they were answers. A confidently irrelevant reply costs more
     trust than an honest blank. */
  const asksAPrice = /\b(how much|what does|what do|cost|costs|price|priced|pay|paying|charge|charges|fare|fares|fee|fees|bill|rate|afford|expensive|cheap)\b/i.test(q)

  const words = asksAPrice
    ? q.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter((w) => w.length > 3 && !STOPWORDS.has(w))
    : []

  for (const word of words.slice(0, 4)) {
    const found = await runTool('search_items', { query: word, limit: 4 })
    const matches = (found.data as { matches?: { id: string; name: string; has_current_price?: boolean }[] } | undefined)?.matches ?? []

    /* A substring hit is not a match. The word has to stand on its own
       in the item's name, or "school" finds scissors. */
    const whole = new RegExp(`\\b${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'i')
    const priced = matches.find((m) => m.has_current_price && whole.test(m.name))
    if (!priced) continue

    const price = await runTool('get_price', { item_id: priced.id })
    if (!price.ok) continue
    const d = price.data as { item: string; median: number; currency: string; unit: string; as_of: string }

    return {
      text: [
        `**${d.item}** is ${money(d.median, d.currency)} per ${unitName(d.unit)}, as of ${d.as_of}.`,
        '',
        "That may not be exactly what you asked. Ask me about a household's monthly cost, an electricity bill, fuel for a trip, the exchange rate, or what any item costs, and I can be more precise.",
      ].join('\n'),
      toolCalls: [{ name: 'search_items', args: { query: word }, result: found }, { name: 'get_price', args: { item_id: priced.id }, result: price }],
      sources: [], assumptions: [], provider: 'deterministic', grounded: true,
    }
  }

  /* Genuinely nothing. Say what is here and what to do, rather than
     announcing a refusal — "I could not match that" told the reader
     about our matcher, which is not their problem. */
  const coverage = await runTool('get_data_coverage', {})
  const gaps = (coverage.data as { known_gaps?: string[] } | undefined)?.known_gaps ?? []

  return {
    text: [
      'I can work that out for you if you point me at one of these.',
      '',
      '- What a month costs your household, and whether an income covers it',
      '- An electricity bill from the appliances you run',
      '- Fuel for a trip, or a month of driving',
      '- The exchange rate on any basis, and what the spread costs you',
      '- What any item on the shelf costs right now',
      '- Official inflation and the poverty lines',
      '',
      gaps.length ? `One thing to know: ${gaps[0]}` : '',
    ].filter(Boolean).join('\n'),
    toolCalls: [{ name: 'get_data_coverage', args: {}, result: coverage }],
    sources: [], assumptions: [], provider: 'deterministic', grounded: true,
  }
}

/** Words too common to be worth looking up in the catalogue. */
const STOPWORDS = new Set([
  'what', 'much', 'many', 'does', 'cost', 'costs', 'price', 'prices', 'about',
  'zimbabwe', 'zimbabwean', 'harare', 'current', 'currently', 'today', 'this',
  'that', 'there', 'their', 'with', 'from', 'have', 'need', 'want', 'know',
  'tell', 'give', 'would', 'could', 'should', 'month', 'monthly', 'year',
])
