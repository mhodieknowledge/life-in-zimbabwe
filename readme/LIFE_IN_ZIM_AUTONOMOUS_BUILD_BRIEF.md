# LIFE IN ZIM — AUTONOMOUS PLATFORM BUILD BRIEF

## Mission

Build **Life in Zim**, a complete Zimbabwe Cost-of-Living Intelligence Platform.

The central question is:

> **What does it actually cost to live in Zimbabwe, how affordable is that life, what drives the cost, and how is it changing?**

Life in Zim is **not another grocery price comparison website**. It must not become ZimPriceCheck or Pricelyst with a different name.

Prices are inputs. The product is the intelligence created by connecting:

**real-world prices + official statistics + household expenses + income + location + consumption + historical trends + community observations + calculations + AI**

to help people understand the financial reality of living in Zimbabwe and make better-informed everyday decisions.

---

# 1. AUTONOMOUS EXECUTION

You are responsible for the complete project lifecycle:

**Research → Product discovery → Data research → Product design → UX/UI design → Technical architecture → Planning → Implementation → Data ingestion → AI → Testing → Visual QA → Bug fixing → Refinement → Deployment**

Do not wait for user supervision between phases.

Investigate problems yourself, make reasonable decisions, test your assumptions, revise plans when research reveals better approaches, and continue until the platform is complete.

There is **no artificial MVP ceiling**. Organize implementation into phases if useful, but phases are an execution order, not a limitation on the final product.

You are allowed and expected to create comprehensive Markdown planning documents before implementation begins.

---

# 2. FIRST TASK: RESEARCH BEFORE CODING

Do not immediately start building pages.

First research:

- Zimbabwe's cost-of-living landscape
- existing Zimbabwe price and cost-of-living platforms
- international cost-of-living products
- household expenditure methodologies
- inflation and CPI methodologies
- affordability methodologies
- community-generated price systems
- data validation approaches
- geographic price differences
- historical price tracking
- income and affordability analysis
- Zimbabwean consumer needs
- modern data-intensive consumer UX
- AI systems grounded in structured data
- useful visualization patterns

Identify what existing platforms do well, what they do poorly, and what Life in Zim should do differently.

The research should directly influence the product architecture.

---

# 3. STARTING DATA SOURCES

Investigate these sources first, then discover additional sources yourself:

- https://pricelyst.com/
- https://zimpricecheck.com/
- https://tools.techzim.co.zw/fuel-prices/
- ZIMSTAT
- Reserve Bank of Zimbabwe information where relevant
- ZESA/electricity information
- Zimbabwe telecommunications and internet providers
- fuel providers
- supermarkets and retailers
- housing/rental sources
- transport sources
- education costs
- healthcare costs
- other relevant Zimbabwean public data sources

These are **starting points, not a fixed whitelist**.

Research and identify additional useful sources.

---

# 4. DATA ACQUISITION

Investigate every technically viable way of collecting the data Life in Zim needs.

Consider:

- APIs
- public datasets
- structured web data
- websites
- web scraping
- historical datasets
- government publications
- reports
- downloadable files
- retailer information
- community submissions
- manually curated reference data

Do not unnecessarily restrict the research or implementation because a source does not expose a convenient API.

If a source requires a non-obvious technical approach, investigate practical ways of obtaining reliable data.

Do not fabricate data.

When one source is unavailable, investigate alternatives rather than abandoning the underlying data requirement.

Document sources, collection methods, timestamps, provenance, freshness and confidence.

---

# 5. THE PRODUCT MUST BE LIFE-CENTRIC

The primary experience should be about **living**, not shopping.

A user should be able to explore questions such as:

- What does it cost to live alone in Bulawayo?
- What does life cost for a family?
- What does student life cost?
- Can a particular income cover a particular lifestyle?
- How much does owning a car add to monthly expenses?
- How much does electricity contribute to household costs?
- How much does internet access contribute?
- How different are living costs between Zimbabwean cities?
- How have everyday costs changed over time?
- What expenses are driving the increase?
- What happens to a household budget when one expense changes?
- What does a particular income realistically cover?

