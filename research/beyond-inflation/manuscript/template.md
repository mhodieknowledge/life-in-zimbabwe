::: {custom-style="Title"}
Beyond Inflation: Measuring the Real Cost of Living in Zimbabwe's Multi-Currency Economy, May 2024 – September 2026
:::

{{ title_page() }}

# Abstract

Since the Zimbabwe Gold (ZiG) was introduced in April 2024, Zimbabwean households have earned and spent in two currencies: most shop shelves are priced in US dollars, while wages, grants and ZIMSTAT's poverty lines are often set in ZiG. This paper asks whether the official consumer price indices, exchange rate and poverty lines describe what living actually costs. It covers {{ month(R["cpi.base"]) }} to September 2026 and combines {{ n0(R["audit.obs_total_clean"]) }} audited retail price observations with ZIMSTAT releases and official exchange rates. Four findings stand out. First, ZiG prices roughly doubled ({{ pc(R["cpi.cpi_zwg.window_pct"], 0) }}) because the official rate did (ZiG per dollar {{ pc(R["fxm.rate_window_pct"], 0) }}); converted to dollars they rose only {{ pp(R["cpi.zwg_in_usd.window_pct"]) }}, against {{ pp(R["cpi.cpi_usd.window_pct"]) }} for ZIMSTAT's US-dollar index. Second, matched supermarket essentials did not rise faster than that index; between January 2025 and September 2026 they changed by {{ pc(R["usd.jevons_pct"]) }}. Third, the rates people pay stayed above the official rate: on all {{ R["mkt.informal_n"] }} dates between {{ month(R["mkt.informal_first"]) }} and September 2026 with a published informal rate, the informal market charged more ZiG per dollar than the official rate (about a third more through 2025, {{ pp(R["mkt.sep26.informal_mid_prem"], 0) }} more in September 2026), and on the one day with till rates supermarkets charged {{ pp(R["fx.retailer.picknpay.premium_median_pct"], 0) }}–{{ pp(R["fx.retailer.ok.premium_median_pct"], 0) }} more. Fourth, at the official rate the Food Poverty Line buys 2,100 kcal a day only with a starch-heavy diet: an ordinary family basket needs {{ pp((R["basket.medium-family.ratio_to_fpl_official"] - 1) * 100, 0) }}–{{ pp((R["basket.premium.ratio_to_fpl_official"] - 1) * 100, 0) }} more, and small packs cost a median {{ pp(R["pack.pair_median_premium_pct"], 0) }} more per unit than large ones. Inflation is measured consistently; the cost of living is understated at the points where official figures meet household transactions.

**Keywords:** cost of living; consumer price index; poverty lines; exchange rates; currency substitution; quantity discounts; Zimbabwe Gold (ZiG)

**JEL classification:** E31, F31, I32, O55

# 1. Introduction

Inflation figures answer a narrow question: how much has the price of a fixed basket changed, in the currency and shops that the statistics office samples? Households ask a broader one: what does it cost this month to eat and keep a home running, in the money they are paid, at the shops they can reach and in the pack sizes they can afford? In most countries the two answers are close (Boskin et al., 1998; Diewert, 1998). In Zimbabwe they need not be. Since April 2024 the country has had a new currency, the ZiG (code ZWG), alongside the US dollar, which still prices most supermarket shelves. ZIMSTAT therefore publishes three consumer price indices (in ZiG, in US dollars and a weighted mix) and publishes its poverty lines in ZiG. Supermarkets convert their dollar prices to ZiG at their own till rates, which differ from the official rate.

This paper asks one question: **do Zimbabwe's official inflation figures, exchange rate and poverty lines show what it really costs to live, between May 2024 and September 2026?** It answers four smaller ones in turn:

1. Do the official ZiG and US-dollar price indices tell the same story once put in one currency, and do they match prices on supermarket shelves?
2. How far is the official exchange rate from the rates people actually pay?
3. Does the Food Poverty Line cover 2,100 kcal a day at observed food-basket prices?
4. Do people who buy in small packs pay more per kilogram or litre?

The paper uses an audited dataset of retail prices collected by a price-information platform built by the author, together with ZIMSTAT's monthly releases and official exchange rates. The platform is used only as a data source; the paper reports its limits and does not claim the data represent the whole country.

The short answer is that the official figures are consistent with each other and with shelf prices in their own terms. The cost of living is understated where they meet household transactions: the exchange rate people pay, the diet the poverty line assumes, and the pack sizes poorer households buy. The paper does not argue that ZIMSTAT's figures are miscalculated. It argues that they need to be read with a stated currency, exchange rate and basket.

Section 2 describes the ZiG period and the official statistics. Section 3 reviews related research. Section 4 states the hypotheses, Sections 5 and 6 the data and methods. Section 7 reports the results, Section 8 checks their robustness, and Sections 9 to 12 discuss them and conclude.

# 2. Background: the ZiG period and Zimbabwe's price statistics

## 2.1 Two currencies

Zimbabwe has used the US dollar widely since 2009, when it abandoned its own currency after hyperinflation (Noko, 2011). A domestic currency returned in 2019, but the dollar remained the main unit of account for many goods, a common pattern once a foreign currency has taken hold (Calvo & Végh, 1992; Reinhart et al., 2003). On 5 April 2024 the Reserve Bank of Zimbabwe (RBZ) introduced the ZiG, which it described as backed by gold and foreign-exchange reserves (Reserve Bank of Zimbabwe, 2024).

## 2.2 The official exchange rate

The official rate averaged {{ num(R["fxm.first"], 2) }} ZiG per US dollar in {{ month(R["fxm.first_month"]) }} and {{ num(R["fxm.aug24"], 2) }} in August 2024. The ZiG was devalued on 27 September 2024; the US International Trade Administration (2026) describes a 43 per cent devaluation within five months of launch. The monthly average rate was {{ num(R["fxm.oct24"], 2) }} in October 2024. Since November 2024 it has stayed between {{ num(R["fxm.post_nov24_min"], 2) }} and {{ num(R["fxm.post_nov24_max"], 2) }}, and it averaged {{ num(R["fxm.last"], 2) }} in {{ month(R["fxm.last_month"]) }} (Figure 2a).

## 2.3 Official price statistics

ZIMSTAT's USD CPI has June 2022 as its base (ZIMSTAT, 2024, 2025b), and its ZWG CPI has April 2024 as its base (ZIMSTAT, 2025a). A weighted CPI combines the two. Prices are collected over about a week in the middle of each month; in January 2025, for example, from 13 to 17 January (ZIMSTAT, 2025b). ZIMSTAT also publishes two monthly poverty lines per person, in ZiG. The Food Poverty Line (FPL) is "the amount of money that an individual requires to afford daily minimum energy intake of 2,100 calories". The Total Consumption Poverty Line (TCPL) adds the non-food spending of people whose total spending equals the FPL. The quantities in the poverty-line basket were fixed from the 2017 household survey, so the lines change only with prices. ZIMSTAT states that its lines "are not comparable to cost of living indicators produced by other players in the market" (ZIMSTAT, 2026a). This paper therefore does not treat any difference from its own calculations as an error by ZIMSTAT. It asks what the lines are worth once they meet observed prices and exchange rates.

# 3. Related research

