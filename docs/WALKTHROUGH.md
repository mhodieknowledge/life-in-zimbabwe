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

It reads as a sequence rather than a menu, and the sequence is an argument:
this is Zimbabwe → which question did you arrive with → here is a month,
worked out → here are lives like yours → here is what a month is made of →
here is what has moved and whether it touches you → here is where you might
live → ask us anything → here is where the numbers come from → help keep
them true.

**1. This is Zimbabwe.** Three photographs of ordinary places — the centre
of Harare, a Bulawayo street, a Harare market — cross-fading slowly, and a
single promise: know what life here will really cost. The button says *Tell
us about your life*. Under it, quieter, a box to ask a question in your own
words.

> **Why the button no longer says "Open the Simulator".** Because that is an
> instruction to go and operate machinery. The engine is what makes the
> answer trustworthy; it is not what anyone came for. It is still there, at
> `/plan`, reached by saying what your life looks like.

**2. What are you trying to figure out?** Four questions people actually
arrive with — moving here, planning a household budget, choosing between
cities, or just wanting to know what things cost. Each lands somewhere that
can already answer it. None is a heading over a dead end.

**3. Your life. Your numbers.** The section the rest of the page exists to
reach. A household, a city, and what that costs: housing, food, transport,
electricity, mobile and the everyday rest, each with a line saying what it
rests on, then the total as a band with the grade it earned.

It runs the same engine the Simulator runs, so the front page and a plan can
never disagree. Two chips let you change the city or the household and watch
the month change — that is the whole demonstration, and it is deliberately
two questions and not twenty.

Three things it will not do. It will not call a demonstration *your* month:
until you have told the Simulator about yourself it is headed **An
example**, and tapping a chip does not change that, because tapping a chip
tells us nothing about you. Once you have, it opens on your household — and
if you then switch the city it becomes **A what-if**, with the rent and
suburb you gave for somewhere else dropped rather than quietly carried
across. And it never shows a total without printing what the total leaves
out: water and home internet are not collected, and it says so under the
figure.

**4. Start with a life like yours.** Six cards you can swipe — young
professional, family with children, moving back, student, retiring, Harare
or Bulawayo. Each opens the Simulator with that household already answered,
so nobody starts from a blank form.

The photographs are of *places*, not of people standing in for a stranger's
family. An earlier attempt reached for a photograph of the person and got a
geology field trip under "Student" and somebody's rural homestead under
"Family with children" — both real Zimbabwe, neither the life the card is
about. A school under "Family with children" claims only that school is part
of what a family pays for, which is true.

**5. What does a month in Zimbabwe look like?** The four things that move a
household total more than everything else put together, in human terms —
"what you will need for the place you call home", not "housing (COICOP 04)".
Electricity is folded in here as a sentence about keeping a home running,
with the appliance calculator a tap away; wattage stays in the calculator,
where someone has gone looking for it.

**6. The month's shopping.** One real figure: what two adults and two
children eat and wash with, priced from this week's shelves. It names how
many basket items were actually priced, when the most recent price was seen
and who collected it, because a total built from half a basket is not the
same fact.

**7. What's changing.** Recent price moves, filtered to things a household
budgets around — a novelty mug going up 40% is not news, and neither filter
alone was enough: the old one dropped diesel and petrol, which are not
groceries by any test and are very much a household cost.

Every card carries what the thing costs now, what it cost before and when,
which shop, which town and which source. Where the item is a basket staple
the card also does the arithmetic: how much of it your household gets
through in a month, and what the move does to that month in dollars. Where
it cannot work that out, it says nothing rather than something. And the
section says in as many words that single products moving is not inflation.

**8. Thinking about where to live?** Every major city we hold a photograph
for, ordered by size and never by price, your own city first.

> **Why there is still no "cost of living by city" total here.** There was,
> twice — first as photographs of each town, then as a bar chart. Both came
> down, and the reason has not changed: the figure was two-thirds rent, and
> every rent figure on this platform is a compiled band rather than an
> observed listing, because property portals block collection. So the cards
> carry the rent band and label it as compiled, plus how many prices we hold
> tied to that place, and no monthly total. Food, fares and the tariff are
> national figures — they would read the same under all ten photographs, and
> printing them ten times would claim a comparison nobody measured. The
> total lives on `/compare`, which has room to say what it is made of.

**9. Ask.** Example questions, straight into the chat.

**10. Real Zimbabwe data, turned into something you can use.** ZIMSTAT and
the community, named, with how much is held and when it was last collected.
Quiet, and near the bottom, because it is the foundation rather than the
product.

**11. Help keep it true.** Contribute a price. No account. Every submission
is checked before it changes a figure, and stays labelled a community price
afterwards.

---

### Being remembered

Tell the Simulator about your household once and the front page opens on it
next time — your city, your household, and the rent you said you pay.

That is one cookie and nothing else: no account, no profile, no tracking.
The planner already keeps a whole plan in its URL, which is why a plan can
be shared and bookmarked; this only lets the front page recall where the
last visit got to. If the cookie is missing or malformed, the page shows the
example instead of breaking. There is a *Not you?* link next to your
household that clears it.

---

## Getting around

**The menu** is a floating card, not a side panel — twelve destinations as
a grid you read at a glance, in two groups: *Work it out* and *Prices and
data*. The names are jobs rather than machinery — *My costs*, *Compare
cities*, *What's changing* — over the same routes as before, so every
existing link and shared plan still resolves. It fits on a phone screen without scrolling, and it closes when you
tap something. (It used to stay open over the page it had just been asked
to show.)

**When a page is loading**, a small spinner appears at the top saying
"Loading". Several pages are worked out from the database on every request,
so a tap can sit for a second with nothing changing — long enough to think
the link is broken and tap again. The spinner waits a moment before
appearing, so a page that arrives instantly does not flash one.

---

## Working out your own month

### My costs (`/plan`)

One question per screen: where you live, who is with you, how you shop,
what you run, how you get around, which bundle you buy. Each is asked
separately and answered before the next appears.

What it deliberately does *not* do: an earlier version asked where and who,
then computed an entire life from those two answers — appliances, fares,
bundles and shopping all decided by a preset nobody saw. It produced a
confident number about somebody else. Now nothing is assumed on your behalf
without you passing through the screen that decides it.

Questions you have no use for are not asked. Say you walk everywhere and
you are never asked what you drive or what a kombi costs. Say you drive and
you are asked what you drive, because a Vitz and a Hilux are not the same
fuel bill. Say you take kombis and you are asked the fare — nobody
publishes Zimbabwean fares, so you are the only source there is.

The shopping question shows the aisles with the three hundred things most
households buy, and a search box for everything else. If we hold no price
for what you find, it says so and still lets you put it in the list; the
total then names what it could not price rather than quietly leaving it
out.

> **There used to be two of these.** `/build` asked overlapping questions
> and ran a different engine, which meant two calculators could disagree
> about the same household — on a platform whose whole claim is that its
> numbers are traceable, that is worse than a duplicate page. It now
> redirects here, carrying its answers across, and the few things it could
> do that this could not were built in first. `/simulate` went the same
> way; the question it answered is answered by the levers on your result,
> and by asking Life in Zim.

### Change one thing

On your result, under **Want to bring this down?**, each lever is a real
alternative with the month it would produce: a different suburb, a smaller
car, a cheaper bundle. Not advice — arithmetic, on the same prices as the
figure above it.

For anything a lever does not cover — "what if fuel goes up twenty per
cent", "what if I lose ten per cent of my income" — ask Life in Zim. The
same scenario engine answers it there, in the words you would use.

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
