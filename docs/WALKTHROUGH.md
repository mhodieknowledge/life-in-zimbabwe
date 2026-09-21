# Life in Zim — how someone actually uses it

Written for a reader, not a developer. It follows a person from the moment
they arrive, through each thing they can do, to what happens when they ask
something we cannot answer.

One rule runs underneath all of it: **the platform does not invent figures.**
Every price, rate and total traces back to something collected from a named
source on a known date. Where we hold nothing, the page says so. "We don't
have that" is an answer we are willing to give, and you will see it used.

---

## The idea, in one paragraph

Most cost-of-living sites are a table. You look up bread, you look up rent,
you add it up yourself. This one works the other way round: you say how you
live — who is in the house, how you get to work, what you plug in — and it
works out the month. Turning a life into a number is the platform's job.

That decides most of the detail below. It is why the electricity page asks
which appliances you own rather than how many units you buy, and why the
shelf shows one price for bread rather than making you compare four shops.

---

## Arriving: the home page

It reads as a sequence rather than a menu. In order:

**1. This is Zimbabwe.** A photograph and a single promise: know what life
here will really cost. Underneath, a box to type a question and a button
into the Simulator.

**2. Start with a situation like yours.** Four cards — moving back to
Zimbabwe, young professional, family with children, and so on. Each one
opens the Simulator with that household already filled in, so nobody starts
from a blank form.

**3. The month's shopping.** One real figure: what two adults and two
children eat and wash with, priced from this week's shelves. It names how
many items of the basket are actually priced, because a total built from
half a basket is not the same fact.

> **Why there is no "cost of living by city" here.** There was, twice —
> first as photographs of each town, then as a bar chart. Both came down.
> The figure was two-thirds rent, and every rent figure on this platform is
> a compiled estimate rather than an observed listing: property portals
> block automated collection, so we hold 306 reference bands and not one
> real advert. A front page is the worst place to hand someone an estimate
> wearing the confidence of a measurement. The ranking comes back when the
> rent inside it is real. You can still compare cities — see below — where
> the page has room to say what the number is made of.

**4. What will shape your monthly budget.** Tiles for the parts of a month
that move the total most — housing, food, transport, power, connectivity.

**5. What's changing.** Recent price moves, filtered to things a household
actually budgets around. A novelty mug going up 40% is not news.

**6. Let us work out your number.** Into the Simulator.

**7. Ask.** Example questions, straight into the chat.

**8. What a normal home pays ZESA.** A real bill for an ordinary house,
priced through the published tariff.

**9. Help keep it true.** Contribute a price.

---

## Getting around

**The menu** is a floating card, not a side panel — twelve destinations as
a grid you read at a glance, in two groups: *Work it out* and *Prices and
data*. It fits on a phone screen without scrolling, and it closes when you
tap something. (It used to stay open over the page it had just been asked
to show.)

**When a page is loading**, a small spinner appears at the top saying
"Loading". Several pages are worked out from the database on every request,
so a tap can sit for a second with nothing changing — long enough to think
the link is broken and tap again. The spinner waits a moment before
appearing, so a page that arrives instantly does not flash one.

---

## Working out your own month

### The Simulator (`/plan`)

One question per screen: where you live, who is with you, how you get
around, what you run, which bundle you buy. Each is asked separately and
answered before the next appears.

What it deliberately does *not* do: an earlier version asked where and who,
then computed an entire life from those two answers — appliances, fares,
bundles and shopping all decided by a preset nobody saw. It produced a
confident number about somebody else. Now nothing is assumed on your behalf
without you passing through the screen that decides it.

### Build your cost of living (`/build`)

The same idea in one flow. It asks only what you can answer from memory and
works out the rest. It never asks for kilowatt-hours, a monthly data spend
or a transport budget — those are answers, not questions.

### Simulate a change (`/simulate`)

Change one thing, see which costs move. "We put in a geyser" costs what a
geyser costs, from the same appliance model the calculator uses.

---

## The calculators

### Work out my ZESA bill (`/calculators/electricity`)

The clearest example of the platform doing the work for you.

**You see a grid of appliances**, grouped by where they live in a house —
around the house, kitchen and laundry, heating and water. Each is a small
tile with a drawing. Tap the ones you own.

