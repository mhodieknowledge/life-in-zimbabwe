::: {custom-style="Title"}
Beyond Inflation: Measuring the Real Cost of Living in Zimbabwe's Multi-Currency Economy, 2019–2026
:::

{{ title_page() }}

# Abstract

Since 2019 Zimbabwean households have priced their lives in the Zimbabwe dollar (ZWL), the US dollar and, from April 2024, the Zimbabwe Gold (ZiG). This paper asks whether the official consumer price indices, exchange rate and poverty lines describe the prices households actually pay. It audits {{ n0(R["audit.obs_total_clean"]) }} dated price observations ({{ R["audit.first_date"][:4] }}–{{ R["audit.last_date"][:4] }}) alongside ZIMSTAT releases and Reserve Bank of Zimbabwe (RBZ) rate sheets. In the ZWL period a chained Jevons index of supermarket food prices rose {{ num(R["zwl.multiple"], 1) }}-fold between {{ month(R["zwl.first_month"]) }} and {{ month(R["zwl.last_month"]) }}, against a {{ num(R["zwl.rbz_multiple"], 1) }}-fold depreciation of the official rate; the implied US-dollar change ({{ pc(R["zwl.usd_equivalent_change_pct"]) }}) is not statistically distinguishable from zero. Dual-priced lists show a produce market converting at {{ pp(R["zwlfx.2020-04-29"]["premium_pct"], 0) }}–{{ pp(R["zwlfx.2020-06-03"]["premium_pct"], 0) }} above the fixed official rate in April–June 2020, and at the official rate once the currency auction began. Under US-dollar pricing, {{ R["usd.items_matched"] }} matched essentials changed by {{ pc(R["usd.jevons_pct"]) }} (95% CI {{ ci(R["usd.jevons_ci"]) }}%) between January 2025 and September 2026, while the USD CPI rose {{ pp(R["cpi.usd.jan25_to_aug26_pct"]) }}. On the one day transaction rates could be observed, supermarket till rates stood {{ pp(R["fx.retailer.picknpay.premium_median_pct"], 0) }}–{{ pp(R["fx.retailer.ok.premium_median_pct"], 0) }} and the cash rate {{ pp(R["fx.cash.premium_median_pct"], 0) }} above the official rate. At the food mix of four of five transparent household baskets, 2,100 kcal a day cost {{ pp((R["basket.medium-family.ratio_to_fpl_official"] - 1) * 100, 0) }}–{{ pp((R["basket.premium.ratio_to_fpl_official"] - 1) * 100, 0) }} more than the Food Poverty Line converted at the official rate, and the gap widens at transaction rates. Unit prices fall by about {{ pp(-R["pack.tenfold_pct"], 0) }} for a tenfold larger pack. The official measures are internally coherent; the gaps lie in the currency, conversion rate and pack size through which households meet them.

**Keywords:** cost of living; consumer price index; poverty lines; parallel exchange rates; currency substitution; quantity discounts; price measurement; Zimbabwe

**JEL classification:** E31, F31, I32, O55

# 1. Introduction

A consumer price index answers a narrow question well: by how much has the cost of a fixed basket, bought at the outlets and in the currency the statistical office samples, changed since a base period? The question households ask is broader. It is what it costs this month to feed a family and keep the lights on, in the money they hold, at the shops they can reach and in the pack sizes they can afford. The two questions usually have close answers, and the literature on price-index bias treats their difference as a matter of a percentage point or so a year (Boskin et al., 1998; Diewert, 1998). In an economy where prices are posted in two currencies, converted at several rates and paid for in cash, by card or by mobile money, the gap between them is less obviously small and considerably harder to measure.

Zimbabwe between 2019 and 2026 is such an economy. In seven years its households moved from a multi-currency system dominated by the US dollar to a domestic RTGS dollar, later the Zimbabwe dollar (ZWL), which was briefly the sole legal tender, back to legal use of foreign currency alongside it, and in April 2024 to a new currency, the Zimbabwe Gold (ZiG, code ZWG). The national statistics office, ZIMSTAT, responded by publishing three consumer price indices at once: one in ZWG, one in US dollars and a weighted combination. Its poverty datum lines are published in ZWG. Most supermarket shelf prices are posted in US dollars, and retailers convert them to ZWG at their own till rates. An observer who converts an official ZWG threshold into dollars at the official rate, or deflates a dollar price by a ZWG index, is combining quantities measured in different units that the market does not exchange at one rate.

This paper uses a new, audited price dataset to ask how far these official measures represent the costs households actually face. The contribution is empirical and methodological rather than theoretical. First, it constructs, from dated archival price lists, a chained index of supermarket food prices in ZWL for 2019–2021 and relates it to the official exchange rate recorded on the RBZ's own daily rate sheets. Second, it uses lists that priced the same items in both currencies to measure the conversion rates sellers actually applied. Third, it compares matched US-dollar shelf prices of essentials in January 2025 and September 2026 with ZIMSTAT's USD CPI over the same window. Fourth, it documents the spread between the official ZiG rate and the till, informal and cash rates on the one day for which all were observed. Fifth, it builds five transparent household baskets from observed prices, with stated quantities, substitution rules and conversion rules, measures their energy content from a food-composition database, and compares their cost with ZIMSTAT's Food Poverty Line (FPL) and Total Consumption Poverty Line (TCPL). Sixth, it estimates the quantity discount on the current supermarket shelf, a margin that fixed-quality price indices hold constant by design and that bears most heavily on households buying small packs (Mendoza, 2011; Orhun & Palazzolo, 2019).

The findings are mixed, and the paper reports them as they are. Several hypotheses a critic of the official statistics might expect to confirm are not supported: ZWL-era supermarket food prices tracked the official depreciation closely, and US-dollar shelf prices of matched essentials did not rise faster than the USD CPI. The differences that do appear are not errors in ZIMSTAT's arithmetic. They arise where official measures meet household transactions: the exchange rate at which a ZWG amount is turned into the dollars most shelves demand, the energy content and food mix a poverty line implies, and the pack size a household can afford. The paper therefore does not argue that the official figures are wrong. It argues that, in a multi-currency economy, they need an explicit statement of currency, conversion rate and basket before they can be read as the cost of living.

The data were assembled with ZiMINDEX, a price-collection platform built by the author. It is treated here as research infrastructure: the paper reports its coverage limits and the corrections its data needed, and it does not claim that the data are nationally representative. The rest of the paper is organised as follows. Section 2 sets out the monetary background and the official statistics. Section 3 reviews related literature. Section 4 states the research questions and hypotheses. Sections 5 and 6 describe the data, the audit and the methods. Section 7 presents results, Section 8 robustness and sensitivity, and Sections 9 to 12 discuss the findings, their limitations and implications, and conclude.

# 2. Background: Zimbabwe's monetary regimes and official price statistics

## 2.1 From dollarisation to the Zimbabwe dollar, 2009–2019

After the hyperinflation of 2007–2008, when official price statistics effectively stopped (Hanke & Kwok, 2009), Zimbabwe abandoned its own currency in 2009 and allowed transactions in the US dollar, the South African rand and other currencies (Kramarenko et al., 2010; Noko, 2011). The US dollar became the dominant unit of account. Shortages of physical dollars later led to bond notes and to electronic balances nominally worth one US dollar each. On 20 February 2019 the RBZ's Monetary Policy Statement ended that one-to-one fiction: it denominated electronic balances, bond notes and coins as RTGS dollars and opened an interbank foreign-exchange market (Reserve Bank of Zimbabwe, 2019). Statutory Instrument 142 of 2019 then made the Zimbabwe dollar the sole legal tender for domestic transactions from 24 June 2019 (Government of Zimbabwe, 2019).

## 2.2 The ZWL period, 2019–2024

The ZWL depreciated quickly. On the RBZ's daily rate sheets the official mid rate was ZWL {{ num(R["zwl.rbz_first"], 4) }} per US dollar on {{ day(R["zwl.rbz_first_date"]) }} and {{ rbz("2020-03-05") }} on 5 March 2020 (Reserve Bank of Zimbabwe, 2019–2021; Appendix Table C2). By late April 2020 the sheets show a fixed rate: every sheet examined between 29 April and 23 June 2020 gives exactly {{ rbz("2020-04-29") }}. In March 2020, Statutory Instrument 85 of 2020 again allowed foreign currency ("free funds") to be used for domestic purchases (Government of Zimbabwe, 2020). On 23 June 2020 the RBZ held its first foreign-exchange auction, which cleared at a weighted average of ZWL {{ rbz("2020-06-24") }} per dollar; the rate sheets carry that figure from 24 June. By 1 November 2021 the official mid rate was ZWL {{ num(R["zwlfx.2021-11-01"]["rbz_mid"], 2) }}. Annual consumer price inflation, as compiled by the World Bank from official sources, was {{ num(R["wdi.inflation.2019"], 1) }}% in 2019, {{ num(R["wdi.inflation.2020"], 1) }}% in 2020 and {{ num(R["wdi.inflation.2021"], 1) }}% in 2021 (World Bank, 2026).

## 2.3 The ZiG, 2024–2026

On 5 April 2024 the RBZ replaced the ZWL with the ZiG, a currency it described as backed by gold and foreign-exchange reserves (Reserve Bank of Zimbabwe, 2024). It was devalued on 27 September 2024; the US International Trade Administration (2026) describes a 43 per cent devaluation within five months of its launch. This paper uses the date only as a marker in the figures. In {{ R["fx.official.first_date"][:4] }} the official ZiG rate was comparatively stable: between {{ day(R["fx.official.first_date"]) }} and {{ day(R["fx.official.last_date"]) }} the RBZ mid rate ranged from {{ num(R["fx.official.min"], 2) }} to {{ num(R["fx.official.max"], 2) }} and ended at {{ num(R["fx.official.last"], 4) }}.

