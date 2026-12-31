# Explaining DataGuard AI in an interview

## A short walkthrough

Import datasets/demo.csv. Open row 2 and show the evidence for 3 × 50 versus a recorded total of 155. A discount or tax could explain the difference. The application proposes 150 and leaves the source alone. Approve the change, compare both exports, then undo it. The weighted score moves by one point because one out of ten rows carried a ten-point arithmetic penalty. The score measures observable quality and cannot certify real-world truth.

## Why combine rules, statistics and models?

An explicit range or mapping can establish a violation of the configured policy. An inferred relationship is weaker. A rare transaction may be legitimate. Each finding identifies its evidence and certainty, and only explicit approval mutates the working copy.

| Method | What it measures | Main failure mode |
| --- | --- | --- |
| Z-score | Distance from the mean in standard deviations, absolute threshold 3 | Extreme observations shift the mean and spread |
| IQR | Values beyond Q1 or Q3 by 1.5 times the central spread | Many tied or skewed values |
| Modified Z | Median displacement scaled by 0.67449 / MAD, absolute threshold 3.5 | Undefined for zero MAD, so skip |
| Residual | Departure from a strong pairwise linear relationship | Correlation can be incidental |
| Isolation Forest | How quickly randomized partitions isolate a point | Small rare groups can be legitimate |
| LOF | Relative density in local neighborhoods | Sensitive to scale, neighborhood size and novelty-mode scoring of training points |
| DBSCAN | Distance from fitted dense core points beyond an estimated radius | One global radius can miss variable-density groups |
| Autoencoder | Mean squared reconstruction loss through a bottleneck | Overfitting or enough capacity to reconstruct anomalies |
| Random Forest | Votes learned from labeled spikes in the offline experiment | Synthetic examples may not represent real errors |

For an upload the system takes up to 24 numeric features with at least four distinct values and at most 20% missing. It scores complete rows. It needs two features and 80 distinct rows, or 120 with deep enabled. It uses a fixed-seed sample of at most 2,400 distinct rows, then fits scaling on the training 75%. Isolation Forest, LOF and the autoencoder use the 97.5th percentile of validation scores. DBSCAN uses the training 90th percentile of five-neighbor distances including self. Two votes produce a multivariate review item. This heuristic does not estimate an error probability.

The CPU network maps d inputs to 2d hidden units with a minimum of four, a bottleneck of max(1, floor(d/2)), a symmetric hidden layer and d outputs. Adam minimizes reconstruction MSE for up to 80 epochs, keeping the lowest validation loss. The validation partition also sets the anomaly threshold. Uploaded data may already contain errors. Diagnostics include training points, so reported flag counts are descriptive.

## How do you evaluate it honestly?

Follow evaluation/README.md and inspect the confusion matrices. The benchmark uses separate original rows before injecting errors. The holdout has eight synthetic positives. LOF, the autoencoder and the vote tied. The supervised forest missed all positives at its fixed threshold. A larger externally labeled dataset and multiple seeds are needed before claiming generalization. SHAP explains the offline forest's score, including scores below threshold. A feature with high SHAP impact can still be a misleading predictor. The online largest standardized deviation is context, not causal attribution.

## How are missing values handled?

Keep the option of leaving missing values. Compare mean and median by masking part of the observed column. With enough supporting features and at most 1,500 rows, also compare scaled KNN, iterative imputation and Ridge. Interpolate only on an equally spaced ordered ISO time axis, inside observed bounds. Majority mode is a categorical estimate. Rank numeric candidates by masked MAE and show RMSE and mask count. An artificial mask may differ from systematic missingness. Refit preprocessing inside each fold of any downstream experiment.

## What prevents leakage?

The readiness comparison groups equal feature vectors from either revision, splits groups, infers feature roles on training data and fits preprocessing on that partition. It compares the same surviving row IDs. A target edit or accepted estimated value suppresses the comparison. Human decisions, time order, entity keys and features derived from a target can still leak information. The screen is a diagnostic. Production validation needs domain-specific groups and, when applicable, time-based splits.

## What keeps edits safe?

A sparse overlay preserves originals. An expected version and owner are part of the SQL update predicate. A stale update returns 409. The audit event is written in the same transaction. Bulk updates fail as a unit. An explicit merge keeps the earlier record and copies only nonempty values into blank fields. Conflicting values in the removed row are preserved in audit history. Undo and redo keep at most 20 prior overlays. Restore resets settings and decisions as well as values. Dismissal hides a finding without improving quality.

## Where does this design stop scaling?

V1 analysis is synchronous and keeps a bounded table in memory. V2 adds a database queue, per-owner limits and a local polling worker. Large installations should consider isolated workers, resumable imports, content-addressed artifacts and version-keyed caches. Do not increase row limits without measuring memory and worst-case density behavior.

## How would you explain the four 2.0 decisions?

**Why an index for relationships?** Build a dictionary from typed key tuples to stable row IDs. Probe each child key once. Expected work is linear in the two row counts for one exact link. Repeated keys can imply many-to-many cardinality. Counting matches without expanding every pair avoids inflated sums. A fuzzy block compares up to 32 candidates and can miss matches when the first character changes. Ask the reviewer to confirm the link.

**Why a database queue?** It runs offline, reuses the existing transaction boundary and retains results after restarts. Claim a queued job atomically, release locks before computation and recheck revisions before publishing. A worker crash leaves an expiring lease. Retries have new IDs. Explicit approval creates one new dataset even if two requests race. The trade-off is cooperative cancellation and shared process memory.

**How can a model explain an alert?** Replace one standardized feature by its training mean and measure the change in the fitted detector's score. Correlated features make that intervention approximate. For an autoencoder the feature contributions sum to reconstruction MSE. Explain the result as evidence, never as a calibrated probability. The hybrid caught 36 of 40 injected spikes but only 4 of 40 plausible donor substitutions. This is why domain checks and human review matter.

**How does a question become a number?** Parse a supported phrase, resolve identifiers against the pinned schema and validate a typed plan. Compute with local functions. For North, three observed revenues of 10, 50 and 60 yield 40. Display the executed plan, exclusions, chart fields and dataset revision. Reject ambiguity instead of guessing a join or executing generated SQL.
