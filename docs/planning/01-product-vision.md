# Product Vision

## The question

> What does it actually cost to live in Zimbabwe, how affordable is that life, what drives the cost, and how is it changing?

## The thesis

Research (`00-research-findings.md`) surfaced one fact that reorganises the entire product:

**On 18 September 2026, one US dollar was worth 26.65 ZiG officially, 27.31 as the maximum businesses may legally charge, 30–33 informally, and 40.00 in cash. Simultaneously, OK Supermarket's till rate was 32.00 and Liquid Home's was 26.50.**

A ~50% spread between the official and cash rate means the *same basket of goods* costs two households radically different amounts depending on how they are paid and where they shop. ZIMSTAT confirms this at the macro level by publishing **three separate CPI series** (ZWG 2.9% y/y, USD 3.1%, weighted 3.2%) — the state itself does not believe a single inflation number describes Zimbabwe.

So:

> **Life in Zim's core insight is that "the price" of something in Zimbabwe is not a number. It is a number plus a currency plus a rate basis plus a place plus a date.**

Every competitor collapses that into one column. That collapse is where the intelligence is lost — and it is exactly what makes those products price lists rather than cost-of-living tools.

## What Life in Zim is

A **cost-of-living intelligence platform** that answers questions about *living*, not shopping:

- What does it cost to live alone in Bulawayo — and is that affordable on my salary?
- What happens to my budget if rent rises USD 50, or if I start driving instead of taking a kombi?
- Why did my monthly cost go up when official inflation says 2.9%?
- Am I above or below the official poverty line?

Prices are **inputs**. The outputs are household cost models, affordability verdicts, scenario simulations, trend explanations and grounded answers.

## What Life in Zim is not

- Not a grocery price comparison site. We are not ZimPriceCheck or Pricelyst renamed.
- Not a shopping assistant. We never optimise a trolley.
- Not a chatbot with a database behind it. The AI is an interface to a deterministic engine, never the source of a number.
- Not a dashboard of cards. Cards are what you build when you have no thesis.

## The five product commitments

**1. Every number carries its provenance.**
Source, collection method, timestamp, currency, rate basis, confidence. A ZERA-gazetted tariff and a community rent report live in the same system but must never look alike on screen.

**2. Arithmetic is deterministic and inspectable.**
Every computed figure can be expanded into the exact inputs and steps that produced it. The LLM never performs arithmetic; it calls the same calculation engine the UI calls.

**3. Uncertainty is shown, not hidden.**
Fuel prices are gazetted and near-certain. Rent is community-reported and uncertain. Housing data confidence is *lower* and the interface says so. A platform that presents both with equal confidence is lying.

**4. Currency is explicit, always.**
No figure appears without its currency and the rate basis used to convert it. Users choose their rate basis (official / interbank / informal / cash) and the entire platform re-computes.

**5. Browsing requires no account.**
Accounts exist for saved scenarios, contribution history and alerts. Nothing else is gated.

## Differentiation

| | ZimPriceCheck / Pricelyst | Numbeo-style | **Life in Zim** |
|---|---|---|---|
| Unit of analysis | product price | city average | **household** |
| Currency | single column | single | **multi-rate, user-chosen basis** |
| Provenance | implicit | crowd, unweighted | **per-observation, visible** |
| Uncertainty | not shown | not shown | **explicit confidence** |
| Official statistics | referenced | absent | **integrated layer** |
| Personalisation | none | none | **scenario engine** |
| AI | none / bolt-on | none | **grounded, tool-calling** |

## Success criteria

A first-time visitor understands within 15 seconds what living in Zimbabwe costs *and* that the answer depends on their currency. A user can build a household profile and get an affordability verdict with every input traceable. A user can ask the AI a question and receive an answer whose numbers all came from the deterministic engine, with sources attached. And a user can see which figures we are confident about and which we are not.
