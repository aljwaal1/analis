# Shared executive engine

`mobile/src/executive-engine.js` is a pure browser-compatible ES module for normalized statement rows. It can be imported by the existing Vite application (which serves Android and Windows); the existing Pages application can import the same source directly from a module script. The report shares this engine in the Android and Windows interface; existing storage, signing, and publication rules are unchanged.

## Use

```js
analyzePeriod(rows, '2026-11', { currency: 'SAR' })
comparePeriods(rows, '2026-11', '2026-10', { currency: 'SAR' })
```

* `status` distinguishes no data from mixed currency; missing or conflicting measures use `null`, never a manufactured zero. A currency selector is an exact filter, not conversion. Wholly unspecified currency is distinguishable from a known currency. For legacy records the importer might already have assigned a default currency, so it cannot be recovered from the normalized rows.
* Reported totals have priority over breakdowns. The company total wins over scoped totals; multiple orthogonal minimum-depth scopes are ambiguous. Within a selected partition identical normalized rows are treated as repeated statement rows; conflicting rows with the same line and scope are not summed. This engine is intended for statement aggregates, not raw transactions where identical rows could both be valid. No inferred total assets, total liabilities or reported cash-flow category is fabricated when missing. Income profit derived from classified values is labeled as such.
* Gross/operating income require explicitly known constituents or a reported subtotal. Quick ratio uses identified cash and receivables, excluding unknown short-term investments, and should be labeled accordingly. No ROA/ROE/turnover ratios that would substitute closing balances for unavailable opening balances.
* Cash flows use the reported category total or identified category details (the imported sign is authoritative). FCF is operating cash minus explicit capital expenditure, not operating cash plus all investment flows. Cash-to-profit is unavailable for nonpositive profit.
* Missing budgets cannot be identified from legacy `0` amounts. For new imports set `budgetProvided: true` on explicitly supplied numeric values including zero. Favorability uses the nature of the measure: higher is favorable for revenues, lower for expenses; not a substitute for operational context.
* Largest-customer share and top five use aggregation against company revenue, not the subset with customer identifiers. Coverage is exposed and signed/overallocated data is not classified as concentration. Matched account drivers exclude unmatched lines instead of assuming zero and do not claim they explain every change. Standard month, quarter, and year keys are comparable only with their immediate predecessor. Missing or nonpositive bases cannot produce growth percentages.
* Four rule-based risk signals are diagnostic screening heuristics, not credit ratings. Forecasting, full ratio history, composite health score, external exchange rates, native packaging and UI integration are deliberately outside this module.

Run: `node --test test/executive-engine.test.js`.

## Report data and diagnostic coverage

`buildExecutiveReport(rows, currentPeriod, previousPeriod, { company, currency })` returns a deterministic, JSON-serializable model for print, PDF and dashboards. It includes the selected report scope, the three statement summaries, common-size percentages (income / revenue and balance / assets), previous common-size percentages, percentage-point changes, ratio units, horizontal comparisons and matched drivers, budget, dimensions, concentration, expenses, risk signals, and suggested follow-up actions. These are analysis summaries, not auditor-certified statements. Currency stays the original exact filter. The report does not invent a company name, timestamp, exchange rate, or prior period. The model is not a PDF file; a client must lay out and print it.

`healthCoverage.available / healthCoverage.total` measures how many diagnostic rules have usable observations, not financial health. The four rules look for negative working capital, a net loss, negative operating cash and nonpositive equity on a reconciled statement. Each reports its raw signed observations in the documented order, plus a rule identifier and a status: `observed` (computable without a flag), `flagged` (computable and triggered), or `unavailable`. An observed rule is not a positive rating. Capital is unavailable with conflicting or unbalanced figures. Numeric `score` is always `null`: missing inputs or the absence of a validated sector-specific benchmark make a cross-industry score misleading. No ranking or weights are inferred.

Equivalent reported aliases for a single measure are not added within a scope; conflicting aliases make that measure unavailable. The imported signs for net profit/loss, equity, debt and operating cash are preserved. Cash/profit and debt/equity ratios remain unavailable when the denominators are nonpositive.


## Report preview and export

The Reports tab accepts a company name and currency scope, uses the global period, and previews the same data used in the TXT and print views. It disables report export when the scope cannot be resolved. The report shows statements, ratios, horizontal/common-size analysis, budget, comparisons, and screening recommendations. The print stylesheet expands tables and avoids clipped scroll areas on A4. PDF relies on the host print support; OS-level printing must be verified separately on Android and Windows. No financial records are sent to a service.