**A ticked appliance gets an Adjust button** showing when it is on —
"8pm – 6am", "always on", "30 min". Tap Adjust and a card slides up:

- **Suggestion cards first** — "Mornings only", "Morning & evening",
  "All night" — because one tap beats two dropdowns when the suggestion is
  right.
- **Then the times themselves**, From and To on a 24-hour clock. Eight at
  night to six in the morning is ten hours, and the page works that out
  rather than asking you to.
- **Appliances used in bursts** — kettle, iron, microwave, washing machine —
  get a total for the day instead. Nobody runs a kettle from 6:00 to 6:15
  and then stops, so asking for a window would be asking you to invent a
  number to satisfy the form.

**Nothing is calculated until you press Simulate.** Then you get the bill in
US dollars and in ZiG at the government rate, with the units, the average
cost per unit and the biggest single user. One more tap shows what each
appliance uses.

That breakdown reports two different things and keeps them apart on purpose.
**Share** is an appliance's portion of your units — those add to 100%.
**Saving if switched off** is what turning it off would take off the bill —
and because the tariff is stepped, those do *not* add up. Every appliance
can fairly claim to be the one pushing you into the dearest band.

> **A bug worth knowing about, because it changed people's bills.** If you
> said your geyser runs two hours, the household size was being multiplied
> in on top — so a four-person home was billed for four hours while the page
> showed the two you chose. A $61 bill read as $141. The multiplier now
> adjusts a guess only; the moment you answer for yourself, your answer
> stands.

### Fuel and trip cost (`/calculators/fuel`)

What a distance costs in fuel at current ZERA pump prices, for your vehicle.

---

## Looking things up

### Products & prices (`/products`)

**One shelf, not several.** A product appears once, priced at the middle of
what the shops charge, with the spread underneath where they disagree. No
shop is named.

It used to be a rack of shops — pick Pick n Pay, see Pick n Pay's prices —
which made *you* do the comparison and made the answer depend on which shop
you happened to open. What one branch asked on a Tuesday is not the answer
to "what does this cost". The middle of the market is.

Search and filters live in the address bar, so the page works without
JavaScript and you can link someone a filtered view.

### Explore prices (`/cost-of-living`)

The same prices by category — food, transport, utilities, government fees.

### Transport (`/cost-of-living/transport`)

Two different questions wearing one address, so you pick a side:

- **I use public transport** — intercity bus fares (Harare to Bulawayo,
  Harare to Mutare, thirty routes) and ZUPCO's fares by distance.
- **I drive** — diesel and petrol, ZINARA tolls by vehicle class and road,
  licensing and inspection fees.

> **What went wrong here, and why the split matters.** ZINARA's toll table
> was landing on the passenger side, so "Buses US$8.00" appeared under *I
> use public transport* as though it were the price of a ticket. It is eight
> dollars a bus operator pays at a tollgate. A toll schedule names the
> vehicle it applies to, and the classifier was matching the word "bus"
> before the word "toll".

Zimbabwe sells two road fuels. The sources between them used five names for
them — Petrol, Blend Petrol, Blend Petrol E10, Diesel, Diesel 50 — and the
shelf listed five products at three identical prices. The blend ratio is a
specification of the petrol, set by statutory instrument, not a different
fuel. They now converge.

### Trends (`/trends`)

How prices have moved. One caution is built in: most of our deep history is
in ZWL from before the April 2024 currency change, and a 2021 ZWL price
carried forward tells you nothing about today. The two eras are never
silently mixed into one line.

---

## Money

### Exchange rates (`/data/currency`)

Zimbabwe has several simultaneous USD/ZiG rates that differ by roughly half,
so every rate is shown with what it is — official, business, informal, cash,
and the till rates supermarkets set themselves. The official rate comes from
the Reserve Bank.

### Official statistics (`/data`)

ZIMSTAT's inflation, provincial price indices and poverty lines. ZIMSTAT
publishes three separate inflation series — ZiG, USD and weighted — because
one number does not describe the country, and all three are shown. Official
statistics are stored apart from collected prices and never mixed with them.

---

## Places

### Cities (`/cities`) and Compare (`/compare`)

Pick your household, see the cities ranked cheapest first, with what the
figure is made of. Rent is labelled as a reference band wherever it appears.

### Rent

Shown as a range by city and density tier, with actual listings and contact
details where we have them.