**Price indices and the cost of living.** A consumer price index is only an approximation to the cost of living: substitution between goods and shops, new goods and quality change all separate the two (Boskin et al., 1998; Diewert, 1998). The international CPI manual sets out standard practice, including the geometric-mean (Jevons) formula for comparing prices without weights (IMF et al., 2020). Inflation also differs between households. Kaplan and Schulhofer-Wohl (2017) find large differences in household inflation in US data, mostly because households pay different prices for the same goods, and Jaravel (2021) reviews evidence that inflation varies with income.

**Online prices.** Prices collected from supermarket websites can check official inflation. Cavallo (2013) found that online prices in Argentina rose two to three times faster than official inflation in 2007–2011, while matching it elsewhere. Cavallo and Rigobon (2016) set out the strengths of such data (exact products, frequent observation) and their limits (online coverage only, no quantities sold).

**Poverty lines.** Cost-of-basic-needs poverty lines price a food basket that meets an energy requirement and add an allowance for non-food needs (Ravallion, 1998). If the poor face different prices from those used to value the line, its real value changes (Deaton & Dupriez, 2011).

**Parallel exchange rates.** Where the official exchange rate is rationed or held down, a parallel market forms, and its premium signals scarcity of foreign currency (Agénor, 1992; Kiguel & O'Connell, 1995).

**Pack size and the poverty penalty.** The poor often pay more for the same goods (Mendoza, 2011). One reason is pack size: large packs are cheaper per unit, and households short of cash cannot use them as fully (Griffith et al., 2009; Orhun & Palazzolo, 2019). The effect is not automatic. Beatty (2010) finds that poor UK households paid less on average, because they bought more of the goods that carried quantity discounts.

To the author's knowledge, no study has put Zimbabwe's three official price indices, its official and transaction exchange rates, its poverty lines and observed shelf prices side by side for the ZiG period.

# 4. Research questions and hypotheses

Each question has one hypothesis. The hypotheses were stated before the estimates were computed, and each is reported whether or not the data support it.

- **H1 (RQ1).** Once converted at the official rate, prices in the ZWG CPI rose by about as much as prices in the USD CPI.
- **H2 (RQ1).** Between January 2025 and September 2026, supermarket prices of matched essentials rose faster than the USD CPI.
- **H3 (RQ2).** The rates at which people buy US dollars or dollar-priced goods (till, informal and cash rates) are above the official rate.
- **H4 (RQ3).** At the official rate, the Food Poverty Line is not enough to buy 2,100 kcal a day with the food mix of an observed household basket.
- **H5 (RQ4).** For the same product, smaller packs cost more per kilogram or litre.

# 5. Data and sources

## 5.1 Price data

All price data were collected by the platform's collectors, which read public price sources, record each price with its item, pack, currency, shop, date and source, and store the provenance of every observation. For this study the collectors were run on {{ day(R["as_of"]) }} into a new database, and the analysis files were exported from it. Within the study window the data hold {{ n0(R["audit.obs_total_clean"]) }} price observations of {{ n0(R["audit.n_items"]) }} items, dated {{ day(R["audit.first_date"]) }} to {{ day(R["audit.last_date"]) }} (Table 1).

{{ tab_sources() }}

Table: Table 1. Price observations by source and currency, {{ month(R["cpi.base"]) }} – September 2026.

*Note:* Supermarket chains are not named. The price-monitoring website republishes dated price lists, including a grocery list priced at several supermarkets and at tuckshops. Source: author's database extract, {{ day(R["as_of"]) }}.

**The current shelf (September 2026).** Three supermarket chains publish online catalogues. The platform's "pooled shelf" takes each source's latest price for each product and pack, keeps prices within 30 days of that source's newest reading, and reports the median across sources. It holds {{ n0(R["shelf.products"]) }} products in specific packs, all priced between {{ day(R["shelf.first_date"]) }} and {{ day(R["shelf.last_date"]) }} and {{ share(R["shelf.share_sep2026"], 0) }} of them in September 2026. Only {{ share(R["shelf.share_multi_source"]) }} are priced by more than one source, and {{ share(R["shelf.share_chain_a_only"], 0) }} come from one chain (chain A). All three are national chains, and each online catalogue carries one price list for the whole chain rather than prices by branch or city, so the shelf holds the chains' national posted prices, not the prices of one city. Coverage across the chains is uneven, however: the shelf is essentially chain A's catalogue.

**The January 2025 list.** A grocery list on a price-monitoring website gives {{ R["usd.jan_list_items"] }} everyday items in stated packs, priced in US dollars at up to three supermarket chains and at "Tuckshops", the informal neighbourhood shops. Its date is the page's last edit, {{ day(R["usd.jan_list_date"]) }}, which falls in ZIMSTAT's January 2025 collection week.

**Fuel and electricity.** ZERA's maximum pump prices in US dollars come from a news website's monthly series to March 2026 and from the price-monitoring website's record of ZERA price changes from July 2026; no prices were found for April to June 2026. The ZETDC domestic electricity tariff in force on {{ day(R["elec.valid_from"]) }} was read from the price-monitoring website's copy of the ZERA-approved schedule.

## 5.2 Official statistics

ZIMSTAT's monthly releases were read from ZIMSTAT's own PDF files: the three CPIs, the FPL and TCPL ({{ month(R["pdl.first"]) }} to {{ month(R["pdl.last"]) }}), and provincial annual inflation for August 2026. The archive lacks the June 2026 CPI release and the June and July 2026 poverty lines, and the July and August 2026 releases give rates but not index levels. Where a level is missing but the annual rate is published, the level is derived from the level twelve months earlier; such months are marked in the figures, and nothing is interpolated. ZIMSTAT's September 2026 release appeared on about 24 September 2026, too late for the archive; its poverty lines, as reported in the press, are used only as a check.

## 5.3 Exchange rates

**Official rate, monthly.** For 2026 the RBZ's daily rates were read from an aggregator that republishes them ({{ n0(R["fx.official.n_days"]) }} days, {{ day(R["fx.official.first_date"]) }} to {{ day(R["fx.official.last_date"]) }}); the RBZ website blocks automated reading. For May 2024 to December 2025 the monthly average official rate comes from the World Bank's Global Economic Monitor (World Bank, 2026a). The World Bank records it in pre-ZiG currency units, so it is converted to ZiG by a single constant: the median ratio of the two series in the months where both exist ({{ num(R["fxm.k"], 1) }}; monthly ratios from {{ num(R["fxm.k_min"], 1) }} to {{ num(R["fxm.k_max"], 1) }}). Three checks confirm the result. The converted series averages {{ num(R["fxm.check_2025_mean"], 3) }} for 2025, against {{ num(R["fxm.check_2025_wdi"], 3) }} in the World Bank's annual official rate (World Bank, 2026b). It is also within {{ pp(R["fxm.check_sheets_max_abs_diff_pct"]) }} of each of {{ R["fxm.check_sheets_n"] }} RBZ rate sheets read directly from the Bank's website, including 15 August 2024 (Reserve Bank of Zimbabwe, 2024–2026; Appendix C). And the official figure printed on the price-monitoring website's archived rates pages (below) is within {{ pp(R["mkt.check.close_max_abs"]) }} of the converted series on {{ R["mkt.check.close_n"] }} of the {{ R["mkt.check.n"] }} dates before 2026; the exceptions, {{ day(R["mkt.check.far_first"]) }} to {{ day(R["mkt.check.far_last"]) }}, fall in the months around the devaluation, when the rate moved sharply within the month (Appendix Table C4).

**Rates people pay.** A price-monitoring website publishes a rates page with the maximum rate businesses may charge, an informal-market range, a cash rate and, currently, three supermarkets' till rates. The page shows only the current day, but the Internet Archive has kept copies of it. The platform's archive collector reads each copy and files its rates under the date the page itself prints, not the date the copy was taken. It found {{ R["mkt.n_archived"] }} dated copies, from {{ day(R["mkt.first"]) }} to {{ day(R["mkt.feb26.date"]) }}; with the live reading of {{ day(R["mkt.last"]) }}, these rates are observed on **{{ R["mkt.n_dates"] }} dates** across the study window (Appendix Table C4). The informal range appears from {{ day(R["mkt.informal_first"]) }}. Supermarket till rates appear only in the live reading, so they are observed on {{ day(R["fx.retailer.latest_date"]) }} only.

## 5.4 Food energy

Energy values come from the USDA's SR Legacy food-composition database (U.S. Department of Agriculture, 2019), using its own portion weights for goods sold by count or volume (for example, a large egg weighs 50 g). Two local foods have no entry and use stated substitutes: dried kapenta (dried salted cod) and soya chunks (soy protein concentrate). Appendix D gives the full list.

## 5.5 Data checks

The data were checked against their sources before use (Table 2). The checks also found that the platform's methodology notes describe outlier screens that are not applied to stored prices, so each analysis below applies its own screens.

{{ tab_audit() }}

Table: Table 2. Data checks and their treatment ({{ month(R["cpi.base"]) }} – September 2026).

*Source:* author's audit of the research database extract.

# 6. Methods

## 6.1 The official indices in one currency (H1)

To compare the ZWG and USD CPIs, the ZWG CPI is divided by the official monthly average rate, giving the price level of ZiG-priced goods in US dollars. All three series are set to 100 in {{ month(R["cpi.base"]) }}. If ZiG prices simply followed the official rate, the converted ZWG CPI would track the USD CPI.

## 6.2 Shelf prices against the USD CPI (H2)

The January 2025 list names generic items ("Cooking Oil, 2l") and the September 2026 shelf names branded products. A matching table (Appendix Table B2) links {{ R["usd.items_matched"] + R["usd.items_unmatched"] }} list items to current products of the same kind and pack size (within 2%). The January price is the median across supermarkets; the September price is the median across all matching current products. The overall change is the geometric mean of item changes (the Jevons formula), and its 95% interval comes from resampling items 2,000 times. As a check it is recomputed for items matched by at least three current products. The same list gives tuckshop prices, which allows a same-day comparison of tuckshops and supermarkets. The USD CPI is compared over January 2025 to August 2026, its latest month.

## 6.3 Exchange-rate premiums (H3)

For each rate, the premium is the rate divided by the official rate of the same day, minus one. The official rate is the RBZ mid rate in 2026 and, before 2026, the official figure printed on the same page, which is the only daily official rate held for those dates. The informal range is sometimes published upside down, with the "lowest" rate above the "highest" (as on {{ day(R["fx.retailer.latest_date"]) }}), so each day's pair is recoded as a lower and upper end.

## 6.4 Household baskets and the poverty line (H4)

The five baskets are the platform's published monthly baskets, used without change: survival (1–2 persons), small family (2–3), medium family (4–5), large family (6–12) and premium (4–5). Each lists items (for example, 2 × 10 kg of mealie-meal) and is priced by the platform's published rules. For each item, the product in the wanted pack is chosen; if there is none, the largest pack that makes up the quantity. Among products in that pack, the middle-priced one is taken. For the sensitivity checks, every item is repriced at the lower and upper quartile of comparable products. Appendix A lists the baskets.

A basket's cost per person depends on how many people it feeds, which varies. The main comparison therefore removes household size. It computes each basket's food energy (Section 5.4), its cost per 1,000 kcal and, from that, the monthly cost of 2,100 kcal a day, which is the FPL's own standard:

$$C_b = \frac{\text{food cost}_b}{\text{kcal}_b}\times 2{,}100 \times \frac{365}{12}.$$

$C_b$ is compared with the FPL converted to US dollars, first at the official rate and then at each rate people pay. As a floor, the same calculation is done for mealie-meal alone. Non-food items (soap, washing powder, toilet paper and toothpaste) are left out of $C_b$.

## 6.5 Pack size (H5)

For each product sold in two or more pack sizes (in kilograms or litres) at the same chain, the log of the unit price is regressed on the log of pack size with a separate intercept for each product:

$$\ln u_{ip} = \alpha_i + \beta \ln q_{ip} + \varepsilon_{ip}.$$

A pack ten times larger changes the unit price by $10^{\beta}-1$. The 95% interval comes from resampling whole products 2,000 times. A simpler check compares each product's smallest and largest pack.

## 6.6 Electricity and fuel

The monthly electricity bill applies each tariff band's price to the units in that band and adds the levy. Fuel prices are indexed to {{ month(R["cpi.base"]) }} and compared with the USD CPI.

## 6.7 Reproducibility

Every number in this paper is filled in automatically from the analysis output, so the text and results cannot disagree. Random resampling uses a fixed seed. Intervals are 95% percentile intervals.

# 7. Results

## 7.1 The official indices in one currency (RQ1, H1)

From {{ month(R["cpi.base"]) }} to {{ month(R["cpi.end"]) }} the ZWG CPI rose {{ pp(R["cpi.cpi_zwg.window_pct"]) }} and the official rate rose {{ pp(R["fxm.rate_window_pct"]) }} (more ZiG per dollar). Converted to US dollars, the ZWG CPI therefore rose only {{ pp(R["cpi.zwg_in_usd.window_pct"]) }}. Over the same months the USD CPI rose {{ pp(R["cpi.cpi_usd.window_pct"]) }}, and the weighted CPI {{ pp(R["cpi.cpi_weighted.window_pct"]) }} (Figure 1, Table 3).

The gap of {{ num(R["cpi.zwg_in_usd.gap_pp"], 1) }} percentage points opened in a single period. Between August and December 2024 the official rate rose {{ pp(R["fxm.aug24_to_dec24_pct"]) }} but ZiG prices rose only {{ pp(R["cpi.zwg.aug24_to_dec24_pct"]) }}, so ZiG prices fell {{ pp(-R["cpi.zwg_in_usd.aug24_to_dec24_pct"]) }} in dollar terms while the USD CPI rose {{ pp(R["cpi.usd.aug24_to_dec24_pct"]) }}. From December 2024 to {{ month(R["cpi.end"]) }} the two indices moved together: {{ pc(R["cpi.zwg_in_usd.dec24_to_aug26_pct"]) }} for the converted ZWG CPI and {{ pc(R["cpi.usd.dec24_to_aug26_pct"]) }} for the USD CPI. **H1 is not supported over the whole period, but it holds after the devaluation.** The simplest explanation is that, before September 2024, ZiG prices were already being set at a weaker exchange rate than the official one, so the devaluation moved the official rate towards the rate shops were already using. The till rates in Section 7.3 fit this explanation, but the data cannot prove it.

Most of the USD CPI's rise came in one month. In January 2025 it rose {{ pp(R["cpi.usd.jan25_mom"]) }} (food {{ pp(R["cpi.usd.jan25_food_mom"]) }}), and the ZWG CPI rose {{ pp(R["cpi.zwg.jan25_mom"]) }}, while the official rate moved only {{ pp((T("table_official_rate_monthly").set_index("month").at["2025-01", "rate"] / T("table_official_rate_monthly").set_index("month").at["2024-12", "rate"] - 1) * 100) }}. ZIMSTAT's release reports the rise without explaining it (ZIMSTAT, 2025b). Annual inflation in {{ month(R["cpi.cpi_zwg.yoy_last_month"]) }} was low in all three indices: {{ pp(R["cpi.cpi_zwg.yoy_last"]) }} (ZWG), {{ pp(R["cpi.cpi_usd.yoy_last"]) }} (USD) and {{ pp(R["cpi.cpi_weighted.yoy_last"]) }} (weighted). By province, annual inflation in August 2026 ranged from {{ pp(R["prov.cpi_zwg_provincial.min"]) }} to {{ pp(R["prov.cpi_zwg_provincial.max"]) }} in ZiG and from {{ pp(R["prov.cpi_usd_provincial.min"]) }} to {{ pp(R["prov.cpi_usd_provincial.max"]) }} in US dollars (ZIMSTAT, 2026b).

![](figures/fig1_cpi_in_one_currency.png){width=6.3in}

{{ tab_cpi_one_currency() }}

Table: Table 3. The official price indices in one currency ({{ month(R["cpi.base"]) }} = 100).

*Note:* "ZWG CPI in US$" is the ZWG CPI divided by the official monthly average rate. Index levels for July and August 2026 are derived from published annual rates. Sources: ZIMSTAT; World Bank; RBZ.

{{ tab_windows() }}

Table: Table 4. Changes in the official indices and the exchange rate over the periods discussed.

*Source:* author's calculations from ZIMSTAT releases and the official monthly rate series (Appendix C).

## 7.2 Supermarket prices against the USD CPI (RQ1, H2)

Of {{ R["usd.items_matched"] + R["usd.items_unmatched"] }} items on the January 2025 list, {{ R["usd.items_matched"] }} were matched on the September 2026 shelf ({{ n0(R["usd.sep2026_products_total"]) }} current products; Appendix Table B1). Their prices changed by **{{ pc(R["usd.jevons_pct"]) }}** on average (95% interval {{ ci(R["usd.jevons_ci"]) }}%). {{ R["usd.n_items_up"] }} items became dearer and {{ R["usd.n_items_down"] }} cheaper. Several staples fell: roller mealie-meal (10 kg, {{ item_chg("Mealie-meal (roller), 10 kg") }}), white rice (2 kg, {{ item_chg("Rice (white, long grain), 2 kg") }}), cooking oil (2 L, {{ item_chg("Cooking oil, 2 L") }}) and dried beans (500 g, {{ item_chg("Dried beans, 500 g") }}). Some items rose, including kapenta (500 g, {{ item_chg("Kapenta (matemba), 500 g") }}), margarine ({{ item_chg("Margarine, 500 g") }}) and toothpaste ({{ item_chg("Toothpaste, 100 ml") }}), though these rest on few products. Using only items with at least three current products gives {{ pc(R["usd.jevons_pct_min3"]) }}. Over January 2025 to August 2026 the USD CPI rose {{ pp(R["cpi.usd.jan25_to_aug26_pct"]) }}. **H2 is not supported**: supermarket essentials did not become dearer faster than the official US-dollar index, and the index's change lies inside the interval of the shelf estimate.

On the January 2025 list, tuckshops were cheaper than the supermarket median for {{ share(R["usd.tuck_cheaper_share"], 0) }} of {{ R["usd.tuck_items"] }} items, by {{ pp(-R["usd.tuck_vs_super_pct"]) }} on average (95% interval {{ pp(-R["usd.tuck_vs_super_ci"][1]) }} to {{ pp(-R["usd.tuck_vs_super_ci"][0]) }}). This comes from one column of one list, and quality cannot be checked, so it is only indicative.

## 7.3 The official rate and the rates people pay (RQ2, H3)

On {{ day(R["fx.retailer.latest_date"]) }} the official mid rate was {{ num(R["fx.official.last"], 4) }} ZiG per US dollar (Table 5, Figure 2b). The maximum rate businesses may charge was {{ pp(R["fx.interbank_max.premium_median_pct"]) }} higher. The three supermarkets' till rates were {{ pp(R["fx.retailer.picknpay.premium_median_pct"]) }} to {{ pp(R["fx.retailer.ok.premium_median_pct"]) }} higher, the informal market {{ pp(R["fx.informal_lower.premium_median_pct"]) }} to {{ pp(R["fx.informal_upper.premium_median_pct"]) }} higher, and US-dollar cash {{ pp(R["fx.cash.premium_median_pct"]) }} higher. A shopper paying in ZiG at a supermarket till paid {{ pp(R["fx.retailer.picknpay.premium_median_pct"], 0) }}–{{ pp(R["fx.retailer.ok.premium_median_pct"], 0) }} more for a dollar-priced good than the official rate implies.

The archived rates show that this gap was not a one-day event (Figure 2a; Appendix Table C4). On all {{ R["mkt.informal_n"] }} dates with an informal range, from {{ day(R["mkt.informal_first"]) }} to {{ day(R["mkt.last"]) }}, even the lower end of the range was above the official rate. The midpoint of the range stood {{ pp(R["mkt.pre_deval.informal_mid.min"], 0) }}–{{ pp(R["mkt.pre_deval.informal_mid.max"], 0) }} above the official rate before the devaluation of 27 September 2024, {{ pp(R["mkt.y2025.informal_mid.min"], 0) }}–{{ pp(R["mkt.y2025.informal_mid.max"], 0) }} above it on the {{ words(R["mkt.y2025.informal_mid.n"]) }} dates in 2025, and {{ pp(R["mkt.y2026.informal_mid.min"], 0) }}–{{ pp(R["mkt.y2026.informal_mid.max"], 0) }} above it in 2026; the premium on the collection date is the smallest in the record. US-dollar cash cost {{ num(R["mkt.cash_since_nov24.rate_min"], 0) }} ZiG on every date from November 2024, {{ pp(R["mkt.cash_since_nov24.min"], 0) }}–{{ pp(R["mkt.cash_since_nov24.max"], 0) }} above the official rate. The maximum business rate stood {{ pp(R["mkt.interbank_prem_pre26_min"]) }} above the official rate on every date before 2026 and {{ pp(R["mkt.interbank_prem_2026_min"]) }}–{{ pp(R["mkt.interbank_prem_2026_max"]) }} above it in 2026. Two irregularities are reported as published: in May 2024 the page gave a cash rate but no informal range, and on {{ words(R["mkt.cash_near_official_n"]) }} dates between {{ day(R["mkt.cash_near_official_first"]) }} and {{ day(R["mkt.cash_near_official_last"]) }} its cash rate was within {{ pp(R["mkt.cash_near_official_max_prem"]) }} of the official rate, at or below the lower end of the informal range.

**H3 is supported.** The informal rate was above the official rate on every date observed, and the till rates were above it on the one day they could be observed. How the till premium moved over time cannot be told from these data.

![](figures/fig2_exchange_rates.png){width=6.5in}

{{ tab_fx() }}

Table: Table 5. The official rate and the rates people pay, {{ day(R["fx.retailer.latest_date"]) }}.

*Note:* Differences are measured from the RBZ mid rate of the same day. Retailers are not named. Sources: RBZ daily rates (via an aggregator); a price-monitoring website's daily rates table.

## 7.4 The poverty lines in US dollars (RQ3)

In ZiG, the FPL rose from {{ zwg(R["pdl.fpl_first"]) }} per person in {{ month(R["pdl.first"]) }} to {{ zwg(R["pdl.fpl_last"]) }} in {{ month(R["pdl.last"]) }} ({{ pc(R["pdl.fpl_growth_pct"]) }}), faster than the ZWG CPI over the same months ({{ pc(R["pdl.cpi_zwg_growth_same_window_pct"]) }}). Converted at the official rate, the FPL rose from {{ usd(R["pdl.fpl_usd_first"]) }} to {{ usd(R["pdl.fpl_usd"]) }} ({{ pc(R["pdl.fpl_usd_growth_pct"]) }}), close to the USD CPI's rise over the same months ({{ pc(R["pdl.cpi_usd_growth_same_window_pct"]) }}). The TCPL rose from {{ usd(R["pdl.tcpl_usd_first"]) }} to {{ usd(R["pdl.tcpl_usd"]) }} (Figure 3; Appendix Table C3). In October 2024, just after the devaluation, the FPL was worth only {{ usd(R["pdl.fpl_usd_min"]) }} at the official rate: it had not yet caught up with the fall in the ZiG.

![](figures/fig3_poverty_lines_usd.png){width=6.3in}

The dollar value of the line depends on the exchange rate used (Table 6). The August 2026 FPL is {{ usd(R["basket.fpl_usd_official"]) }} at the official rate, but {{ usd(R["basket.fx.Supermarket till rate (median), 2026-09-28"]["fpl_usd"]) }} at the median supermarket till rate, {{ usd(R["basket.fx.Informal, upper end, 2026-09-28"]["fpl_usd"]) }} at the upper end of the informal range and {{ usd(R["basket.fx.Cash, 2026-09-28"]["fpl_usd"]) }} at the cash rate. For a household paid in ZiG and shopping at dollar-priced shelves, the lower figures are the relevant ones. The gap was wider in 2025: on the {{ words(R["mkt.y2025.informal_mid.n"]) }} archived dates that year, the FPL of the month was worth {{ usd(R["mkt.fpl.y2025.official_min"]) }}–{{ usd(R["mkt.fpl.y2025.official_max"]) }} at the official rate of the day but {{ usd(R["mkt.fpl.y2025.informal_min"]) }}–{{ usd(R["mkt.fpl.y2025.informal_max"]) }} at the midpoint of the informal range.

{{ tab_pdl_conv() }}

Table: Table 6. The August 2026 poverty lines (per person per month) in US dollars at different exchange rates.

*Source:* ZIMSTAT (FPL ZWG {{ num(R["basket.fpl_zwg"], 2) }}; TCPL ZWG {{ num(R["basket.tcpl_zwg"], 2) }}); rates as in Table 5.

## 7.5 What the Food Poverty Line buys (RQ3, H4)

Table 7 and Figure 4 compare the five baskets with the FPL. Bought as listed, the medium-family basket costs {{ usd(R["basket.medium-family.total_usd"]) }} a month ({{ usd(R["basket.medium-family.food_usd"]) }} food and {{ usd(R["basket.medium-family.nonfood_usd"]) }} non-food). Its food provides {{ n0(R["basket.medium-family.kcal_per_person_day_at_max"]) }}–{{ n0(R["basket.medium-family.kcal_per_person_day_at_min"]) }} kcal per person per day for five or four people, which is enough for {{ num(R["basket.medium-family.persons_fed_at_2100"], 1) }} people at 2,100 kcal. Mealie-meal supplies {{ share(R["basket.medium.kcal_share_mealie"], 0) }} of its energy; chicken is its most expensive item ({{ share(R["basket.medium.cost_share_top3"]["chicken"], 0) }} of the food cost).

Measured per 2,100 kcal a day, the medium-family basket's diet costs **{{ usd(R["basket.medium-family.energy_adjusted_food_usd_pp_month"]) }} per person per month** ({{ usd(R["basket.medium-family.energy_adjusted_p25"]) }}–{{ usd(R["basket.medium-family.energy_adjusted_p75"]) }} with cheaper or dearer products). That is {{ num(R["basket.medium-family.ratio_to_fpl_official"], 2) }} times the FPL at the official rate. The small-family, large-family and premium baskets give {{ num(R["basket.small-family.ratio_to_fpl_official"], 2) }}, {{ num(R["basket.large-family.ratio_to_fpl_official"], 2) }} and {{ num(R["basket.premium.ratio_to_fpl_official"], 2) }} times. The survival basket, mostly maize meal, oil, sugar and beans, gives {{ num(R["basket.survival.ratio_to_fpl_official"], 2) }}, and mealie-meal alone costs {{ usd(R["basket.floor.usd_per_person_month"]) }} a month for 2,100 kcal a day ({{ share(R["basket.floor.ratio_to_fpl_official"], 0) }} of the FPL). **H4 is supported for four of the five baskets.** The FPL buys enough calories only if they come mostly from maize meal, oil and sugar. At the rates people pay, the shortfall is larger: at the median till rate the FPL covers only {{ share(R["basket.fx.Supermarket till rate (median), 2026-09-28"]["fpl_usd"] / R["basket.medium-family.energy_adjusted_food_usd_pp_month"], 0) }} of the medium basket's cost of 2,100 kcal a day.

{{ tab_baskets() }}

Table: Table 7. Five household baskets against the Food Poverty Line, September 2026.

*Note:* "kcal per person-day" is for the largest and smallest household each basket is designed for. "Cost of 2,100 kcal a day" is the food cost per person for a month at the basket's food mix; the range reprices every item at the lower and upper quartile of comparable products. The FPL is ZWG {{ num(R["basket.fpl_zwg"], 2) }} at the RBZ August 2026 average rate ({{ num(R["basket.official_rate_month"], 4) }}), or {{ usd(R["basket.fpl_usd_official"]) }}. Sources: pooled supermarket shelf; USDA SR Legacy; ZIMSTAT; RBZ.

![](figures/fig4_baskets_vs_fpl.png){width=6.3in}

## 7.6 Pack size (RQ4, H5)

Across {{ n0(R["pack.products"]) }} products sold in two or more pack sizes, a pack twice as large costs {{ pp(-R["pack.doubling_pct"]) }} less per unit, and a pack ten times as large {{ pp(-R["pack.tenfold_pct"]) }} less (95% interval {{ pp(-R["pack.tenfold_ci"][1]) }}–{{ pp(-R["pack.tenfold_ci"][0]) }}; β = {{ neg(R["pack.beta"], 3) }}). For {{ share(R["pack.pair_share_small_dearer"], 0) }} of products the smallest pack costs more per unit than the largest, by a median of {{ pc(R["pack.pair_median_premium_pct"]) }} (Figure 5). **H5 is supported.** The discount is largest for personal-care goods and fresh produce and smallest for dairy and household goods (Table 8). Among staples, 10 kg of mealie-meal costs {{ staple("Mealie-meal", 10.0) }} more per kilogram than 50 kg, 2 kg of rice {{ staple("Rice", 2.0) }} more than 5 kg, and 1 kg of washing powder {{ staple("Washing powder", 1.0) }} more than 2 kg (Appendix Table B3). Cooking oil is an exception: the common 2 L bottle is cheaper per litre than the 5 L one.

![](figures/fig5_small_pack_premium.png){width=6.3in}

{{ tab_pack() }}

Table: Table 8. Quantity discounts by category, September 2026.

*Note:* β comes from the regression in Section 6.5; the interval from resampling products. Only categories with at least 15 products are shown. Source: three supermarket chains' online catalogues.

## 7.7 Electricity and fuel

The domestic electricity tariff rises in steps from {{ usd(R["elec.first_band_price"]) }} to {{ usd(R["elec.top_band_price"]) }} per kWh, plus a {{ num(R["elec.levy_pct"], 0) }}% levy (Table 9). A household using 100 kWh a month pays {{ usd(R["elec.bill.100"]) }}, one using 200 kWh {{ usd(R["elec.bill.200"]) }}, and one using 400 kWh {{ usd(R["elec.bill.400"]) }}. As with stepped tariffs elsewhere (Borenstein, 2012), small users pay less per unit; how the burden falls on poorer households depends on their use, which these data do not show.

{{ tab_elec() }}

Table: Table 9. Monthly domestic electricity bills under the tariff in force on {{ day(R["elec.valid_from"]) }}.

*Source:* ZERA-approved ZETDC domestic tariff in US dollars; author's calculations. Households are billed in ZiG at the prevailing rate.

Regulated fuel prices were stable until February 2026 (petrol {{ usd(R["fuel.Petrol.pre_mar26_min"]) }}–{{ usd(R["fuel.Petrol.pre_mar26_max"]) }} a litre). In March 2026 petrol rose from {{ usd(R["fuel.Petrol.feb26"]) }} to {{ usd(R["fuel.Petrol.mar26_peak"]) }} ({{ pc(R["fuel.Petrol.feb26_to_mar26_peak_pct"]) }}) and diesel from {{ usd(R["fuel.Diesel.feb26"]) }} to {{ usd(R["fuel.Diesel.mar26_peak"]) }} ({{ pc(R["fuel.Diesel.feb26_to_mar26_peak_pct"]) }}). On {{ day(R["fuel.last"]) }} they stood at {{ usd(R["fuel.Petrol.last"]) }} and {{ usd(R["fuel.Diesel.last"]) }}, against a {{ pp(R["fuel.cpi_usd_change_to_last_pct"]) }} rise in the USD CPI since {{ month(R["cpi.base"]) }} (Figure 6).

![](figures/fig6_fuel_vs_cpi.png){width=6.3in}

# 8. Robustness

Table 10 shows the main estimates under alternative choices. The converted ZWG CPI result depends on the constant used to convert the World Bank series. Using the lowest or highest monthly ratio instead of the median changes the rise from {{ pp(R["cpi.zwg_in_usd.window_pct"]) }} to between {{ pp(R["rob.zwg_in_usd_k_range"][0]) }} and {{ pp(R["rob.zwg_in_usd_k_range"][1]) }}, which is far below the USD CPI's {{ pp(R["cpi.cpi_usd.window_pct"]) }}. The shelf result holds when only items with three or more current products are used. The USD CPI comparison depends on the starting month: from December 2024 the USD CPI rises {{ pp(R["cpi.usd.dec24_to_aug26_pct"]) }} because of the January 2025 jump. January 2025 is used because the list was compiled in ZIMSTAT's January collection week. The pack-size estimate barely changes across chains and samples.

{{ tab_robust() }}

Table: Table 10. Robustness of the main estimates.

*Source:* author's calculations.

The basket result is the most sensitive, so Table 11 shows it for three price levels and seven exchange rates. The ratio of the medium basket's cost of 2,100 kcal a day to the FPL ranges from {{ num(R["basket.sens.ratio_min"], 2) }} to {{ num(R["basket.sens.ratio_max"], 2) }}; it never falls to 1. Using ZIMSTAT's September 2026 FPL (ZWG {{ num(R["basket.sens.sep2026.fpl_zwg"], 2) }}, as reported in the press) changes the line's dollar value by {{ pc(R["basket.sens.sep2026.change_vs_aug_pct"], 2) }}. The two substitute foods supply at most {{ share(R["basket.proxy_kcal_share_max"]) }} of any basket's energy, so their choice cannot change the result.

{{ tab_sens() }}

Table: Table 11. Medium-family basket: cost of 2,100 kcal a day divided by the FPL, by price level and exchange rate.

*Note:* Values above 1 mean the FPL does not cover the cost. Transaction rates are those of {{ day(R["fx.retailer.latest_date"]) }}.

# 9. Discussion

The official price indices do their job. Put in one currency, the ZWG and USD indices have moved together since December 2024, and supermarket prices of everyday items have not risen faster than the USD index. The large differences between the indices before then came from the devaluation, which moved the official exchange rate rather than prices. This contrasts with Argentina, where online prices showed that official inflation was understated (Cavallo, 2013); in Zimbabwe, where the comparison can be made like for like, no such gap appears.

The cost of living is nonetheless higher than the official figures suggest, for three reasons that lie outside the price indices.

The first is the exchange rate. Most shelves are priced in dollars, but many households are paid in ZiG. The informal market charged more ZiG per dollar than the official rate on every date observed since August 2024, by about a third through 2025, and on the one day with till rates supermarkets charged {{ pp(R["fx.retailer.picknpay.premium_median_pct"], 0) }}–{{ pp(R["fx.retailer.ok.premium_median_pct"], 0) }} more. Any ZiG amount, whether a wage, a grant or a poverty line, buys that much less than its official dollar value suggests.

The second is the poverty-line basket. At the official rate the FPL buys 2,100 kcal a day only if most of the calories come from maize meal. The family baskets, with bread, some meat, vegetables and dairy, cost more. This is a statement about the food mix and 2017 quantities behind the line, not about how ZIMSTAT prices it.

The third is pack size. Households that cannot buy in bulk pay a median {{ pp(R["pack.pair_median_premium_pct"], 0) }} more per unit. A price index follows each pack separately, so it never shows this cost. Tuckshops, which were cheaper than supermarkets on the one list that compares them, may offset part of it, as Beatty (2010) found for the UK; which effect dominates for a given household is a question for household survey data.

# 10. Limitations

The data do not cover every kind of shop. The current shelf comes from the online catalogues of three national supermarket chains, each with one price list for the whole chain, so its prices are the chains' national posted prices; whether every branch charges its chain's online price was not checked. Coverage across the chains is uneven: one chain supplies {{ share(R["shelf.share_chain_a_only"], 0) }} of products. Tuckshops, market traders and small independent shops, where many poorer households buy, are not on the shelf. Because the catalogues are national, almost no observations carry a place ({{ share(R["audit.share_with_location"]) }}), so regional price differences cannot be studied. The data show posted prices, not what households actually paid.

The informal, cash and maximum business rates are observed on {{ R["mkt.n_dates"] }} dates between {{ day(R["mkt.first"]) }} and {{ day(R["mkt.last"]) }}, not every day; the longest gap is {{ R["mkt.max_gap_days"] }} days ({{ day(R["mkt.max_gap_from"]) }} to {{ day(R["mkt.max_gap_to"]) }}). Supermarket till rates are observed on one day only. The archived rates were read from the Internet Archive by the platform's collector; the environment in which the data extracts were built could not reach the archive, so these rates are kept as a separate source file copied from the platform's published exchange-rate table. The monthly official rate for May 2024 to December 2025 comes from a World Bank series converted by a single constant; it matches the annual official rate for 2025, four RBZ rate sheets and, outside the months around the devaluation, the monitoring website's own official figures closely, but it is not the RBZ's daily series.

The January 2025 comparison rests on one price list and a hand-built matching table. The baskets are practical shopping lists, not nutritionally complete diets, and the calorie adjustment addresses energy only, not protein or vitamins. Rent is excluded because the platform holds too few rental listings, and transport, school fees and health costs are outside the baskets.

The author built the platform that collected the data. To limit the risk this creates, the data checks are reported in full (Table 2), the platform's baskets and pricing rules are used without change, hypotheses that failed are reported, and the code and data are kept for inspection.

# 11. Implications

**For ZIMSTAT.** Publishing indices in each currency suits a two-currency economy. Three additions would make the figures more useful as measures of living costs: publishing the poverty lines in US dollars as well as ZiG, with the rate used; publishing the items and quantities in the poverty-line basket; and explaining large one-month changes, such as the {{ pp(R["cpi.usd.jan25_mom"]) }} rise in the USD CPI in January 2025, in the release that reports them.

**For policy.** Wages, grants and thresholds set in ZiG and adjusted by the ZWG CPI hold their value at the official rate, not at the rates people pay. Where the gap is large, setting or checking them in US dollars, or at an observed till rate, would protect households better. Measures that help poorer households buy in bulk, such as group buying or stable packaging of staples, can matter as much as price changes of the same size.

**For research.** Online and archived prices are a practical check on official statistics in a two-currency economy, if they are audited and their currency and exchange rate stated. The most useful next steps are a daily record of till, informal and cash rates, fuller price coverage of the second and third chains and of informal traders, and household data on where and in what pack sizes poorer households buy.

# 12. Conclusion

This study asked whether Zimbabwe's official numbers (inflation, the exchange rate and the poverty lines) show what it really costs to live in Zimbabwe between May 2024 and September 2026. The answer is: **they measure prices well, but they understate the cost of living.**

**What the official figures get right.**

1. **ZiG inflation is mostly the fall of the ZiG.** ZiG prices roughly doubled ({{ pc(R["cpi.cpi_zwg.window_pct"], 0) }}) because a dollar came to cost roughly twice as many ZiG: the official rate went from {{ num(R["fxm.first"], 2) }} to {{ num(R["basket.official_rate_month"], 2) }}. Measured in dollars, ZiG prices rose only {{ pp(R["cpi.zwg_in_usd.window_pct"]) }}.
2. **US-dollar inflation matches shelf prices.** Thirty everyday supermarket items did not become dearer faster than ZIMSTAT's US-dollar index. {{ R["usd.n_items_down"] }} of the {{ R["usd.items_matched"] }} became cheaper; for example, 10 kg of mealie-meal fell {{ pp(-(float(T("table5_usd_items_jan2025_sep2026").set_index("item").at["Mealie-meal (roller), 10 kg", "pct_change"])), 0) }} and 2 L of cooking oil {{ pp(-(float(T("table5_usd_items_jan2025_sep2026").set_index("item").at["Cooking oil, 2 L", "pct_change"])), 0) }}.

**Where the official figures fall short.**

3. **The official exchange rate is not the rate people pay.** On 28 September 2026 the official rate was {{ num(R["fx.official.last"], 2) }} ZiG per US dollar. Supermarkets charged {{ num(R["fx.retailer.latest_min"], 0) }}–{{ num(R["fx.retailer.latest_max"], 0) }} ZiG at the till, and US-dollar cash cost {{ num(R["fx.cash.rate_median"], 0) }} ZiG. Someone paid in ZiG therefore pays {{ pp(R["fx.retailer.picknpay.premium_median_pct"], 0) }}–{{ pp(R["fx.retailer.ok.premium_median_pct"], 0) }} more for the same dollar-priced goods in a supermarket. This is not a one-day gap: on every date observed since August 2024 the informal market charged more than the official rate, about a third more through 2025, and US-dollar cash has cost {{ num(R["mkt.cash_since_nov24.rate_min"], 0) }} ZiG since November 2024.
4. **The Food Poverty Line does not cover the cost of the observed family-basket diet.** The August 2026 FPL is {{ zwg(R["basket.fpl_zwg"]) }} per person per month: {{ usd(R["basket.fpl_usd_official"]) }} at the official rate, but only {{ usd(R["basket.fx.Supermarket till rate (median), 2026-09-28"]["fpl_usd"]) }} at a supermarket till rate. Eating 2,100 calories a day from an ordinary family basket costs {{ usd(R["basket.medium-family.energy_adjusted_food_usd_pp_month"]) }} per person per month. The FPL therefore covers about {{ share(R["basket.fpl_usd_official"] / R["basket.medium-family.energy_adjusted_food_usd_pp_month"], 0) }} of that cost at the official rate and about {{ share(R["basket.fx.Supermarket till rate (median), 2026-09-28"]["fpl_usd"] / R["basket.medium-family.energy_adjusted_food_usd_pp_month"], 0) }} at a till rate. Only a diet made mostly of mealie-meal, oil and sugar fits within it.
5. **Buying small costs more.** A small pack costs a median {{ pp(R["pack.pair_median_premium_pct"], 0) }} more per kilogram or litre than a large pack of the same product, and a pack ten times bigger is about {{ pp(-R["pack.tenfold_pct"], 0) }} cheaper per unit. Households that cannot afford to buy in bulk pay this premium, and inflation figures do not show it.

Taken together, the findings show that Zimbabwe’s official inflation figures are not necessarily wrong; they answer a narrower question than the one households face. The official indices broadly track price movements within their stated currencies, but they do not fully capture the cost of living for households paid in ZiG and shopping at dollar-priced outlets. That cost also depends on the exchange rate applied at the till, whether the poverty line can purchase an adequate food basket, and the higher unit prices often paid for smaller packs. The central conclusion is therefore that inflation alone is insufficient to assess changes in household living standards. A more informative assessment would report the poverty lines in both ZiG and US dollars, disclose the quantities in the reference basket, and evaluate household support against the prices and exchange rates people actually encounter. These additions would complement—not replace—the official statistics and make their implications for living standards clearer.

**What this means.** For a household paid in ZiG and shopping at dollar-priced shelves, the real cost of living is higher than the official figures suggest. The reason is not that inflation is measured wrongly. It is the exchange rate people pay, the diet the poverty line assumes and the pack sizes they can afford. ZIMSTAT's figures would reflect living costs better if the poverty lines were also published in US dollars and their basket were made public. Wages, grants and poverty thresholds set in ZiG should be checked against the rates people actually pay, not only the official rate.

# Declarations

**Funding.** This research received no external funding.

**Declaration of conflicting interests.** <!-- IDENTIFYING -->The author designed, built and operates ZiMINDEX, the public price-information platform whose data-collection software and database were used to assemble the price data analysed in this study. The platform served only as research infrastructure: the paper does not evaluate or promote it, every correction made to its data is reported, and the code and data needed to reproduce the results are public (see Data and code availability). The author declares no other conflicts of interest.<!-- /IDENTIFYING -->

**Acknowledgements.** None.

**Data and code availability.** The analysis code (data export, cleaning, analysis and manuscript build), the extracted datasets, the exchange-rate series and checks, the energy table, and every table and figure are published at https://research.zimindex.africa, where each file can be viewed or downloaded and the whole set downloaded as one archive. Running `scripts/energy.py` and `scripts/analysis.py` on the extracts reproduces every number in the paper; the random seed is fixed. The prices were collected from publicly accessible sources. ZIMSTAT releases, the World Bank series, RBZ rate sheets and the USDA SR Legacy database are public.

# References

Agénor, P.-R. (1992). *Parallel currency markets in developing countries: Theory, evidence, and policy implications* (Essays in International Finance No. 188). International Finance Section, Princeton University.

Beatty, T. K. M. (2010). Do the poor pay more for food? Evidence from the United Kingdom. *American Journal of Agricultural Economics, 92*(3), 608–621. https://doi.org/10.1093/ajae/aaq020

Borenstein, S. (2012). The redistributional impact of nonlinear electricity pricing. *American Economic Journal: Economic Policy, 4*(3), 56–90. https://doi.org/10.1257/pol.4.3.56

Boskin, M. J., Dulberger, E. R., Gordon, R. J., Griliches, Z., & Jorgenson, D. W. (1998). Consumer prices, the Consumer Price Index, and the cost of living. *Journal of Economic Perspectives, 12*(1), 3–26. https://doi.org/10.1257/jep.12.1.3

Calvo, G. A., & Végh, C. A. (1992). *Currency substitution in developing countries: An introduction* (IMF Working Paper 92/40). International Monetary Fund. https://doi.org/10.5089/9781451845884.001

Cavallo, A. (2013). Online and official price indexes: Measuring Argentina's inflation. *Journal of Monetary Economics, 60*(2), 152–165. https://doi.org/10.1016/j.jmoneco.2012.10.002

Cavallo, A., & Rigobon, R. (2016). The Billion Prices Project: Using online prices for measurement and research. *Journal of Economic Perspectives, 30*(2), 151–178. https://doi.org/10.1257/jep.30.2.151

Deaton, A., & Dupriez, O. (2011). Purchasing power parity exchange rates for the global poor. *American Economic Journal: Applied Economics, 3*(2), 137–166. https://doi.org/10.1257/app.3.2.137

Diewert, W. E. (1998). Index number issues in the Consumer Price Index. *Journal of Economic Perspectives, 12*(1), 47–58. https://doi.org/10.1257/jep.12.1.47

Griffith, R., Leibtag, E., Leicester, A., & Nevo, A. (2009). Consumer shopping behavior: How much do consumers save? *Journal of Economic Perspectives, 23*(2), 99–120. https://doi.org/10.1257/jep.23.2.99

IMF, ILO, Eurostat, OECD, UNECE, & World Bank. (2020). *Consumer price index manual: Concepts and methods*. International Monetary Fund.

International Trade Administration. (2026). *Zimbabwe – market overview* (Country Commercial Guide; last updated 26 March 2026). U.S. Department of Commerce. https://www.trade.gov/country-commercial-guides/zimbabwe-market-overview

Jaravel, X. (2021). Inflation inequality: Measurement, causes, and policy implications. *Annual Review of Economics, 13*, 599–629. https://doi.org/10.1146/annurev-economics-091520-082042

Kaplan, G., & Schulhofer-Wohl, S. (2017). Inflation at the household level. *Journal of Monetary Economics, 91*, 19–38.

Kiguel, M., & O'Connell, S. A. (1995). Parallel exchange rates in developing countries. *World Bank Research Observer, 10*(1), 21–52.

Mendoza, R. U. (2011). Why do the poor pay more? Exploring the poverty penalty concept. *Journal of International Development, 23*(1), 1–28. https://doi.org/10.1002/jid.1504

Noko, J. (2011). Dollarization: The case of Zimbabwe. *Cato Journal, 31*(2), 339–365.

Orhun, A. Y., & Palazzolo, M. (2019). Frugality is hard to afford. *Journal of Marketing Research, 56*(1), 1–17. https://doi.org/10.1177/0022243718821660

Ravallion, M. (1998). *Poverty lines in theory and practice* (Living Standards Measurement Study Working Paper No. 133). World Bank.

Reinhart, C. M., Rogoff, K. S., & Savastano, M. A. (2003). *Addicted to dollars* (NBER Working Paper No. 10015). National Bureau of Economic Research. https://doi.org/10.3386/w10015

Reserve Bank of Zimbabwe. (2024). *2024 Monetary policy statement* (5 April 2024). https://www.rbz.co.zw/documents/mps/2024_Monetary_Policy_Statement.pdf

Reserve Bank of Zimbabwe. (2024–2026). *Daily exchange rates* [rate sheets, various dates]. https://www.rbz.co.zw/documents/Exchange_Rates/ (sheets listed in Appendix Table C2).

U.S. Department of Agriculture, Agricultural Research Service. (2019). *FoodData Central: SR Legacy* (April 2018 release). https://fdc.nal.usda.gov

World Bank. (2026a). *Global economic monitor: Official exchange rate, LCU per US$, period average (DPANUSSPB), Zimbabwe, monthly*. Retrieved 28 September 2026, from https://api.worldbank.org

World Bank. (2026b). *World development indicators: Official exchange rate, LCU per US$, period average (PA.NUS.FCRF), Zimbabwe*. Retrieved 28 September 2026, from https://data.worldbank.org

ZIMSTAT. (2024). *USD consumer price index, May 2024 (June 2022 = 100)*. Zimbabwe National Statistics Agency.

ZIMSTAT. (2025a). *ZWG consumer price index, June 2025 (April 2024 = 100)*. Zimbabwe National Statistics Agency.

ZIMSTAT. (2025b). *USD consumer price index, January 2025 (June 2022 = 100)*. Zimbabwe National Statistics Agency.

ZIMSTAT. (2026a). *Poverty datum lines, May 2026*. Zimbabwe National Statistics Agency.

ZIMSTAT. (2026b). *Prices statistics, August 2026* [presentation]. Zimbabwe National Statistics Agency.

# Appendix A. The household baskets

{{ tab_basket_summary() }}

Table: Table A1. Basket contents: items and quantities per month.

{{ tab_basket_lines() }}

Table: Table A2. The medium-family basket (4–5 persons), as priced in September 2026.

*Note:* "Comparable products" counts products of the same kind in the same pack; their lower and upper quartile prices give the ranges in Tables 7 and 11. Energy per line from Appendix Table D1.

# Appendix B. Matching January 2025 prices to September 2026

{{ tab_usd_items() }}

Table: Table B1. Matched items, January 2025 list and September 2026 shelf (US dollars).

{{ tab_concordance() }}

Table: Table B2. Matching rules: case-insensitive patterns on product names, with ¦ separating alternatives and \\b marking a word boundary; the pack must match within 2%.

{{ tab_staples() }}

Table: Table B3. Staples across brands: median unit price by pack size, September 2026.

# Appendix C. Exchange-rate and poverty-line series

{{ tab_rate_monthly() }}

Table: Table C1. Official ZiG rate, monthly average.

{{ tab_fx_checks() }}

Table: Table C2. Checks of the monthly series against RBZ rate sheets read from the Bank's website (single-day rates against monthly averages).

{{ tab_pdl_monthly() }}

Table: Table C3. ZIMSTAT poverty lines per person per month, in ZiG and in US dollars at the official monthly rate.

{{ tab_market_history() }}

Table: Table C4. The rates people pay, as printed on the price-monitoring website's rates page on each archived date and on the collection date (ZiG per US dollar).

*Note:* Official: the page's own official figure before 2026, the RBZ mid rate in 2026. Informal: lower and upper end of the published range. Differences are measured from the official rate of the same day.

# Appendix D. Food energy values

{{ tab_energy() }}

Table: Table D1. Energy values used for basket foods (USDA FoodData Central, SR Legacy).
