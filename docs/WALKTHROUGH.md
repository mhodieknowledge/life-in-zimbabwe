# Life in Zim — what every part of it does

Written in plain language, for someone who wants to know what the platform
does without reading the code. One section per feature: what a visitor sees,
what they are asked for, and where the number comes from.

One rule runs through all of it, and it is worth stating before anything
else: **the platform never invents a figure.** Every price, rate and total
on the site traces back to something collected from a named source on a
known date. Where we do not hold something, the page says so. "We don't
have that" is an answer we are willing to give.

---

## The idea

Most cost-of-living sites are a table of prices. You look up bread, you look
up rent, you add it up yourself.

This one is meant to work the other way round. You tell it how you live —
who is in the house, how you get to work, what you plug in — and it works
out the month for you. The work of turning a life into a number is the
platform's job, not the visitor's.

That principle decides a lot of the detail below. It is why the electricity
page asks which appliances you run rather than how many units you buy, and
why the shop shelf shows one price for bread rather than making you compare
four supermarkets.

---

## The front door

The home page is a journey, not an index. It goes: this is Zimbabwe; this
could be your life; people live differently; cities differ; here is what we
hold. The aim is that someone arriving cold understands within a screen or
two that this is a thing you *use*, not a thing you *look up*.

It used to be a catalogue of category tiles with observation counts as the
headline. That taught first-time visitors the wrong thing about what the
product is, so it was replaced.

---

## Working out a life

### Life in Zimbabwe Simulator (`/plan`)

One question per screen. Where do you live, who is with you, how do you get
around, what do you run, which bundle do you buy — each asked separately,
each answered before the next appears.

The important part is what it *doesn't* do. An earlier version asked where
and who, then computed an entire life from those two answers: appliances,
fares, bundles and shopping all decided by a preset nobody saw. It produced
a confident number about somebody else. Now nothing is assumed on your
behalf without you passing through the screen that decides it.

### Build your cost of living (`/build`)

The same idea in a single flow. It asks only what a person can answer from
memory, and works out the rest from collected prices and published tariffs.

It never asks for kilowatt-hours, a monthly data spend, or a transport
budget. Those are answers, not questions — if you already knew your monthly
kWh you would not need the page.

### Simulate a change (`/simulate`)

Change one thing, see which costs move and by how much. "We put in a geyser"
costs what a geyser actually costs, drawn from the same appliance model the
electricity calculator uses, rather than a number the reader had to guess.

---

## The calculators

### Work out my ZESA bill (`/calculators/electricity`)

This is the clearest example of the platform doing the work instead of the
visitor.

You tick the appliances you own and drag a slider for how many hours each
one runs. That is all. The page turns hours into kilowatt-hours using
ordinary household appliance ratings, runs those through ZESA's published
stepped tariff, and gives you a monthly bill in both US dollars and ZiG at
the official rate.

Three things it deliberately refuses to do:

- **It does not ask for units bought.** To answer that you would already
  need to know your consumption.
- **It does not offer fixed usage phrases.** "Evenings, 6pm–10pm" is a fine
  guess and a bad cage — a geyser that runs five to seven fits none of the
  options, so the reader picks the nearest lie. Hours are dragged freely to
  whatever is true.
- **It does not calculate as you type.** Nothing is computed until you press
  Simulate. Then you get a results screen, and a separate button for the
  appliance-by-appliance breakdown if you want it.

That breakdown reports two different things, and keeps them apart on
purpose. Each appliance's **share** is its portion of your total units —
those add up to 100%. Each appliance's **saving if switched off** is what
turning it off would actually take off the bill — and because the tariff is
stepped, those do *not* add up. Presenting one as the other would overstate
the savings badly.

### Fuel and trip cost (`/calculators/fuel`)

What a given distance costs in fuel, at current ZERA pump prices, for your
vehicle and its consumption.

### Currency conversion

On the same engine as everything else, so a conversion here and a conversion
inside a household total can never disagree.

---

## Prices

### Products & prices (`/products`)

One shelf, not several.

This page used to be a rack of shops: pick Pick n Pay, see Pick n Pay's
prices. That made the reader do the comparison, and made the answer depend
on which shop they happened to open. Worse, it put a shop's name against
every figure, as though we were quoting their till.

Now a product appears once, priced at the middle of what the shops charge,
with the spread shown underneath where they disagree. No shop is named. What
one branch asked on a Tuesday is not the answer to "what does this cost" —
the middle of the market is.

Searching, filtering and paging all live in the address bar, so the page
works without JavaScript and a filtered view can be linked to.

### Explore prices (`/cost-of-living`)

The same prices arranged by category — food, transport, utilities,
government fees and so on — for browsing rather than searching.

### Transport (`/cost-of-living/transport`)

Transport is two different questions wearing one address, so the page splits
them. A driver wants the diesel price and the tolls. A commuter wants the
kombi and inDrive fares. Showing both to everyone meant everyone read past
half the page, so you pick a side and see only what applies to you.

### Trends (`/trends`)

How prices have moved over time.

One caution is built in here. Most of our deep history is denominated in
ZWL, from before the April 2024 currency change. A 2021 ZWL price carried
forward tells you nothing about today, so ZWL-era and ZiG-era figures are
never silently mixed into one line.