## 2.4 Official price statistics in a multi-currency economy

ZIMSTAT publishes three monthly consumer price indices. The USD CPI has June 2022 as its base (ZIMSTAT, 2024, 2025b). The ZWG CPI has April 2024 as its base (ZIMSTAT, 2025a). A weighted CPI combines the two. Each release states a price-collection window of about a week in the middle of the month; for January 2025, for example, it was 13–17 January (ZIMSTAT, 2025b). ZIMSTAT also publishes monthly poverty datum lines per person in ZWG. The Food Poverty Line is "the amount of money that an individual requires to afford daily minimum energy intake of 2,100 calories". The Total Consumption Poverty Line adds the non-food spending of individuals whose total spending equals the FPL (the lower-bound method, used since November 2020). The quantities in the minimum-needs basket are fixed at their base-year levels from the 2017 Poverty, Income, Consumption and Expenditure Survey, so month-to-month changes in the lines reflect prices only. ZIMSTAT states explicitly that its lines "are not comparable to cost of living indicators produced by other players in the market" (ZIMSTAT, 2026a). That caution frames this paper: the comparisons below are not claims that the lines are miscalculated. They show what the lines imply once they are confronted with observed prices, currencies and exchange rates.

# 3. Related literature

**Price indices and the cost of living.** A CPI approximates a cost-of-living index only under conditions that seldom hold exactly: substitution between goods and outlets, new goods, quality change and the choice of elementary index formula all separate the two (Boskin et al., 1998; Diewert, 1998). The international CPI manual sets out how elementary aggregates are formed, and it recommends the Jevons (geometric mean) formula where no weights are available (IMF et al., 2020). A parallel literature shows that inflation differs across households. Kaplan and Schulhofer-Wohl (2017) find that household-level inflation rates in US scanner data are widely dispersed, and that most of the dispersion comes from differences in the prices paid for identical goods rather than from different consumption bundles. Jaravel (2021) reviews evidence that inflation varies systematically across the income distribution. These studies motivate the attention paid here to where, in which pack and in which currency a good is bought.

**Online and scraped prices.** Cavallo (2013) showed that prices collected from supermarket websites can reproduce official inflation where statistics are reliable and depart from it where they are not, notably in Argentina, where online inflation ran at roughly two to three times the official rate between 2007 and 2011. Cavallo and Rigobon (2016) set out the strengths of such data (daily frequency, exact product identity, transparency) and their limits (online coverage, no quantities sold). The supermarket catalogues used here share both.

**Poverty lines and prices.** Cost-of-basic-needs poverty lines value a food basket that meets an energy norm, then add an allowance for non-food needs (Ravallion, 1998). When prices move, or when the poor face different prices from those in the index, the real value of a fixed line changes (Deaton & Dupriez, 2011). ZIMSTAT's lines follow the cost-of-basic-needs approach with a lower-bound non-food allowance (Section 2.4).