**Be clear what this is:** a reference band, not observed listings. The
portals either disallow crawling residential adverts or block automated
access outright. It is labelled as an estimate everywhere it appears, and
the page invites you to say what you actually pay — which is the only way it
gets better.

---

## Government

Certificates and statutory documents, curated down to the ones people
actually need, as searchable cards. Alongside them, ZINARA's toll schedule
in both currencies, read from ZINARA rather than from an aggregator — an
aggregator refreshes some pages weekly and leaves others for two years, and
nothing on the page tells you which.

---

## Ask (`/ask`)

A chat. Ask what something costs; follow up with "what about Bulawayo?" and
it carries the thread.

**How it is kept honest.** The assistant has no knowledge of Zimbabwean
prices and is not allowed to recall, estimate or infer one. It can only call
tools — the same functions the rest of the site calls — and report what they
return. Then every number in its answer is checked against what those tools
actually produced. A figure no tool returned means the answer is rejected and
rewritten under a stricter instruction; failing that, a rules-based engine
answers instead. So the assistant and the site cannot disagree.

**It tells you what it is doing.** An answer takes anywhere from fifteen
seconds to three-quarters of a minute — it depends on how many lookups the
question needs and how quickly the model replies, and it genuinely varies
that much between two asks of the same question. So rather than a blank
bubble for the whole of it, the reply shows the work as it happens:
*Finding the suburbs*, *Looking up rent*, *Searching the web*, *Writing the
answer*. The first of those appears immediately.

The words themselves arrive only once the whole answer has passed the
check described above. Showing them as the model types would be faster to
watch and worse to trust: a figure we were about to reject would be on
your screen for a second first. What you see moving is the work, not the
sentence being written.

**How it talks.** It answers the question you asked, first. Ask whether a
family of four can live on US$1,500 and the first word is *Yes* — then the
few figures behind it, then what is missing. It used to open "Based on what
we currently hold, a **family** household comes to US$470.46 a month" and
close with a poverty-line multiple to one decimal place: every figure true,
and you still had to work out whether that was a yes.

**When it needs something we do not hold** — a kombi fare, something
announced this week — it can search the web. Anything it finds is treated as
somebody else's webpage, not our data: it is attributed to the page and the
date, and never folded into a Life in Zim total. If no search is available it
says it cannot look that up, rather than answering from memory.

**It works with no AI configured at all.** The rules-based engine covers the
core shapes — electricity, fuel, rent, the exchange rate, whether an income
covers a household — with full grounding and no external calls.

---

## Contribute (`/contribute`)

Report a price you actually paid. This exists because two things genuinely
cannot be collected: rent, and some supermarket staples. Contributed prices
are kept apart from scraped ones and never presented as official.

---

## Where the numbers come from

Collectors run on a schedule outside the website, so a slow government PDF
can never hold up a page.

| What | From | How often |
|---|---|---|
| Exchange rates, ZESA tariff | Reserve Bank, ZESA | Every 6 hours |
| Supermarket prices | TM Pick n Pay, SPAR, Greens | Daily |
| Statistics, fuel, fees, tolls, bus fares | ZIMSTAT, ZERA, ZINARA, ZimPriceCheck | Daily |

**Only this year's prices count as current.** Older readings are kept — they
are real records and they drive the trends page — but they never answer
"what does this cost today". Where a category holds nothing current, its page
says *"No current prices"* rather than quoting a five-year-old figure.

**Pooling.** Where several shops sell the same thing we take the middle of
the most recent price from each. For a general question like "what does
bread cost", we pool every loaf on the shelf and report the middle one, with
the middle half as the range. We deliberately do not quote the cheapest and
dearest packets as a range — pooling a bread roll with a party loaf would
say bread costs between 16 cents and 30 dollars, which is true and useless.

---

## What we do not hold

Worked out by checking the data, not from a list someone typed once. An
earlier hand-written version was still telling visitors we had no staple
prices while the shelf held 104 loaves of bread.

- **Rent** is a reference band, not observed listings — the portals block
  collection.
- **Kombi, taxi and inDrive fares** are set trip by trip and nobody
  publishes them. Intercity bus fares and ZUPCO's distance bands *are*
  published, and those we have.
- **Coverage skews to Harare**, so city comparison is weaker than it looks.
