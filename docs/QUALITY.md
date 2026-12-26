# Quality calculation

Use the same weights and rules for both versions. Each dimension begins at 100. Subtract 100 times the fraction of affected units. Deduplicate within a dimension so several failures for one unit count once. Weighted points lost equal the deficit multiplied by the dimension weight divided by the sum of the weights. The total is 100 minus all weighted losses.

| Dimension | Default weight | Affected unit |
| --- | ---: | --- |
| Completeness | 25 | Blank or null cell |
| Validity | 20 | Cell with a mixed inferred type or configured rule violation |
| Consistency | 15 | Cell with outer whitespace or inconsistent label casing |
| Uniqueness | 15 | Exact repeat row after its first occurrence |
| Accuracy proxy | 10 | Row with a product discrepancy |
| Integrity | 15 | Row with a conflicting ID, chronology or supplied mapping |

Cell denominators use rows times columns. Row denominators use the active row count. A second distinct issue in the same unit has zero incremental effect in that dimension. Rejected findings remain in observable quality. Statistical anomalies, city majorities, near duplicates and model flags do not reduce it. An inferred constraint can be wrong. A dimension with no applicable checks has no measured penalty, which is not evidence of real-world correctness.

The demo starts at 95.45. One blank among 100 cells costs 0.25 points. Two case variants cost 0.30, a duplicate costs 1.50, a product discrepancy costs 1.00 and reversed dates cost 1.50. Approving just the product raises the score to 96.45. To override weights, send settings with the desired nonnegative weights, each at most 100, and at least one positive weight. Omitted weights keep defaults.
