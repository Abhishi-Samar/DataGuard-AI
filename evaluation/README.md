# Reading the benchmark

Run python -m training.benchmark from the root with backend on PYTHONPATH. The held-out set has only 36 rows and eight synthetic positives. Split original unique records before fitting the scaler or injecting independent random spikes. Use 106 rows for fitting and 36 clean validation rows for threshold selection and neural model selection. The forest receives synthetic labels on the training partition. No threshold is optimized on test labels.

| Detector | TP | FP | Missed | F1 |
| --- | ---: | ---: | ---: | ---: |
| Z-score | 8 | 2 | 0 | .889 |
| IQR | 8 | 2 | 0 | .889 |
| MAD | 5 | 4 | 3 | .588 |
| Isolation Forest | 2 | 3 | 6 | .308 |
| LOF | 8 | 1 | 0 | .941 |
| DBSCAN | 7 | 1 | 1 | .875 |
| Autoencoder | 8 | 1 | 0 | .941 |
| Random Forest | 0 | 0 | 8 | 0 |
| Two or more votes | 8 | 1 | 0 | .941 |

Inspect wine.json for the confusion matrices in true-negative, false-positive, false-negative, true-positive order, precision, recall, PR curve area, average precision, ROC-AUC and batch timings. Timings vary by host. The voting time includes constituent inference. At 0.5 the supervised detector missed all positives. SHAP describes its fitted positive-class scores even when the decision rule fails. Do not deploy it as a general error classifier. One additional error on this small sample changes conclusions. The autoencoder ties LOF here. This experiment cannot establish performance on real errors.

The alcohol imputation comparison masks 21 known development values. KNN scored MAE 0.534 and RMSE 0.711. These values rank candidates for this experiment only. Tune against the missingness pattern and costs of the actual task.
