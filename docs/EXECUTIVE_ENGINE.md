# Shared executive engine

`mobile/src/executive-engine.js` is a pure browser-compatible ES module for normalized statement rows. It can be imported by the existing Vite application (which serves Android and Windows); the existing Pages application can import the same source directly from a module script. This change does not alter the installed application, the storage schema, UI, signing, releases, or workflows.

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