Individual prices should support these experiences.

---

# 6. CORE USER EXPERIENCE

Design a complete experience around:

## Discover

A user opens Life in Zim and immediately understands:

- what the platform does
- the current cost-of-living picture
- important changes
- where they can explore

They should be able to browse without creating an account.

## Understand

Users explore costs by:

- city
- household type
- lifestyle
- expense category
- income
- time period

## Build

Users can construct a personal cost-of-living picture using circumstances such as:

- location
- household size
- income
- housing
- food
- transport
- utilities
- communications
- education
- healthcare
- lifestyle choices
- vehicle ownership
- other relevant expenses

The result should explain where the estimated cost comes from.

## Compare

Users can compare:

- cities
- household situations
- income levels
- expenses
- scenarios
- time periods

Do not reduce comparison to simple product prices.

## Simulate

Users should be able to change assumptions and see consequences.

Examples:

- rent increases
- fuel prices change
- electricity usage changes
- household size changes
- income changes
- transport method changes
- vehicle usage changes

## Understand trends

Users should be able to see how costs change over time and understand what is driving those changes.

## Contribute

Users can submit useful real-world observations such as:

- item
- price
- quantity/unit
- retailer
- location
- date
- optional photo/receipt
- other relevant context

Design validation, freshness, duplicate detection, confidence and moderation into the system.

## Return

The platform should remain useful over time through:

- updated data
- historical comparisons
- meaningful alerts
- saved scenarios where appropriate
- changing personal circumstances

---

# 7. DATA DOMAINS

Do not restrict Life in Zim to groceries.

Investigate and design for the complete cost-of-living ecosystem, including where reliable data is available:

- food and groceries
- housing and rent
- electricity
- water
- fuel
- vehicle ownership and running costs
- public transport
- internet
- mobile communications
- education
- healthcare
- household goods
- personal care
- clothing
- childcare
- entertainment
- insurance
- financial costs where relevant
- other recurring household expenses

The platform should be extensible so additional categories can be added without redesigning the system.

---

# 8. COST-OF-LIVING INTELLIGENCE

Create meaningful models from the underlying data.

Examples:

## Household costs

Convert individual prices and assumptions into estimated household expenses.

## Vehicle costs

Allow a user to estimate fuel costs based on:

- vehicle
- fuel type
- consumption
- distance
- fuel price

Where useful, investigate broader vehicle ownership costs.

## Electricity

Allow users to estimate electricity costs based on consumption and applicable tariff information.

## Internet

Allow users to understand available packages, costs, limits and practical monthly implications.

## Housing

Where reliable information exists, model differences between locations, housing types and household circumstances.

## Affordability

Help users understand:

- income versus expenses
- essential versus discretionary costs
- remaining income
- expense pressure
- scenario changes

Calculations must be deterministic and transparent. Do not ask an LLM to invent arithmetic.

---

# 9. OFFICIAL STATISTICS AND MACROECONOMIC CONTEXT

Life in Zim should connect everyday costs with the wider economic picture.

Research and integrate relevant information such as:

- CPI
- inflation
- food inflation
- household expenditure
- income/wages where available
- exchange-rate context where relevant
- poverty and affordability indicators
- historical economic data
- geographic differences

Explain official statistics in plain language.

Clearly distinguish:

- observed platform prices
- official statistics
- estimates
- calculated values
- community observations
- analytical interpretations

Do not present estimates as official facts.

---

# 10. AI — A CORE PLATFORM COMPONENT

AI is a major part of Life in Zim.

Do not simply add a generic chatbot.

Build a **data-grounded Life in Zim AI assistant**.

Users should be able to ask questions such as:

- “How much does it cost to live alone in Bulawayo?”
- “Why has my estimated monthly cost increased?”
- “What is driving the cost of living?”
- “How does Bulawayo compare with Harare?”
- “What happens if my rent increases by $50?”
- “How much would I spend on fuel if I drive 1,000 km per month?”
- “Explain this inflation figure.”
- “How has this expense changed over the last year?”