---

## Money

### Exchange rates (`/data/currency`)

Zimbabwe has several simultaneous USD/ZiG rates, and they differ by roughly
half. A figure without a rate basis is meaningless, so every rate is shown
with what it is.

The official rate comes from the Reserve Bank, via a Cloudflare Worker that
serves the daily rates including the buying and selling sides. The informal
rate is pooled to a single mean rather than tied to any one changer.

### Official statistics (`/data`)

Zimbabwe's official inflation, provincial price indices and poverty lines,
from ZIMSTAT.

ZIMSTAT publishes three separate inflation series — ZiG, USD and weighted —
because one number does not describe the country. All three are shown.
Official statistics are stored separately from collected prices and are
never mixed with them.

---

## Places

### Cities & provinces (`/cities`)

How costs and official inflation differ across the country. Every major city
is rankable, with a modern photograph of its centre.

### Which city is cheaper (`/compare`)

Pick your household, see the cities ranked cheapest first.

This page used to offer three comparison modes rendered as a matrix with
rows like "COICOP 04.1" and a headline spread between rate bases. It was
built for someone auditing the engine, not for someone deciding where to
live. Now it answers one question.

### Rent

Rent is shown as a range by city and density tier, alongside actual
listings with contact details where we have them.

Be clear about what this is: it is a **reference band**, not observed
listings. The property portals either disallow crawling residential
listings or block automated access outright. The band is labelled as an
estimate everywhere it appears, and the page invites you to tell us what you
actually pay — which is the only way it gets better.

---

## Government

Certificates and statutory documents are curated down to the ones people
actually need, presented as searchable cards.

Alongside them is a bills section — currently ZINARA's toll schedule, in
both currencies — taken from the body that sets it rather than from an
aggregator. That matters:
an aggregator refreshes some pages weekly and leaves others untouched for
two years, and nothing on the page tells you which is which. Where a body
publishes its own numbers, we read them there.

---

## Ask (`/ask`)

A chat. Ask what something costs; follow up with "what about Bulawayo?" and
it carries the thread.

**How it is kept honest.** The assistant has no knowledge of Zimbabwean
prices and is not permitted to recall, estimate or infer one. It can only
call tools — the same functions the rest of the site calls — and report what
they return. Then every single number in its answer is checked against what
those tools actually produced. A figure that no tool returned means the
answer is rejected and regenerated under a stricter instruction; if it fails
again, a deterministic engine answers instead.

So the assistant and the site cannot disagree, and the assistant cannot
state a price that does not exist in the database.

**What runs it.** Grey (`grey-api.vercel.app`), which fronts many models
behind one endpoint and needs no API key. It leads with Gemini 3.1 and
rotates through the rest when one fails — which happens often, since the
upstream models are free. A model that returns an empty response is treated
as a failure exactly like an error, and the next one is tried.

Grey does not support tool calling, so the tools are described in the prompt
and the model replies with a small JSON object that is parsed back. This is
invisible to the rest of the system: the grounded loop and the numeric check
are unchanged.

If no model answers in time, the deterministic engine takes over. It covers
the core question shapes — electricity, fuel, rent, the exchange rate, a
household total — with full grounding and no external calls. **The assistant
works with no API key configured at all.**

---

## Contribute (`/contribute`)

Report a price you actually paid.

This exists because two things genuinely cannot be collected automatically:
rent, and some supermarket staples. Contributed prices are held separately
from scraped ones and are never presented as though they were official.

---

## Where the numbers come from

Collectors run on a schedule in GitHub Actions rather than in the web
process, so a slow government PDF can never block a page from rendering.

| What | Source | How often |
|---|---|---|
| Exchange rates, ZESA tariff | RBZ (via the iNasi worker), ZESA | Every 6 hours |
| Supermarket prices | TM Pick n Pay, SPAR, Greens | Daily |
| Official statistics, fuel history, statutory fees, government bills | ZIMSTAT, ZERA, ZimPriceCheck, ZINARA | Daily |

Two runs never overlap, because writing an observation checks for a
duplicate and then inserts, and concurrent runs would race that gap.

**The live-price floor.** Only observations from the current year count
towards a current price. Older rows are kept — they are real records and
they drive the trends page — but they never answer "what does this cost
today".

**Pooling.** Where several shops sell the same thing, we take the median of
the most recent observation per shop. For a general question like "what does
bread cost", we pool every bread product on the shelf and report the middle
one, with the middle half of the shelf as the range. We deliberately do not
quote the cheapest and dearest packets as a range — pooling a bread roll
with a party loaf would tell you bread costs between 16 cents and 30
dollars, which is true and useless.

---

## Things we do not hold

Stated plainly, and worked out from the data rather than from a list
somebody typed once:

- **Rent** is a reference band, not observed listings — the portals block
  automated collection.
- **Kombi fares** are not published by anyone and are not collectable.
- **Coverage skews to Harare**, so city comparison is weaker than it looks.

That list is generated by checking the database, not asserted. An earlier
hard-coded version was still telling visitors we had no staple prices while
the shelf held 104 loaves of bread. A gap list that is remembered rather
than measured decays into a list of things that used to be true — which is
worse than no list, because it is stated with confidence.