**Parallel exchange rates and currency substitution.** Parallel foreign-exchange markets arise where official rates are rationed or fixed, and the parallel premium then carries information about scarcity and expected depreciation (Agénor, 1992; Kiguel & O'Connell, 1995). Currency substitution, the use of a foreign currency as a medium of exchange and unit of account, is persistent once established (Calvo & Végh, 1992; Reinhart et al., 2003). Both are central to Zimbabwe's experience after 2009 (Noko, 2011; Kramarenko et al., 2010).

**The poverty penalty and quantity discounts.** Mendoza (2011) reviews the evidence that the poor pay more for comparable goods in developing-country markets. One channel is pack size. Larger packs are usually cheaper per unit, and liquidity-constrained households cannot use them as fully as others (Orhun & Palazzolo, 2019). Griffith et al. (2009) document the savings from bulk purchase in UK scanner data. Beatty (2010) confirms that quantity discounts are large for many foods, but finds that poor UK households paid less on average, because they concentrated spending on discounted goods. The direction of the effect is therefore an empirical question.

**Inflation and price dispersion.** High inflation is associated with greater dispersion of prices across sellers of the same good (Lach & Tsiddon, 1992) and with greater relative-price variability across cities (Debelle & Lamont, 1997). If so, the ZWL period should show more dispersion across supermarkets than the US-dollar period.

**Zimbabwe.** Much of the Zimbabwean literature concerns monetary regime choice and the hyperinflation (Hanke & Kwok, 2009; Kramarenko et al., 2010; Noko, 2011). The author is not aware of a study that assembles dated retail prices across the ZWL and ZiG periods, relates them to the RBZ's own rate sheets and ZIMSTAT's three CPIs, and builds transparent poverty-line comparisons from them. This paper attempts that, within the limits of the data described in Section 5.

# 4. Research questions and hypotheses

The analysis addresses four questions.

- **RQ1.** How did essential retail prices evolve across the ZWL and ZiG periods, and how do they compare with official inflation and the official exchange rate in the same currency?
- **RQ2.** How far do the exchange rates at which households transact depart from the official rate, and what does the gap imply for converting ZWG-denominated official thresholds into the US-dollar prices on most shelves?
- **RQ3.** How does the cost of transparent, observed-price household baskets compare with ZIMSTAT's poverty lines, and how sensitive is the comparison to prices, household size and the conversion rate?
- **RQ4.** Does pack size create a systematic unit-price penalty that fixed-quality price indices do not register?

Six hypotheses make these questions testable. They were stated before the estimates were computed, and each is reported whether or not the data support it.

- **H1.** In the ZWL period, supermarket food prices rose faster than the official exchange rate depreciated, so their US-dollar equivalent rose.
- **H2.** Between January 2025 and September 2026, US-dollar shelf prices of matched essentials rose faster than the USD CPI.
- **H3.** Transaction exchange rates (till, informal and cash) exceed the official rate, so ZWG amounts converted at the official rate overstate their US-dollar purchasing power.
- **H4.** Meeting 2,100 kcal a day with the food mix of observed household baskets costs more than the FPL converted at the official rate.
- **H5.** Within the same product, smaller packs carry higher unit prices.
- **H6.** Price dispersion across supermarkets was higher in the ZWL period than under US-dollar pricing.

# 5. Data and sources

## 5.1 The research database

All price data were collected by the software of ZiMINDEX, a price-information platform built by the author. It runs scheduled collectors that read public price sources, parse them into a common schema (item, pack, unit price, currency, retailer, date and source), validate them and store every observation with its provenance. For this study the collectors were run on {{ day(R["as_of"]) }} into a fresh database, and the analysis extracts were exported from that database with a script that reuses the platform's own product-classification and basket-pricing functions. The database is research infrastructure here, not a subject: its contents are described, audited and corrected below. None of the data are claimed to be nationally representative.

Table 1 lists the price data. After cleaning, the dataset holds {{ n0(R["audit.obs_total_clean"]) }} observations of {{ n0(R["audit.n_items"]) }} distinct items, dated from {{ day(R["audit.first_date"]) }} to {{ day(R["audit.last_date"]) }}.

{{ tab_sources() }}

Table: Table 1. Price observations by source and currency, after cleaning.

*Note:* Supermarket chains are not named. The price-monitoring website republishes dated price lists: supermarket shelf prices by chain and tuckshop, a fresh-produce market, internet-service tariffs, and the energy regulator's (ZERA) fuel-price schedules. "Collection dates" counts distinct observation dates. Source: author's database extract, {{ day(R["as_of"]) }}.

## 5.2 Price data

**ZWL-period price lists (2019–2022).** The price-monitoring website archived dated tables of supermarket prices in ZWL, with one column per chain (five chains appear), together with fresh-produce market lists, ZERA fuel price build-ups and service tariffs. The platform's archive collector read {{ n0(R["audit.n.ZWL era.ZWL"]) }} ZWL observations from these tables. They support a monthly supermarket panel from {{ month(R["zwl.first_month"]) }} to {{ month(R["zwl.last_month"]) }} (Section 6.1).

**The January 2025 US-dollar list.** One grocery list on the same website gives {{ R["usd.jan_list_items"] }} generic items in named packs, each priced at up to three supermarket chains in US dollars, one chain in ZiG and "Tuckshops (USD)", the informal neighbourhood shops. The page prints the viewing date in its heading, so its date is taken from the page's last-modified timestamp, {{ day(R["usd.jan_list_date"]) }}. That falls within ZIMSTAT's January 2025 collection week. The list may have been compiled a few days before that edit.

**The September 2026 shelf.** Three supermarket chains publish online catalogues. Chain A's catalogue is read a part at a time on every collection run; the database holds {{ inv("tm-picknpay", "observations") }} of its prices, for {{ inv("tm-picknpay", "items") }} items, over {{ inv("tm-picknpay", "distinct_dates") }} collection dates since {{ inv_first("tm-picknpay") }}. Chains B and C were read on {{ day(R["as_of"]) }} ({{ inv("greens", "observations") }} and {{ inv("spar", "observations") }} priced products). The platform's "pooled shelf" takes each source's most recent price for each product in each pack, keeps readings within 30 days of that source's newest reading of the product, and reports the median across sources. It holds {{ n0(R["shelf.products"]) }} product-packs, all dated between {{ day(R["shelf.first_date"]) }} and {{ day(R["shelf.last_date"]) }}, with {{ share(R["shelf.share_sep2026"]) }} dated September 2026. Only {{ share(R["shelf.share_multi_source"]) }} of product-packs are priced by more than one source, and {{ share(R["shelf.share_chain_a_only"]) }} come from chain A alone. The current shelf is therefore essentially one large formal chain's online prices, supplemented by two smaller catalogues.

**Fuel, tolls and tariffs.** Monthly ZERA maximum pump prices in US dollars from January 2024 to March 2026 come from a technology news site's fuel-price series. Prices from July 2026 come from the price-monitoring website's record of ZERA ceiling changes; no fuel prices were observed from April to June 2026. The ZETDC domestic tariff in force on {{ day(R["elec.valid_from"]) }} ({{ R["audit.tariff_bands"] }} bands plus a {{ num(R["elec.levy_pct"], 0) }}% rural electrification levy) was read from the price-monitoring website's copy of the ZERA-approved schedule.

## 5.3 Official statistics

ZIMSTAT's monthly releases from May 2023 to August 2026 were parsed from ZIMSTAT's own PDF files ({{ n0(R["audit.stats_rows"]) }} figures in all, Appendix Table C1). They provide index levels and monthly and annual rates for the three CPIs, the national FPL and TCPL (monthly, {{ month(R["pdl.first"]) }} to {{ month(R["pdl.last"]) }}), and provincial annual rates for August 2026. Two gaps in ZIMSTAT's archive matter. The June 2026 release is missing, and the July and August 2026 releases give rates but not index levels. The poverty lines for June and July 2026 are missing. Where an index level is absent but the annual rate is published, the level is derived as the level twelve months earlier multiplied by one plus the annual rate. Derived levels are flagged in the tables and figures, and no value is interpolated. ZIMSTAT's September 2026 release appeared on about 24 September 2026, after the archive had been read; its poverty lines, as reported in the press, are used only as a sensitivity check.

## 5.4 Exchange rates

**Official ZiG rate.** The RBZ's daily buying, selling and mid rates for {{ n0(R["fx.official.n_days"]) }} days from {{ day(R["fx.official.first_date"]) }} to {{ day(R["fx.official.last_date"]) }} were read from an aggregator that republishes the RBZ's figures; the RBZ website itself blocks automated collection. **Official ZWL rate.** For the dates the ZWL analysis needs, the RBZ's daily rate sheets were downloaded directly from the Bank's website and read ({{ n_rbz_sheets() }} sheets, 2019–2021; Appendix Table C2). **Transaction rates.** The price-monitoring website publishes a daily table of the maximum rate businesses may apply, an informal-market range, a cash rate and three retailers' till rates. The platform records it only on the day it reads it, and the Internet Archive copies that would provide a history could not be reached from the collection environment. Transaction rates are therefore available for **one day only**, {{ day(R["fx.retailer.latest_date"]) }}. Every statement about them in this paper is a statement about that day.

## 5.5 Food energy

Energy values for the basket foods come from the USDA FoodData Central SR Legacy release (U.S. Department of Agriculture, 2019): energy per 100 g (nutrient 1008) and, where a pack is sold by volume or by count, the database's own portion weights (for example, one large egg is 50 g and a medium cabbage head is 908 g). Two Zimbabwean foods have no SR Legacy entry and are given named proxies: dried kapenta (dried salted cod) and soya chunks (soy protein concentrate). The full mapping is in Appendix Table D1.

## 5.6 Data audit and cleaning

Before any analysis the extracts were audited against their sources. Table 2 summarises the problems found and how each was treated. Two are material. First, the archive collector took a cell's currency from the era's default rather than from the column header, so {{ n0(R["audit.clean.reclassified_zwl_to_usd"]) }} prices from columns headed "\$US", "USD Prices", "Price in USD" or "(USD/Litre)" had been stored as ZWL. They are reclassified as US dollars, and the same fix is recommended for the collector. Second, a bank exchange-rate table ({{ n0(R["audit.clean.dropped_rate_columns"]) }} rows) had been stored as if its rates were prices; these rows are dropped from the price data. The audit also found that the platform's methodology notes describe outlier and monotonicity screens that are not applied to stored observations. The analysis therefore applies its own screens, which are described with each method.

{{ tab_audit() }}

Table: Table 2. Data audit: problems found and their treatment.

*Source:* author's audit of the research database extract.

# 6. Methodology

## 6.1 A chained index of ZWL supermarket food prices

The unit of observation is an item (a generic product in a stated pack) at a supermarket chain in a month, priced as the median of that month's quotes. For each month $t$ with data, the price relative of every item–chain pair present in both $t$ and the previous month with data, $t'$, is computed, and the link is the Jevons (geometric mean) relative:

$$\ln L_{t} = \frac{1}{N_t}\sum_{i=1}^{N_t} \ln\frac{p_{i,t}}{p_{i,t'}}, \qquad I_t = 100\,\exp\Big(\sum_{s\le t}\ln L_s\Big).$$

Jevons is the formula the CPI manual recommends for unweighted elementary aggregates (IMF et al., 2020), and chaining uses every matched pair rather than only items present throughout. A month with fewer than 20 matched pairs is not linked; the next linked month is compared with the last linked one ("bridged"), and nothing is interpolated. Uncertainty is estimated by resampling the pairs within each link 2,000 times with replacement and cumulating the draws; the 95% interval is the 2.5th to 97.5th percentile. A median-of-relatives variant tests sensitivity to outlying relatives. The sample is restricted to food staples and protein, the categories consistently present across chains.

## 6.2 Pass-through and conversion rates in the ZWL period

The index is compared with the official mid rate on the RBZ's sheets for the 25th of the first and last index months (Appendix Table C2). The US-dollar-equivalent change is $I_T/I_0$ divided by $e_T/e_0$, minus one, where $e$ is ZWL per US dollar; its interval comes from the index's bootstrap interval, since the official rates are not estimated. For lists that price each item in both currencies on the same date, the implied conversion rate of item $i$ is $p^{ZWL}_i/p^{USD}_i$. The median across items is compared with the RBZ mid rate of the same day, or of the last working day before it.

## 6.3 US-dollar shelf prices, January 2025 to September 2026

The January 2025 list and the September 2026 shelf name products differently: the former lists generic items ("Cooking Oil, 2l"), the latter branded products. A concordance (Appendix Table B2) maps {{ R["usd.items_matched"] + R["usd.items_unmatched"] }} list items to name patterns with exclusions and the same pack size, within 2%. It leaves out items with no unambiguous current equivalent. For each item the January 2025 price is the median across supermarket chains, and quotes more than three times or less than one third of the item's cross-outlet median are screened out ({{ R["usd.quotes_screened_out"] }} were). The September 2026 price is the median of the pooled prices of every matching current product. The summary is the Jevons mean of item log changes, with a 2,000-draw item bootstrap interval. As a robustness check it is recomputed for items matched by at least three current products. The same list gives tuckshop prices for the same items and packs, which yields a same-day comparison of informal and supermarket prices.

## 6.4 Comparing with ZIMSTAT

ZIMSTAT's indices are rebased where a common base is needed and compared over matching windows. Where the index level for a window's end month is absent, the derived level (Section 5.3) is used and flagged. Two cautions apply to every comparison. The USD CPI covers all consumption (rents, transport, education and services as well as goods) and the national outlet sample, whereas the shelf comparison covers matched grocery and household items in formal supermarkets. The ZWG CPI and the poverty lines are in ZWG, whereas most shelf prices are in US dollars.

## 6.5 Transaction exchange rates

For each rate observed on {{ day(R["fx.retailer.latest_date"]) }}, the premium over the official rate is $r/e - 1$, using the RBZ mid rate of the same day only; no rate is carried forward across days. The informal range was published upside down on that day (the "low" above the "high"), so it is recoded as a lower and an upper end.

## 6.6 Quantity discounts

On each chain's latest collection date, a "product" is an item as the catalogue names it (brand and variety) at one chain, sold in two or more pack sizes measured in kilograms or litres. The within-product regression

$$\ln u_{ip} = \alpha_i + \beta \ln q_{ip} + \varepsilon_{ip},$$

where $u$ is the unit price, $q$ the pack size and $\alpha_i$ a product fixed effect, is estimated by the within transformation. $\beta$ is the elasticity of unit price with respect to pack size; a tenfold larger pack changes the unit price by $10^{\beta}-1$. Products whose unit prices differ more than fivefold across packs are excluded as probable parsing errors ({{ R["pack.products_dropped_span_gt5"] }} were). Confidence intervals come from a product-cluster bootstrap with 2,000 draws, which resamples whole products. A distribution-free complement compares each product's smallest and largest pack directly. Estimates by category are reported where a category has at least 15 products.

## 6.7 Household baskets

The five baskets are the platform's published baskets, used unchanged so that they are not tuned to the result. Each is a list of basket items (for example, mealie-meal) with a wanted quantity (10 kg) and a count of packs, designed for a stated household size: survival (1–2 persons), small family (2–3), medium family (4–5), large family (6–12) and premium (4–5). The full medium-family basket and summaries of the others are in Appendix A. The pricing rules are also the platform's published rules. A product qualifies for a basket item if its name matches the item's pattern and its unit is compatible. Among qualifying products, the one with an exactly matching pack is chosen. If none matches, the largest pack that makes up the wanted quantity in whole packs is used; failing that, the nearest pack within a set tolerance. Otherwise the line is left unpriced. Within the chosen pack, the middle-priced product is taken, after excluding products priced more than three times or less than one third of the median. No line is left unpriced in any basket. For sensitivity, each line is repriced at the lower and upper quartiles of all qualifying products in the same pack.

Basket costs are compared with the poverty lines in two ways. The **as-bought** comparison divides the basket's cost by the household size it is designed for, at both ends of the range. The **energy-adjusted** comparison computes the basket's food energy from Section 5.5, prices it per 1,000 kcal and scales it to 2,100 kcal a day for an average month of 365/12 days:

$$C^{E}_b = \frac{\text{food cost}_b}{\text{kcal}_b}\times 2{,}100 \times \frac{365}{12}.$$

$C^{E}_b$ is the monthly cost of meeting the FPL's energy norm with basket $b$'s food mix. It does not depend on household size, and it is directly comparable with the FPL, which is defined by the same norm. As a floor, the same calculation is done for mealie-meal alone. Non-food items (soap, washing powder, toilet paper and toothpaste) are excluded from $C^{E}_b$ and reported separately. The FPL is a ZWG amount and the basket is priced in US dollars, so the FPL is converted at each observed rate: the official monthly average for the FPL's month, and the official, business, till, informal and cash rates of {{ day(R["fx.retailer.latest_date"]) }}.

## 6.8 Electricity and fuel

The monthly electricity bill for consumption $k$ applies each band's price to the units falling in that band, adds the levy, and reports the average and marginal price per kWh. Fuel prices are indexed to January 2024 and set against the USD CPI on the same base; a step line holds each regulated price until the next announcement and breaks where no price was observed.

## 6.9 Price dispersion

For every item priced by at least three supermarket chains on the same day, dispersion is the standard deviation of log prices across chains. ZWL-period and US-dollar distributions are compared with a Mann–Whitney test, and items present in both periods with a Wilcoxon signed-rank test. Within the ZWL period, the monthly median dispersion is correlated with the absolute monthly index link (Spearman). This analysis is exploratory: the US-dollar side rests on a single list.

## 6.10 Inference and reproducibility

All bootstrap procedures use a fixed seed and 2,000 draws unless stated. Intervals are 95% percentile intervals. Tests are two-sided. With the exception of the dispersion comparison, the paper reports effect sizes with intervals rather than significance stars. Every number in the text is filled in automatically from the analysis output, so the text and the results cannot diverge (Data and code availability).

# 7. Results

## 7.1 ZWL-period prices and the official exchange rate (RQ1, H1)

Figure 1 and Table 3 show the chained index. Between {{ month(R["zwl.first_month"]) }} and {{ month(R["zwl.last_month"]) }} supermarket food prices in ZWL rose {{ num(R["zwl.multiple"], 2) }}-fold (index {{ num(R["zwl.index_last"], 1) }}; 95% interval {{ num(R["zwl.index_last_ci"][0], 1) }}–{{ num(R["zwl.index_last_ci"][1], 1) }}), an average of {{ pp(R["zwl.avg_monthly_pct"]) }} a month over {{ R["zwl.span_months"] }} months. The index rests on {{ n0(R["zwl.pairs_total"]) }} matched pairs ({{ R["zwl.items"] }} items, {{ R["zwl.retailers"] }} chains) across {{ R["zwl.links"] }} links. Links range from {{ R["zwl.pairs_min"] }} to {{ R["zwl.pairs_max"] }} pairs, and {{ R["zwl.months_bridged"] }} months without enough matches were bridged. Two links (May 2020 and February 2021) rest on a single chain. The median-of-relatives variant ends lower, at {{ num(R["zwl.index_last_median_based"], 1) }}, because a minority of large relatives pull the geometric mean up. Prices rose most steeply in the second half of 2019 and between March and July 2020, were broadly flat from August to December 2020, and rose again in February 2021 (a link resting on one chain).

![](figures/fig1_zwl_index.png){width=6.3in}

{{ tab_zwl_index() }}

Table: Table 3. Chained Jevons index of ZWL supermarket food prices.

*Note:* The 95% interval comes from resampling matched pairs within each link (2,000 draws). "Months bridged" counts preceding months with fewer than 20 matches. Source: author's calculations from dated price lists republished by a price-monitoring website.

Over the same span the RBZ's official mid rate moved from {{ num(R["zwl.rbz_first"], 4) }} ({{ day(R["zwl.rbz_first_date"]) }}) to {{ num(R["zwl.rbz_last"], 4) }} ({{ day(R["zwl.rbz_last_date"]) }}), a {{ num(R["zwl.rbz_multiple"], 2) }}-fold depreciation. The US-dollar equivalent of the index therefore changed by {{ pc(R["zwl.usd_equivalent_change_pct"]) }}, with a 95% interval of {{ ci(R["zwl.usd_equivalent_change_ci"]) }}%, and the ratio of log changes (a crude pass-through measure) is {{ num(R["zwl.passthrough_log_ratio"], 2) }}. **H1 is not supported at conventional levels**: the point estimate implies that ZWL supermarket food prices rose somewhat faster than the official rate depreciated, but the interval includes zero. Over this period, supermarket food prices in ZWL moved essentially with the official exchange rate.

## 7.2 Conversion rates in dual-priced lists (RQ2)

Table 4 and Figure 2a compare the conversion rates implied by lists that priced the same items in ZWL and US dollars with the RBZ's rate of the same day. The contrast is sharp. While the official rate was fixed at {{ rbz("2020-04-29") }}, the fresh-produce market list converted at a median of {{ num(R["zwlfx.2020-04-29"]["median"], 2) }} on {{ day("2020-04-29") }} ({{ pc(R["zwlfx.2020-04-29"]["premium_pct"], 0) }}) and {{ num(R["zwlfx.2020-06-03"]["median"], 2) }} on {{ day("2020-06-03") }} ({{ pc(R["zwlfx.2020-06-03"]["premium_pct"], 0) }}). On {{ day("2020-07-10") }}, after the auction had moved the official rate to {{ num(R["zwlfx.2020-07-10"]["rbz_mid"], 4) }}, the same market converted at {{ num(R["zwlfx.2020-07-10"]["median"], 2) }} ({{ pc(R["zwlfx.2020-07-10"]["premium_pct"]) }}). Internet-service tariffs, set by formal firms, converted within {{ neg(R["zwlfx.internet.premium_min_pct"]) }}% to {{ pc(R["zwlfx.internet.premium_max_pct"]) }} of the official rate (median absolute difference {{ pp(R["zwlfx.internet.abs_premium_median_pct"]) }}). On 1 September 2020 they converted at {{ num(R["zwlfx.2020-09-01"]["median"], 2) }} against an official {{ rbz("2020-09-01") }}, with a coefficient of variation across {{ R["zwlfx.2020-09-01"]["pairs"] }} tariffs of {{ num(R["zwlfx.2020-09-01"]["cv_pct"], 2) }}%. ZERA's fuel schedule of 23 June 2020 used {{ num(R["zwlfx.zera_2020_06_23"], 4) }}, the first auction's result, one day before the RBZ's own sheet carried it. The evidence covers {{ R["zwlfx.dates"] }} list dates and three kinds of seller, so it is illustrative rather than systematic. It is nonetheless consistent with the parallel-market literature (Agénor, 1992; Kiguel & O'Connell, 1995). While the official rate was fixed, an informal market priced at a large premium; once the official rate moved towards market levels, the premium in these lists disappeared.

{{ tab_implied() }}

Table: Table 4. Conversion rates implied by dual-priced lists, compared with the RBZ official mid rate.

*Note:* The implied rate is each item's ZWL price divided by its US-dollar price on the same list. The fuel schedule of 23 June 2020 is compared with the RBZ sheet of 24 June, the first to carry the auction rate announced on the 23rd. Sources: lists republished by a price-monitoring website; RBZ daily rate sheets.

![](figures/fig2_exchange_rates.png){width=6.5in}

## 7.3 The ZiG period in ZIMSTAT's indices (RQ1)

Figure 3 and Table 5 summarise ZIMSTAT's series. From April 2024 to August 2026 the ZWG CPI rose {{ pp(R["cpi.zwg.apr24_to_aug26_pct"]) }}, most of it in the months after the September 2024 devaluation: month-on-month rates were {{ pp(R["cpi.zwg.sep24_mom"]) }} in September, {{ pp(R["cpi.zwg.oct24_mom"]) }} in October and {{ pp(R["cpi.zwg.nov24_mom"]) }} in November 2024. Annual ZWG inflation peaked at {{ pp(R["cpi.cpi_zwg.yoy_max"]) }} in {{ month(R["cpi.cpi_zwg.yoy_max_month"]) }} and was {{ pp(R["cpi.cpi_zwg.yoy_last"]) }} in {{ month(R["cpi.cpi_zwg.yoy_last_month"]) }}. The USD CPI rose {{ pp(R["cpi.usd.apr24_to_aug26_pct"]) }} over the same period, and {{ share(log1p(R["cpi.usd.jan25_mom"] / 100) / log1p(R["cpi.usd.apr24_to_aug26_pct"] / 100), 0) }} of that rise (in log terms) came in a single month: January 2025, when the index rose {{ pp(R["cpi.usd.jan25_mom"]) }} (food {{ pp(R["cpi.usd.jan25_food_mom"]) }}). The ZWG index rose 10.5% in the same month (ZIMSTAT, 2025a). The January 2025 release reports the rise but does not explain it (ZIMSTAT, 2025b). After that step, from January 2025 to August 2026, the USD CPI rose {{ pp(R["cpi.usd.jan25_to_aug26_pct"]) }}. Provincial annual rates for August 2026 (ZIMSTAT, 2026b) ranged from {{ pp(R["prov.cpi_zwg_provincial.min"]) }} to {{ pp(R["prov.cpi_zwg_provincial.max"]) }} in ZWG and from {{ pp(R["prov.cpi_usd_provincial.min"]) }} to {{ pp(R["prov.cpi_usd_provincial.max"]) }} in US dollars.

![](figures/fig3_cpi_by_currency.png){width=6.3in}

{{ tab_official() }}

Table: Table 5. ZIMSTAT price indices and poverty lines: changes over the windows used in this paper.

*Note:* Levels for July and August 2026 are derived from published annual rates (Section 5.3). The food USD CPI is chained from published monthly food rates, February 2025 to May 2026. Source: ZIMSTAT monthly releases; author's calculations.

## 7.4 US-dollar shelf prices against the USD CPI (RQ1, H2)

Of the {{ R["usd.items_matched"] + R["usd.items_unmatched"] }} items in the concordance, {{ R["usd.items_matched"] }} had a September 2026 match, priced by {{ n0(R["usd.sep2026_products_total"]) }} current products in all (Appendix Table B1). The Jevons mean change from January 2025 to September 2026 is **{{ pc(R["usd.jevons_pct"]) }}** (95% interval {{ ci(R["usd.jevons_ci"]) }}%). The median item changed by {{ pc(R["usd.median_item_pct"]) }}; {{ R["usd.n_items_up"] }} items rose and {{ R["usd.n_items_down"] }} fell. Restricting to the {{ R["usd.items_min3"] }} items matched by at least three current products gives {{ pc(R["usd.jevons_pct_min3"]) }}. Several staples fell: roller mealie-meal (10 kg, {{ item_chg("Mealie-meal (roller), 10 kg") }}), white rice (2 kg, {{ item_chg("Rice (white, long grain), 2 kg") }}), cooking oil (2 L, {{ item_chg("Cooking oil, 2 L") }}) and dried beans (500 g, {{ item_chg("Dried beans, 500 g") }}). Items that rose included kapenta (500 g, {{ item_chg("Kapenta (matemba), 500 g") }}), margarine ({{ item_chg("Margarine, 500 g") }}), toothpaste ({{ item_chg("Toothpaste, 100 ml") }}) and bleach ({{ item_chg("Bleach, 750 ml") }}); these rest on few matched products and should be read item by item. Over January 2025 to August 2026 the USD CPI rose {{ pp(R["cpi.usd.jan25_to_aug26_pct"]) }}; its food component, chained from monthly rates, rose {{ pp(R["cpi.usd_food.jan25_to_may26_pct"]) }} to May 2026. **H2 is not supported.** Matched supermarket essentials did not become dearer faster than the USD CPI. The point estimate is a fall, and the CPI change lies inside the interval.

On the same January 2025 list, tuckshops were cheaper than the supermarket median for {{ share(R["usd.tuck_cheaper_share"], 0) }} of {{ R["usd.tuck_items"] }} items, by {{ pp(-R["usd.tuck_vs_super_pct"]) }} on average (geometric mean; 95% interval {{ pp(-R["usd.tuck_vs_super_ci"][1]) }} to {{ pp(-R["usd.tuck_vs_super_ci"][0]) }}). The tuckshop prices come from a single column of one list, and quality and pack comparability cannot be checked, so the figure is indicative. It nonetheless points in the opposite direction from a simple poverty-penalty story at the level of outlet type, which the next sections qualify.

## 7.5 Official and transaction exchange rates (RQ2, H3)

Table 6 and Figure 2b report the rates of {{ day(R["fx.retailer.latest_date"]) }}. Against an official mid rate of {{ num(R["fx.official.last"], 4) }}, the maximum rate businesses may apply was {{ pp(R["fx.interbank_max.premium_median_pct"]) }} higher. The three retailers' till rates were {{ pp(R["fx.retailer.picknpay.premium_median_pct"]) }} to {{ pp(R["fx.retailer.ok.premium_median_pct"]) }} higher, the informal range {{ pp(R["fx.informal_lower.premium_median_pct"]) }} to {{ pp(R["fx.informal_upper.premium_median_pct"]) }} higher, and the cash rate {{ pp(R["fx.cash.premium_median_pct"]) }} higher. The secondary website's own "official" figure ({{ num(R["fx.official_secondary_rate"], 3) }}) differed from the RBZ's by {{ pc(R["fx.official_secondary_vs_rbz_pct"]) }}. **On this day, H3 holds**: every transaction rate observed exceeded the official rate, and a shopper paying in ZiG at a supermarket till paid {{ pp(R["fx.retailer.picknpay.premium_median_pct"], 0) }}–{{ pp(R["fx.retailer.ok.premium_median_pct"], 0) }} more for a dollar-priced good than the official conversion implies. The evidence is a single day's cross-section, however. It cannot show whether these premia are typical, how they moved after the 2024 devaluation, or how they vary across the year.

{{ tab_fx() }}

Table: Table 6. Official and transaction exchange rates for the ZiG, {{ day(R["fx.retailer.latest_date"]) }}.

*Note:* The difference is measured against the RBZ mid rate of the same day. The informal range was published upside down and is recoded. Retailers are not named. Sources: RBZ daily rates (via an aggregator); a price-monitoring website's daily rates table.

## 7.6 The poverty lines (RQ3)

In ZWG, the FPL rose from {{ zwg(R["pdl.fpl_first"]) }} in {{ month(R["pdl.first"]) }} to {{ zwg(R["pdl.fpl_last"]) }} in {{ month(R["pdl.last"]) }} ({{ pc(R["pdl.fpl_growth_pct"]) }}), and the TCPL from {{ zwg(R["pdl.tcpl_first"]) }} to {{ zwg(R["pdl.tcpl_last"]) }} ({{ pc(R["pdl.tcpl_growth_pct"]) }}). Both rose faster than the all-items ZWG CPI over the same window ({{ pc(R["pdl.cpi_zwg_growth_same_window_pct"]) }}; Figure 4). The food share of the TCPL rose from {{ share(R["pdl.food_share_first"]) }} to {{ share(R["pdl.food_share_last"]) }}. This is consistent with food prices rising faster than the prices of the non-food items in the line, which is what a fixed-quantity line should show when food inflation leads. Converted at the RBZ's monthly average rate, the FPL was {{ usd(R["pdl.fpl_usd_first"]) }} per person in {{ month(R["pdl.usd_first_month"]) }} and {{ usd(R["pdl.fpl_usd"]) }} in {{ month(R["pdl.usd_month"]) }}, and the TCPL {{ usd(R["pdl.tcpl_usd_first"]) }} and {{ usd(R["pdl.tcpl_usd"]) }} (Appendix Table C3). In US dollars at the official rate, the lines were flat through 2026.

![](figures/fig4_poverty_lines_vs_cpi.png){width=6.3in}

Table 7 shows how much the dollar value of the August 2026 lines depends on the conversion rate. At the official rate the FPL is {{ usd(R["basket.fpl_usd_official"]) }}. At the median supermarket till rate it is {{ usd(R["basket.fx.Supermarket till rate (median), 2026-09-28"]["fpl_usd"]) }}, at the upper end of the informal range {{ usd(R["basket.fx.Informal, upper end, 2026-09-28"]["fpl_usd"]) }}, and at the cash rate {{ usd(R["basket.fx.Cash, 2026-09-28"]["fpl_usd"]) }}. For a household whose income arrives in ZWG and whose shelf is priced in dollars, the relevant figure is one of the lower ones.

{{ tab_pdl_conv() }}

Table: Table 7. The August 2026 poverty lines (per person per month) in US dollars under alternative conversion rates.

*Source:* ZIMSTAT (FPL ZWG {{ num(R["basket.fpl_zwg"], 2) }}; TCPL ZWG {{ num(R["basket.tcpl_zwg"], 2) }}); rates as in Table 6.

## 7.7 Household baskets against the poverty lines (RQ3, H4)

Table 8 and Figure 5 report the five baskets. As bought, the medium-family basket costs {{ usd(R["basket.medium-family.total_usd"]) }} a month ({{ usd(R["basket.medium-family.food_usd"]) }} food and {{ usd(R["basket.medium-family.nonfood_usd"]) }} non-food), or {{ usd(R["basket.medium-family.total_pp_at_max_usd"]) }}–{{ usd(R["basket.medium-family.total_pp_at_min_usd"]) }} per person for the five or four people it is designed for. That is below the TCPL at the official rate ({{ usd(R["basket.tcpl_usd_official"]) }}). The comparison flatters the basket, however, because the basket is not an energy-complete diet: its food supplies {{ n0(R["basket.medium-family.kcal_per_person_day_at_max"]) }}–{{ n0(R["basket.medium-family.kcal_per_person_day_at_min"]) }} kcal per person per day, enough to meet the FPL's norm for {{ num(R["basket.medium-family.persons_fed_at_2100"], 2) }} people rather than four or five. Mealie-meal provides {{ share(R["basket.medium.kcal_share_mealie"], 0) }} of its energy, cooking oil {{ share(R["basket.medium.kcal_share_top3"]["oil"], 0) }} and bread {{ share(R["basket.medium.kcal_share_top3"]["bread"], 0) }}. In cost, chicken is the largest line ({{ share(R["basket.medium.cost_share_top3"]["chicken"], 0) }}), followed by bread ({{ share(R["basket.medium.cost_share_top3"]["bread"], 0) }}).

{{ tab_baskets() }}

Table: Table 8. Five observed-price household baskets against the Food Poverty Line, September 2026.

*Note:* kcal per person-day is shown for the largest and smallest household in each basket's range. "Energy-adjusted" is the food cost of 2,100 kcal a day per person for a month at the basket's food mix (Section 6.7); the interval reprices every line at the lower and upper quartile of comparable products. The FPL is ZWG {{ num(R["basket.fpl_zwg"], 2) }} converted at the RBZ August 2026 average ({{ num(R["basket.official_rate_month"], 4) }}), giving {{ usd(R["basket.fpl_usd_official"]) }}. Sources: pooled supermarket shelf; USDA SR Legacy; ZIMSTAT; RBZ.

The energy-adjusted comparison removes that ambiguity. At the medium basket's food mix, 2,100 kcal a day costs {{ usd(R["basket.medium-family.energy_adjusted_food_usd_pp_month"]) }} per person per month (interquartile repricing {{ usd(R["basket.medium-family.energy_adjusted_p25"]) }}–{{ usd(R["basket.medium-family.energy_adjusted_p75"]) }}), {{ num(R["basket.medium-family.ratio_to_fpl_official"], 2) }} times the FPL at the official rate. The small-family, large-family and premium baskets give ratios of {{ num(R["basket.small-family.ratio_to_fpl_official"], 2) }}, {{ num(R["basket.large-family.ratio_to_fpl_official"], 2) }} and {{ num(R["basket.premium.ratio_to_fpl_official"], 2) }}. The survival basket, made up mostly of starch, oil, sugar and pulses, gives {{ num(R["basket.survival.ratio_to_fpl_official"], 2) }}: at its food mix the FPL is sufficient. At the extreme, 2,100 kcal a day from mealie-meal alone ({{ num(R["basket.floor.kg_per_person_month"], 1) }} kg a month) costs {{ usd(R["basket.floor.usd_per_person_month"]) }}, {{ share(R["basket.floor.ratio_to_fpl_official"], 0) }} of the FPL. **H4 is supported for four of the five baskets.** The FPL at the official rate buys the energy norm with a monotonous, starch-dominated diet, but not with the mixed diets of the family baskets, which include bread, some animal protein, vegetables and dairy. At transaction-rate conversions every family basket's ratio rises further (Table 13), to between {{ num(R["basket.sens.ratio_min"], 2) }} and {{ num(R["basket.sens.ratio_max"], 2) }} for the medium basket across prices and rates.

![](figures/fig5_baskets_vs_fpl.png){width=6.3in}

## 7.8 Pack size and the unit price (RQ4, H5)

Across {{ n0(R["pack.products"]) }} products sold in two or more pack sizes ({{ n0(R["pack.product_packs"]) }} product-packs), the within-product elasticity of unit price with respect to pack size is **β = {{ neg(R["pack.beta"], 3) }}** (95% interval {{ neg(R["pack.beta_ci"][0], 3) }} to {{ neg(R["pack.beta_ci"][1], 3) }}). A pack twice as large costs {{ pp(-R["pack.doubling_pct"]) }} less per unit, and one ten times as large {{ pp(-R["pack.tenfold_pct"]) }} less (interval {{ pp(-R["pack.tenfold_ci"][1]) }}–{{ pp(-R["pack.tenfold_ci"][0]) }}). Comparing each product's smallest and largest pack directly (median size ratio {{ num(R["pack.pair_median_size_ratio"], 1) }}), the smallest pack's unit price is higher for {{ share(R["pack.pair_share_small_dearer"]) }} of products, equal for {{ share(R["pack.pair_share_equal"]) }} and lower for {{ share(R["pack.pair_share_small_cheaper"]) }}. The median premium is {{ pc(R["pack.pair_median_premium_pct"]) }}, with an interquartile range of {{ pc(R["pack.pair_p25_premium_pct"]) }} to {{ pc(R["pack.pair_p75_premium_pct"]) }} (Figure 6). **H5 is supported.** The discount is steepest in personal care and fresh produce and smallest in dairy and household goods, where the interval includes zero (Table 9). Among staples across brands (Appendix Table B3), 10 kg of mealie-meal costs {{ staple("Mealie-meal", 10.0) }} more per kilogram than 50 kg, 1 kg of washing powder {{ staple("Washing powder", 1.0) }} more than 2 kg, and 2 kg of rice {{ staple("Rice", 2.0) }} more per kilogram than 5 kg. Cooking oil is an exception: the 2 L bottle, the most common pack, is cheaper per litre than the 5 L one.

![](figures/fig6_small_pack_premium.png){width=6.3in}

{{ tab_pack() }}

Table: Table 9. Quantity discounts within products by category, September 2026.

*Note:* β is from the within-product regression of log unit price on log pack size; the interval is from a product-cluster bootstrap (1,000 draws by category, 2,000 overall). Categories with at least 15 products are shown. Source: author's calculations from three supermarket chains' online catalogues.

## 7.9 Electricity and fuel

The domestic electricity tariff rises in steps from {{ usd(R["elec.first_band_price"]) }} to {{ usd(R["elec.top_band_price"]) }} per kWh ({{ num(R["elec.top_over_first"], 2) }} times), before the {{ num(R["elec.levy_pct"], 0) }}% levy (Table 10). A household using 100 kWh a month pays {{ usd(R["elec.bill.100"]) }}, one using 200 kWh {{ usd(R["elec.bill.200"]) }} and one using 400 kWh {{ usd(R["elec.bill.400"]) }}; the average price rises from {{ num(R["elec.avg.100"] * 100, 1) }} to {{ num(R["elec.avg.400"] * 100, 1) }} US cents per kWh. As with increasing-block tariffs elsewhere (Borenstein, 2012), the structure protects small users. Its incidence depends on how consumption varies with household size and income, which these data cannot observe.

{{ tab_elec() }}

Table: Table 10. Monthly domestic electricity bills under the tariff in force on {{ day(R["elec.valid_from"]) }}.

*Source:* ZERA-approved ZETDC domestic tariff, US-dollar schedule; author's calculations. Domestic customers are billed in ZiG at the prevailing rate.

Regulated fuel prices were stable from January 2024 to February 2026: petrol ranged from {{ usd(R["fuel.Petrol.pre_mar26_min"]) }} to {{ usd(R["fuel.Petrol.pre_mar26_max"]) }} a litre and diesel from {{ usd(R["fuel.Diesel.pre_mar26_min"]) }} to {{ usd(R["fuel.Diesel.pre_mar26_max"]) }} (Figure 7). In March 2026 petrol rose from {{ usd(R["fuel.Petrol.feb26"]) }} to {{ usd(R["fuel.Petrol.mar26_peak"]) }} ({{ pc(R["fuel.Petrol.feb26_to_mar26_peak_pct"]) }}) and diesel from {{ usd(R["fuel.Diesel.feb26"]) }} to {{ usd(R["fuel.Diesel.mar26_peak"]) }} ({{ pc(R["fuel.Diesel.feb26_to_mar26_peak_pct"]) }}); on {{ day(R["fuel.last"]) }} they stood at {{ usd(R["fuel.Petrol.last"]) }} and {{ usd(R["fuel.Diesel.last"]) }}. The USD CPI rose {{ pp(R["fuel.cpi_usd_change_to_last_pct"]) }} from January 2024 to August 2026, including monthly rises of {{ pp(R["fuel.cpi_usd_mom.2026-03"]) }} in March and {{ pp(R["fuel.cpi_usd_mom.2026-04"]) }} in April 2026. Transport costs and prices of goods transported over long distances are an obvious channel for the fuel shock, but this study does not identify it.

![](figures/fig7_fuel_vs_cpi.png){width=6.3in}

## 7.10 Price dispersion across supermarkets (H6)

The median standard deviation of log prices across chains was {{ num(R["disp.ZWL.median_sd"], 3) }} for {{ n0(R["disp.ZWL.cells"]) }} item-days in the ZWL period and {{ num(R["disp.USD.median_sd"], 3) }} for {{ n0(R["disp.USD.cells"]) }} item-days on the January 2025 US-dollar list (Table 11). The Mann–Whitney test does not reject equality (p = {{ num(R["disp.mwu_p"], 3) }}); the probability that a random ZWL item-day is more dispersed than a random US-dollar one is {{ num(R["disp.prob_zwl_higher"], 2) }}. For the {{ R["disp.paired_items"] }} items present in both periods, dispersion was higher in the ZWL period for only {{ share(R["disp.paired_share_zwl_higher"], 0) }} (Wilcoxon p = {{ num(R["disp.paired_wilcoxon_p"], 3) }}). Within the ZWL period, monthly dispersion and the absolute monthly index change are positively but not significantly correlated (Spearman ρ = {{ num(R["disp.zwl_spearman_rho"], 2) }}, p = {{ num(R["disp.zwl_spearman_p"], 3) }}, {{ R["disp.zwl_months_corr"] }} months). **H6 is not supported.** With one US-dollar list, the comparison has little power, and the data do not allow the Lach and Tsiddon (1992) pattern to be tested properly.

{{ tab_disp() }}

Table: Table 11. Cross-supermarket price dispersion for the same item on the same day.

*Source:* author's calculations from dated supermarket lists republished by a price-monitoring website; items priced by at least three chains.

# 8. Robustness and sensitivity

Table 12 collects the main estimates and their alternatives. The ZWL index is sensitive to the elementary formula: the median-of-relatives variant ends {{ pp((1 - R["zwl.index_last_median_based"] / R["zwl.index_last"]) * 100, 0) }} below the Jevons index. This does not change the conclusion on H1, whose interval already includes zero. The matched-item result is robust to requiring three current products per item. It depends more on the choice of CPI base: measured from December 2024 rather than January 2025, the USD CPI rises {{ pp(R["cpi.usd.dec24_to_aug26_pct"]) }}, because of the January 2025 step, and the gap from the shelf result then widens. The January 2025 base is used because the list's date falls in ZIMSTAT's January collection week. The pack-size elasticity varies little across chains, sample guards and the number of packs per product.

{{ tab_robust() }}

Table: Table 12. Robustness summary.

*Source:* author's calculations; see the sections cited in the text.

The basket comparison is the most sensitive, and Table 13 maps it. Across lower-quartile, middle and upper-quartile prices and the seven conversions, the ratio of the medium basket's energy-adjusted cost to the FPL runs from {{ num(R["basket.sens.ratio_min"], 2) }} to {{ num(R["basket.sens.ratio_max"], 2) }}; no combination brings it to one or below. Household size does not enter the energy-adjusted measure. In the as-bought measure it moves the per-person cost by a quarter (four against five persons), which is why the energy-adjusted measure is preferred. Using ZIMSTAT's September 2026 FPL (ZWG {{ num(R["basket.sens.sep2026.fpl_zwg"], 2) }}, as reported in the press) at the September official average ({{ num(R["basket.sens.sep2026.official_rate"], 4) }}) changes the line's dollar value by {{ pc(R["basket.sens.sep2026.change_vs_aug_pct"], 2) }}. The two proxied foods (kapenta and soya chunks) supply at most {{ share(R["basket.proxy_kcal_share_max"]) }} of any basket's energy, so the choice of proxy cannot move the ratios materially.

{{ tab_sens() }}

Table: Table 13. Medium-family basket: ratio of the energy-adjusted food cost to the FPL, by price level and conversion rate.

*Note:* Transaction rates are those of {{ day(R["fx.retailer.latest_date"]) }}. Values above 1 mean that 2,100 kcal a day at the basket's food mix costs more than the FPL.

# 9. Discussion

The results fall into two groups. In the first, the official measures and the observed prices agree once they are compared in the same currency. ZWL supermarket food prices tracked the official exchange rate over 2019–2021, as a price level that is effectively set in dollars and converted should. US-dollar shelf prices of matched essentials rose no faster than ZIMSTAT's USD CPI over 2025–2026, and fell for several staples. Nothing in these comparisons suggests that ZIMSTAT's indices are mismeasured for the goods compared. The contrast with Cavallo's (2013) Argentine findings is instructive: where official statistics were suspected there, online prices departed from them. Here, where the comparison can be made like for like, they do not.

In the second group, differences appear. They arise not inside the official measures but at the joints between them and household transactions. The first joint is the exchange rate. The ZWG poverty lines and the ZWG CPI are internally consistent, but most shelf prices are in dollars, and a household paying in ZiG converts at a till or market rate that was, on the one day observed, {{ pp(R["fx.informal_lower.premium_median_pct"], 0) }}–{{ pp(R["fx.cash.premium_median_pct"], 0) }} above the official one. The 2020 dual-priced lists show that such premia can be large when the official rate is held fixed, and can vanish when it moves. The second joint is the basket. The FPL buys 2,100 kcal a day of a starch-heavy diet at supermarket prices, but not the mixed diets of the platform's family baskets. That is a statement about the minimum-needs basket's food mix and base-year quantities (2017 PICES), not about ZIMSTAT's pricing of it. The third joint is the pack. Households that must buy small packs pay a median of {{ pp(R["pack.pair_median_premium_pct"], 0) }} more per unit, while a fixed-quality index follows each pack separately and so never registers the choice.

These results bear on the poverty-penalty literature in two directions. Tuckshops were substantially cheaper than supermarkets for the same items on the one list that compares them, which resembles Beatty's (2010) finding that the poor need not pay more on average. Within the formal chains, however, the quantity discount is large and near-universal, as Orhun and Palazzolo (2019) would lead one to expect. Which effect dominates for a given household depends on where and in what quantities it shops, which household survey data, not price data, can answer.

The basket results also qualify the headline statement that a family's monthly basics cost a particular dollar amount. The medium-family basket's {{ usd(R["basket.medium-family.total_usd"]) }} is a reasonable description of one shopping list at one set of prices. It is not a cost of adequate living: its food supplies about {{ num(R["basket.medium-family.persons_fed_at_2100"], 1) }} persons' energy needs, and it contains no rent, transport, schooling or health spending. The energy-adjusted cost per person ({{ usd(R["basket.medium-family.energy_adjusted_food_usd_pp_month"]) }}) is a better point of comparison with the FPL than any per-household total.

# 10. Limitations

The data are not a sample of Zimbabwean households, outlets or regions. The current shelf is essentially one large formal chain's online catalogue ({{ share(R["shelf.share_chain_a_only"], 0) }} of product-packs), largely Harare-based and priced in US dollars. Only {{ share(R["audit.share_with_location"]) }} of observations carry a location, so no spatial analysis is possible, and rural and informal-market prices are represented only by the tuckshop and produce-market columns of the archived lists. Online prices may differ from in-store prices, and the data record posted prices, not quantities sold, promotions redeemed or the prices households paid.

Transaction exchange rates exist for one day. The paper's statements about till, informal and cash premia in the ZiG period describe {{ day(R["fx.retailer.latest_date"]) }} and nothing else. A history of these rates, which could be recovered from archived copies of the source page, is the most valuable addition future work could make.

The January 2025 comparison rests on one list, whose date is its last-edit timestamp, and on a hand-built concordance. Product identity across the two dates is matched by name pattern and pack size, not by barcode. The ZWL index uses unweighted items and a changing set of chains; two links rest on one chain. The official ZWL rates are read from {{ n_rbz_sheets() }} RBZ sheets, not a daily series, so the conversion-rate comparison is limited to the dates of the dual-priced lists.

The baskets are the platform's published baskets. They were designed as practical shopping lists, not as nutritionally complete diets, and the energy adjustment addresses only energy, not protein, micronutrients or dietary preference. Energy values come from a US food-composition database with two proxies. Rent is excluded altogether: the platform holds only a handful of rental listings, far too few for any estimate. Non-food needs beyond four household goods, including electricity, transport, education and health, are outside the baskets. The electricity tariff is reported, but household consumption is unobserved.

Finally, the author built the platform used to collect the data. The steps taken against the obvious risk are the audit (Table 2), the use of the platform's published baskets and rules without modification, the reporting of hypotheses that failed, and the release of code and extracts.

# 11. Implications

**For official statistics.** ZIMSTAT's practice of publishing indices in each currency is sound for a multi-currency economy. The results suggest three additions that would make the figures easier to use as measures of living costs: (i) publishing the poverty lines in US dollars as well as ZWG, together with the conversion used; (ii) publishing the minimum-needs basket's food items and quantities, so that users can reprice it; and (iii) explaining large one-month movements such as the January 2025 step in the USD CPI in the release that reports them.

**For policy.** Transfers, wages and thresholds set in ZWG and indexed to the ZWG CPI will preserve purchasing power at the official rate, but not necessarily at the rates households transact at. Where the premium between the official and till rates is material, indexing, or setting, key thresholds in US dollars, or at an observed transaction rate, would protect households better. The quantity discount means that measures which let low-income households buy in bulk (cooperative purchasing, credit at the till, stable packaging of staples) are worth as much as price measures of the same cost.

**For research.** Scraped and archived prices are a practical complement to official statistics in economies with several currencies and exchange rates, provided they are audited and stated in the currency and conversion they use. The most useful next steps are a continuous record of transaction exchange rates, geographic coverage beyond one chain's catalogue, and household-level purchase data to establish which pack sizes and outlets poor households actually use.

# 12. Conclusion

Zimbabwe's official price statistics, read in their own currencies, are consistent with the prices observed on supermarket shelves: ZWL food prices tracked the official exchange rate, and US-dollar shelf prices of essentials did not outrun the USD CPI. The cost of living is still not captured by any one official number. Converted at the rates households transact at, a poverty line fixed in ZWG loses between {{ fpl_loss("basket.fx.Informal, lower end, 2026-09-28") }} (the lower end of the informal range) and {{ fpl_loss("basket.fx.Cash, 2026-09-28") }} (the cash rate) of its official-rate dollar value, and {{ fpl_loss("basket.fx.Supermarket till rate (median), 2026-09-28") }} at the median supermarket till rate. At the food mix of an ordinary family basket, the Food Poverty Line converted at the official rate falls short of the cost of the energy it is defined to buy. Pack size adds a further premium for those who cannot buy in bulk. Measuring living costs in a multi-currency economy therefore requires explicit statements of currency, conversion rate and basket, and the evidence here suggests those are where attention should go.

# Declarations

**Funding.** This research received no external funding.

**Declaration of conflicting interests.** <!-- IDENTIFYING -->The author designed, built and operates ZiMINDEX, the price-information platform whose data-collection software and database were used to assemble the price data analysed in this study. The author declares no other conflicts of interest.<!-- /IDENTIFYING -->

**Acknowledgements.** None.

**Data and code availability.** The analysis code (data export, cleaning, analysis and manuscript build), the extracted datasets, the energy mapping, the RBZ rate-sheet transcriptions and every table and figure are held in the author's project repository (folder `research/beyond-inflation/`) and are available from the corresponding author on reasonable request. Running `scripts/export.mts` against a database built by the platform's collectors, then `scripts/energy.py` and `scripts/analysis.py`, reproduces every number in the paper; the random seed is fixed. The prices were collected from publicly accessible sources. ZIMSTAT releases, RBZ rate sheets and the USDA SR Legacy database are public.

**Use of AI tools.** An AI coding assistant (Claude, Anthropic) was used to help write the data-processing and analysis code and to draft and edit text under the author's direction. The author reviewed the analysis and is responsible for the content.

# References

Agénor, P.-R. (1992). *Parallel currency markets in developing countries: Theory, evidence, and policy implications* (Essays in International Finance No. 188). International Finance Section, Princeton University.

Beatty, T. K. M. (2010). Do the poor pay more for food? Evidence from the United Kingdom. *American Journal of Agricultural Economics, 92*(3), 608–621. https://doi.org/10.1093/ajae/aaq020

Borenstein, S. (2012). The redistributional impact of nonlinear electricity pricing. *American Economic Journal: Economic Policy, 4*(3), 56–90. https://doi.org/10.1257/pol.4.3.56

Boskin, M. J., Dulberger, E. R., Gordon, R. J., Griliches, Z., & Jorgenson, D. W. (1998). Consumer prices, the Consumer Price Index, and the cost of living. *Journal of Economic Perspectives, 12*(1), 3–26. https://doi.org/10.1257/jep.12.1.3

Calvo, G. A., & Végh, C. A. (1992). *Currency substitution in developing countries: An introduction* (IMF Working Paper 92/40). International Monetary Fund. https://doi.org/10.5089/9781451845884.001

Cavallo, A. (2013). Online and official price indexes: Measuring Argentina's inflation. *Journal of Monetary Economics, 60*(2), 152–165. https://doi.org/10.1016/j.jmoneco.2012.10.002

Cavallo, A., & Rigobon, R. (2016). The Billion Prices Project: Using online prices for measurement and research. *Journal of Economic Perspectives, 30*(2), 151–178. https://doi.org/10.1257/jep.30.2.151

Deaton, A., & Dupriez, O. (2011). Purchasing power parity exchange rates for the global poor. *American Economic Journal: Applied Economics, 3*(2), 137–166. https://doi.org/10.1257/app.3.2.137

Debelle, G., & Lamont, O. (1997). Relative price variability and inflation: Evidence from U.S. cities. *Journal of Political Economy, 105*(1), 132–152. https://doi.org/10.1086/262068

Diewert, W. E. (1998). Index number issues in the Consumer Price Index. *Journal of Economic Perspectives, 12*(1), 47–58. https://doi.org/10.1257/jep.12.1.47

Government of Zimbabwe. (2019). *Statutory Instrument 142 of 2019: Reserve Bank of Zimbabwe (Legal Tender) Regulations, 2019*. Government Printer.

Government of Zimbabwe. (2020). *Statutory Instrument 85 of 2020: Exchange Control (Exclusive Use of Zimbabwe Dollar for Domestic Transactions) (Amendment) Regulations, 2020 (No. 2)*. Government Printer.

Griffith, R., Leibtag, E., Leicester, A., & Nevo, A. (2009). Consumer shopping behavior: How much do consumers save? *Journal of Economic Perspectives, 23*(2), 99–120. https://doi.org/10.1257/jep.23.2.99

Hanke, S. H., & Kwok, A. K. F. (2009). On the measurement of Zimbabwe's hyperinflation. *Cato Journal, 29*(2), 353–364.

IMF, ILO, Eurostat, OECD, UNECE, & World Bank. (2020). *Consumer price index manual: Concepts and methods*. International Monetary Fund.

Jaravel, X. (2021). Inflation inequality: Measurement, causes, and policy implications. *Annual Review of Economics, 13*, 599–629. https://doi.org/10.1146/annurev-economics-091520-082042

International Trade Administration. (2026). *Zimbabwe – market overview* (Country Commercial Guide; last updated 26 March 2026). U.S. Department of Commerce. https://www.trade.gov/country-commercial-guides/zimbabwe-market-overview

Kaplan, G., & Schulhofer-Wohl, S. (2017). Inflation at the household level. *Journal of Monetary Economics, 91*, 19–38.

Kiguel, M., & O'Connell, S. A. (1995). Parallel exchange rates in developing countries. *World Bank Research Observer, 10*(1), 21–52.

Kramarenko, V., Engstrom, L., Verdier, G., Fernandez, G., Oppers, S. E., Hughes, R., McHugh, J., & Coats, W. (2010). *Zimbabwe: Challenges and policy options after hyperinflation* (African Department Paper 10/6). International Monetary Fund.

Lach, S., & Tsiddon, D. (1992). The behavior of prices and inflation: An empirical analysis of disaggregated price data. *Journal of Political Economy, 100*(2), 349–389.

Mendoza, R. U. (2011). Why do the poor pay more? Exploring the poverty penalty concept. *Journal of International Development, 23*(1), 1–28. https://doi.org/10.1002/jid.1504

Noko, J. (2011). Dollarization: The case of Zimbabwe. *Cato Journal, 31*(2), 339–365.

Orhun, A. Y., & Palazzolo, M. (2019). Frugality is hard to afford. *Journal of Marketing Research, 56*(1), 1–17. https://doi.org/10.1177/0022243718821660

Ravallion, M. (1998). *Poverty lines in theory and practice* (Living Standards Measurement Study Working Paper No. 133). World Bank.

Reinhart, C. M., Rogoff, K. S., & Savastano, M. A. (2003). *Addicted to dollars* (NBER Working Paper No. 10015). National Bureau of Economic Research. https://doi.org/10.3386/w10015

Reserve Bank of Zimbabwe. (2019). *Monetary policy statement: Establishment of an inter-bank foreign exchange market* (20 February 2019). https://www.rbz.co.zw/documents/mps/mpsfeb2019.pdf

Reserve Bank of Zimbabwe. (2024). *2024 Monetary policy statement* (5 April 2024). https://www.rbz.co.zw/documents/mps/2024_Monetary_Policy_Statement.pdf

Reserve Bank of Zimbabwe. (2019–2021). *Daily exchange rates* [rate sheets, various dates]. https://www.rbz.co.zw/documents/Exchange_Rates/ (individual sheets listed in Appendix Table C2).

U.S. Department of Agriculture, Agricultural Research Service. (2019). *FoodData Central: SR Legacy* (April 2018 release). https://fdc.nal.usda.gov

World Bank. (2026). *World development indicators: Inflation, consumer prices (annual %), Zimbabwe (FP.CPI.TOTL.ZG)*. Retrieved 28 September 2026, from https://data.worldbank.org

ZIMSTAT. (2024). *USD consumer price index, May 2024 (June 2022 = 100)*. Zimbabwe National Statistics Agency.

ZIMSTAT. (2025a). *ZWG consumer price index, June 2025 (April 2024 = 100)*. Zimbabwe National Statistics Agency.

ZIMSTAT. (2025b). *USD consumer price index, January 2025 (June 2022 = 100)*. Zimbabwe National Statistics Agency.

ZIMSTAT. (2026a). *Poverty datum lines, May 2026*. Zimbabwe National Statistics Agency.

ZIMSTAT. (2026b). *Prices statistics, August 2026* [presentation]. Zimbabwe National Statistics Agency.

# Appendix A. Basket definitions

The five baskets are those published by the platform on {{ day(R["as_of"]) }}. Table A1 lists their contents, and Table A2 gives the medium-family basket as priced.

{{ tab_basket_summary() }}

Table: Table A1. Basket contents: item and wanted quantity per month.

{{ tab_basket_lines() }}

Table: Table A2. Medium-family basket (4–5 persons), as priced on the pooled shelf, September 2026.

*Note:* "Comparable products" counts products of the same basket item in the same pack; their lower and upper quartile prices give the sensitivity range in Tables 8 and 13. Energy (kcal) per line from Appendix Table D1. Groups: staples, pantry, protein, dairy, vegetables ("veg") and household non-food ("home").

# Appendix B. The January 2025 to September 2026 comparison

{{ tab_usd_items() }}

Table: Table B1. Matched items, January 2025 list and September 2026 shelf (US dollars).

{{ tab_concordance() }}

Table: Table B2. Concordance rules: case-insensitive regular expressions on product names, with ¦ separating alternatives and \\b marking a word boundary; the pack must match within 2%.

{{ tab_staples() }}

Table: Table B3. Staples across brands: median unit price by pack size, September 2026.

# Appendix C. Official statistics and exchange-rate sources

**Table C1.** ZIMSTAT figures read for this study: USD CPI index levels from May 2023; ZWG and weighted CPI from April 2024; monthly and annual rates; FPL and TCPL from {{ month(R["pdl.first"]) }} to {{ month(R["pdl.last"]) }} (June and July 2026 missing from the archive); provincial annual rates for August 2026. The full inventory is `tables/table2_official_statistics_inventory.csv` in the repository.

{{ tab_rbz() }}

Table: Table C2. RBZ daily rate sheets used (ZWL per US dollar). Files at https://www.rbz.co.zw/documents/Exchange_Rates/ (year and month folders); full addresses in `sources/rbz_official_zwl_rates.csv`.

**Table C3.** Poverty lines in US dollars at the RBZ monthly average rate, January to August 2026: see `tables/table6_poverty_lines_usd_official.csv`.

# Appendix D. Food energy mapping

{{ tab_energy() }}

Table: Table D1. Energy values used for basket foods (USDA FoodData Central, SR Legacy).