The AI should be able to:

- retrieve relevant platform data
- use deterministic calculation tools
- explain charts and statistics
- explain assumptions
- compare scenarios
- summarize trends
- answer questions about the platform
- guide users through relevant information

The AI must be grounded in Life in Zim data.

The AI must not invent prices, calculations or statistics.

Where possible, answers should expose supporting sources/data and explain uncertainty.

Research currently practical AI models and providers, including free/low-cost options. Do not hard-code the architecture around one provider unnecessarily. Design the AI layer so models/providers can be replaced.

Plan for:

- retrieval/RAG
- structured data access
- calculation tools
- source attribution
- conversation context
- hallucination controls
- model fallback
- caching
- usage controls
- privacy
- evaluation
- AI-specific testing

---

# 11. VISUAL DESIGN IS A HARD REQUIREMENT

Do not produce a generic AI-generated website.

Avoid:

- generic SaaS templates
- default dashboards
- excessive cards
- repetitive rounded rectangles
- unnecessary gradients
- random decorative blobs
- weak typography
- excessive whitespace with no purpose
- cluttered interfaces
- default component-library appearances
- meaningless animations
- stock imagery used only to fill space

Life in Zim should feel like a **deliberately designed, credible, modern, data-rich Zimbabwean product**.

Before coding the UI, establish a complete visual design direction.

Research strong contemporary products in:

- data visualization
- finance
- economics
- public data
- maps
- consumer intelligence
- modern editorial interfaces
- AI products

Use research as inspiration, not as something to copy.

Create a distinct Life in Zim design language.

---

# 12. HEROES, IMAGERY AND VISUAL STORYTELLING

The platform must use visual storytelling where appropriate.

Design meaningful hero sections for major pages.

The homepage should immediately communicate:

- what Life in Zim is
- why it matters
- what users can do
- the current state of living costs

Use high-quality, relevant imagery when it genuinely strengthens the experience.

Prioritize authentic Zimbabwean context:

- people
- cities
- households
- transport
- markets
- everyday life
- infrastructure
- local environments

Do not use random stock photography simply because an empty hero needs an image.

Images, charts, maps and typography should work together as part of the product identity.

---

# 13. DATA VISUALIZATION

Data visualization is a major part of the experience.

Use appropriate visualizations for:

- price trends
- inflation
- household spending
- city comparisons
- affordability
- income versus expenses
- geographic differences
- historical changes
- category contributions
- distributions
- timelines

Do not turn every metric into a card.

Choose the right visual representation for the information.

Charts must be:

- understandable
- responsive
- accessible
- visually polished
- mobile-friendly
- interactive where useful
- honest about uncertainty and data coverage

---

# 14. MOTION AND MICRO-INTERACTIONS

Use animation intentionally.

Consider:

- page transitions
- scroll reveals
- chart transitions
- number transitions
- filters
- scenario changes
- hover states
- map interactions
- AI response states
- contribution confirmation
- loading states

Motion should communicate state and improve comprehension.

Do not animate everything.

---

# 15. MOBILE FIRST

Design the mobile experience intentionally.

Do not simply shrink desktop layouts.

Pay particular attention to:

- navigation
- charts
- tables
- filters
- forms
- AI interaction
- maps
- data density
- touch targets
- loading
- low-bandwidth conditions

The platform should work exceptionally well on phones.

Also consider:

- slow networks
- limited data
- lower-end devices
- intermittent connectivity

where technically practical.

---

# 16. COMPLETE INFORMATION ARCHITECTURE

Determine the appropriate pages and navigation based on your research.

Likely areas may include:

- Home
- Cost of Living
- Living Scenarios
- Cities
- Expenses
- Affordability
- Trends
- Data/Statistics
- Calculators
- AI
- Community
- About/Methodology

These are not fixed requirements. Research and determine the best information architecture.

Every page must have a clear purpose.

---

# 17. COMMUNITY INTELLIGENCE

Design a proper contribution system.

Users should be able to contribute useful local information without unnecessary friction.

Design for:

- submissions
- evidence
- timestamps
- location
- duplicate detection
- validation
- confidence
- freshness
- moderation
- corrections
- suspicious submissions
- contribution history
- aggregation

Community data should become a meaningful evidence layer, not an unmoderated collection of numbers.

---

# 18. DATA QUALITY AND METHODOLOGY

Create a clear methodology.

The system should understand:

- source provenance
- timestamps
- geographic coverage
- data freshness
- units
- quantities
- currencies
- outliers
- missing data
- conflicting observations
- confidence
- historical versions

Do not hide uncertainty.

Users should be able to understand why an estimate exists and what it is based on.

---

# 19. TECHNICAL ARCHITECTURE

Research and choose the appropriate technology stack.

Do not choose technologies simply because they are familiar.

Consider:

- frontend
- backend
- database
- search
- data pipelines
- scraping/collection infrastructure
- background jobs
- AI integration
- storage
- caching
- authentication
- analytics
- maps
- charting
- monitoring
- deployment

Prefer practical, maintainable and cost-conscious technologies.

Free/low-cost infrastructure is desirable, but **do not artificially cripple the product architecture just to fit an arbitrary free-tier constraint**.

Design the system so components can scale or be replaced later.

---

# 20. AUTHENTICATION

Browsing core information should not require an account.

Accounts should exist only where they provide real value, such as:

- saved scenarios
- personal cost-of-living profiles
- contribution history
- alerts
- personalization
- other justified features

Do not force registration simply to browse the platform.

---

# 21. ADMINISTRATION

Build the necessary administration system.

Administrators should be able to manage:

- data sources
- ingestion jobs
- data quality
- community submissions
- moderation
- categories
- locations
- methodology
- AI configuration
- content
- users where necessary
- system health
- analytics
- errors

The admin system should make the platform maintainable after launch.

---

# 22. SECURITY, PRIVACY AND RELIABILITY

Design appropriate:

- authentication security
- authorization
- input validation
- API security
- rate limiting
- secrets management
- privacy
- abuse prevention
- data protection
- logging
- monitoring
- backups
- error handling
- recovery

Do not collect personal information that the product does not actually need.

---

# 23. SEO AND DISCOVERABILITY

Life in Zim should be discoverable through search engines.

Plan:

- semantic pages
- metadata
- structured data where useful
- crawlable content
- meaningful URLs
- sitemap
- canonical URLs
- social sharing
- performance
- indexable statistical and city content

---

# 24. ACCESSIBILITY

Build accessibility into the product.

Consider:

- semantic HTML
- keyboard navigation
- contrast
- readable typography
- screen readers
- focus states
- reduced motion
- touch targets
- accessible charts
- accessible forms

---

# 25. PLANNING DOCUMENTS

Before major implementation, create a comprehensive `/docs/planning/` directory.

At minimum, create appropriate documents covering:

- product vision
- product requirements
- research findings
- competitive analysis
- user personas/use cases
- user journeys
- information architecture
- UX specification
- visual design system
- page specifications
- component architecture
- data source catalogue
- data acquisition strategy
- scraping/collection strategy
- data model/database
- data quality methodology
- cost-of-living methodology
- affordability methodology
- calculation specifications
- AI architecture
- AI evaluation strategy
- API architecture
- technical architecture
- security/privacy
- admin system
- analytics
- SEO
- accessibility
- testing strategy
- deployment architecture
- implementation plan

The exact document structure is yours to determine.

Do not create documents merely for the sake of having many files. Each document should contain useful implementation-level detail.

---

# 26. IMPLEMENTATION

After planning is complete, begin implementation.

Build the complete platform.

Do not stop after a homepage or prototype.

Implement the complete user experience, backend, database, data systems, AI, administration, calculations, visualizations, contribution systems and supporting infrastructure required by the final plan.

---

# 27. AUTONOMOUS PROBLEM SOLVING

When something fails:

1. Investigate the root cause.
2. Determine the best solution.
3. Implement it.
4. Test it.
5. Check for regressions.
6. Continue.

