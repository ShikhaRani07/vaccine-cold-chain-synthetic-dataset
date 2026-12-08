# Synthetic Vaccine Cold-Chain Dataset

A synthetic hourly temperature/humidity dataset for vaccine batches, generated for the
evaluation of a privacy-preserving healthcare supply chain system (Groth16 zero-knowledge
proofs, `ColdChain` circuit). **No real shipment, patient or manufacturer data is included.**

## Contents

| Path | Description |
|---|---|
| `data/vaccine_coldchain_dataset.csv` | The dataset used in the paper (reference copy) |
| `generator/generate_vaccine_coldchain_dataset.js` | Node.js generator (no dependencies) |
| `SHA256SUMS.txt` | Checksums of the CSV and the generator |

## Size

| Item | Value |
|---|---|
| Records (rows, header excluded) | 14,400 |
| Batches | 60 (240 hourly records each = 10 days) |
| Vaccine profiles | 6 (10 batches per profile, 2,400 records per profile) |
| Columns | 22 |
| File size | 3,536,585 bytes |
| SHA-256 | `4cff8233ca28aa945cdc689899478b6bb5dd13940178d14dd856e0ca5bdb925d` |

Verify with `sha256sum -c SHA256SUMS.txt` (Linux/macOS/Git Bash) or
`Get-FileHash data\vaccine_coldchain_dataset.csv -Algorithm SHA256` (PowerShell).

## Vaccine profiles

| Vaccine | Storage class | Regulatory temperature range |
|---|---|---|
| CoviShield (ChAdOx1, viral vector) | REFRIGERATED | 2.0 to 8.0 °C |
| Pentavalent DTP-HepB-Hib | REFRIGERATED | 2.0 to 8.0 °C |
| MMR (live-attenuated) | REFRIGERATED | 2.0 to 8.0 °C |
| OPV (oral polio, live) | FROZEN | -25.0 to -15.0 °C |
| Moderna COVID-19 (mRNA-1273) | FROZEN | -50.0 to -15.0 °C |
| Pfizer-BioNTech COVID-19 (BNT162b2) | ULTRA_COLD | -90.0 to -60.0 °C |

The thresholds are taken from the WHO PQS E006 cold-chain specification and the CDC
Vaccine Storage and Handling Toolkit (2023). The readings themselves are simulated.

## Columns

| Column | Description |
|---|---|
| `batch_id` | Synthetic batch identifier (`VAX_0001` ...) |
| `timestamp` | Hourly timestamp (ISO 8601, UTC) |
| `route` | Simulated manufacturer-to-hospital route |
| `vaccine_name`, `storage_class` | Vaccine profile (see table above) |
| `temp_mean`, `temp_min`, `temp_max`, `temp_std` | Hourly temperature aggregate (°C) over 6 simulated sub-hour readings |
| `frac_temp_out_of_range` | Fraction of the hour's readings outside the regulatory range |
| `hum_mean`, `hum_std` | Hourly relative-humidity aggregate (%) |
| `door_count`, `light_mean_abs`, `accel_rms`, `handling_stress` | Simulated handling telemetry |
| `Health_Index` | Composite score between 0 and 1 |
| `reg_temp_min_x10`, `reg_temp_max_x10` | Regulatory temperature bounds in tenths of a degree (integer) |
| `reg_humid_max_pct` | Regulatory maximum relative humidity (whole percent) |
| `in_regulatory_range` | Label: 1 if the hour stayed inside the regulatory range, 0 otherwise |
| `source_guideline` | Guideline cited for that profile's thresholds |

Note: some `vaccine_name` values contain a comma and are quoted. Use a CSV parser, not a
plain split on commas.

## Label balance in the released file

29 of the 14,400 records (about 0.2 %) have `in_regulatory_range = 0`; they fall in 15 of
the 60 batches. The generator injects a multi-hour temperature excursion into a batch with
probability 0.08 (`Math.random() < 0.08`), so that both labels occur.

## Regenerating

```
node generator/generate_vaccine_coldchain_dataset.js 60 10
```

Arguments: number of batches, days per batch (hourly records). Output goes to
`generated/`, so the released file in `data/` is never overwritten.

The generator is **not seeded** (it uses `Math.random()`). A new run produces a dataset with
the same structure and profiles, but different values. The CSV in `data/` is therefore the
reference copy; cite and verify against it (checksum above).

## Role in the paper

The dataset is used for the field-level privacy audit and the encryption test. It is not used
as proof input: the proofs in the evaluation use fixed synthetic fixtures.

## How to cite

To be completed after the archive is created (repository URL and DOI).

## License

To be added by the dataset author before the repository is made public.