Do not stop because an expected API, package, data source or service behaves differently than expected.

Find alternatives.

Do not fabricate successful results when something cannot be verified.

---

# 28. TESTING

Test the entire product, including:

- unit tests
- integration tests
- API tests
- database behavior
- calculations
- data ingestion
- scraping/collection
- AI grounding
- AI responses
- authentication
- permissions
- community submissions
- moderation
- responsive layouts
- accessibility
- performance
- error states
- loading states
- empty states
- security
- deployment

Test realistic user journeys end-to-end.

---

# 29. VISUAL QUALITY ASSURANCE

This is mandatory.

Do not consider the UI finished merely because it compiles.

For every major page:

1. Render it.
2. Inspect desktop.
3. Inspect mobile.
4. Inspect typography.
5. Inspect spacing.
6. Inspect hierarchy.
7. Inspect imagery.
8. Inspect charts.
9. Inspect animation.
10. Inspect interaction states.
11. Check whether the page looks generic or AI-generated.
12. Redesign weak sections.
13. Repeat.

If a page looks like a generic template, **redesign it**.

If the first implementation is visually weak, do not rationalize it as “good enough.”

---

# 30. FINAL PRODUCT AUDIT

Before declaring the project complete, independently audit it.

### Product

- Does this genuinely answer what life costs in Zimbabwe?
- Is it clearly different from a price-checking website?
- Does it help with real-life decisions?
- Does it work for multiple types of users?

### Data

- Are important data sources represented?
- Are sources documented?
- Are timestamps and provenance handled?
- Are estimates distinguished from official statistics?
- Is data freshness visible where relevant?

### Intelligence

- Are calculations reliable?
- Are affordability models understandable?
- Are trends meaningful?
- Does the platform turn raw data into useful insight?

### AI

- Is the AI grounded?
- Can it access relevant platform data?
- Does it use calculation tools?
- Does it explain assumptions?
- Does it avoid inventing facts?
- Is the AI genuinely useful rather than decorative?

### UX

- Can a new user understand the platform immediately?
- Is browsing possible without an account?
- Are major journeys intuitive?
- Is mobile excellent?

### Visual quality

- Does it look deliberately designed?
- Does it avoid generic AI aesthetics?
- Are hero sections strong?
- Are imagery and visual storytelling purposeful?
- Are charts beautiful and understandable?
- Are animations subtle and meaningful?
- Does the visual identity feel coherent?

### Engineering

- Is the application reliable?
- Is the architecture maintainable?
- Are errors handled?
- Is security appropriate?
- Is deployment reproducible?
- Is the admin system usable?

Fix everything you can before completion.

---

# 31. IMPORTANT PRINCIPLES

Keep these principles throughout the entire project:

1. **Life in Zim is about the cost of living, not merely prices.**
2. **Data is the foundation; intelligence is the product.**
3. **AI is a core interface to the intelligence, not a decorative chatbot.**
4. **Calculations must be deterministic and transparent.**
5. **Community data is valuable but must be validated.**
6. **Official statistics and observed platform data must remain distinguishable.**
7. **Do not fabricate missing information.**
8. **Do not unnecessarily restrict the product because an obvious implementation path is difficult. Investigate alternatives.**
9. **Do not create an artificial MVP ceiling.**
10. **Mobile is a first-class experience.**
11. **Visual quality is a hard requirement.**
12. **Do not accept generic AI-generated UI.**
13. **Every page must have a clear purpose.**
14. **Every major feature must solve a real user problem.**
15. **The final platform should feel like a serious, modern, credible Zimbabwean product.**

---

# FINAL INSTRUCTION

Take ownership of the project.

Research deeply before making major architectural decisions.

Create the planning documents.

Review your own plan for contradictions and missing capabilities.

Then build the complete Life in Zim platform.

When implementation encounters problems, investigate and resolve them autonomously.

Continuously test both **functionality and visual quality**.

Do not stop at a prototype.

Do not turn Life in Zim into a price comparison website.

Build the complete **Zimbabwe Cost-of-Living Intelligence Platform** described by this mission.
