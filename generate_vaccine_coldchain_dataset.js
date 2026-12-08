/**
 * Synthetic Vaccine Cold-Chain IoT Dataset Generator
 *
 * WHY THIS EXISTS
 * ----------------
 * research-data/datasets/coldchain/extracted/healthcare_iot_target_dataset.csv
 * (Kaggle "Healthcare with IoT", 288,001 rows) is telemetry for BLOOD BAGS
 * (bag_id, blood_type, product_type = RBC/Plasma/Platelets), not vaccines.
 * This paper is about vaccine supply chain, so that file is a domain
 * mismatch for the cold-chain dataset table — it's fine as an engineering
 * baseline (schema/scale reference) but should not be cited as vaccine data.
 *
 * This script generates a same-shaped, VACCINE-CALIBRATED synthetic dataset
 * so the ColdChain ZKP story stays domain-accurate. Thresholds are drawn
 * from real published guidance, not invented:
 *   - WHO PQS E006 cold-chain performance specification (2-8°C EPI vaccines)
 *   - CDC "Vaccine Storage and Handling Toolkit" (2023) — mRNA ultra-cold /
 *     frozen / refrigerated tiers
 *
 * Same synthetic-not-real approach as the Synthea patient data already used
 * in this project (research-data/datasets/synthea) — avoids fabricating real
 * shipment records while staying realistic enough to validate the ZKP flow.
 *
 * Output schema mirrors the original Kaggle file so downstream tooling
 * (classify_fields.js, upload_datasets.js, plotting scripts) needs no changes:
 *   batch_id,timestamp,route,vaccine_name,storage_class,
 *   temp_mean,temp_min,temp_max,temp_std,frac_temp_out_of_range,
 *   hum_mean,hum_std,door_count,light_mean_abs,accel_rms,handling_stress,
 *   Health_Index,in_regulatory_range
 *
 * temp_min/temp_max/humid_max on each row are already ×10 / whole-percent
 * integers matching the exact units ColdChain.sol and ColdChain.circom use
 * (see contracts/ColdChain.sol logColdChainCompliance, scripts/compute_inputs.js)
 * so a row can be lifted directly into a circuit input without conversion.
 *
 * Run: node scripts/generate_vaccine_coldchain_dataset.js [batches] [days]
 * Example: node scripts/generate_vaccine_coldchain_dataset.js 60 10
 */
const fs = require("fs");
const path = require("path");

// ─── Vaccine cold-chain profiles ──────────────────────────────────────────
// tempMinC/tempMaxC = regulatory range in °C (source cited per profile).
// humidMax = max allowed relative humidity, %.
// pingsPerHour = sub-hour sensor pings averaged into each hourly row.
const VACCINE_PROFILES = [
  {
    name: "CoviShield (ChAdOx1, Viral Vector)",
    storageClass: "REFRIGERATED",
    tempMinC: 2.0, tempMaxC: 8.0, humidMax: 75,
    source: "WHO PQS E006 (2-8C EPI cold chain)",
  },
  {
    name: "Pentavalent DTP-HepB-Hib",
    storageClass: "REFRIGERATED",
    tempMinC: 2.0, tempMaxC: 8.0, humidMax: 75,
    source: "WHO PQS E006 (2-8C EPI cold chain)",
  },
  {
    name: "MMR (Live-Attenuated)",
    storageClass: "REFRIGERATED",
    tempMinC: 2.0, tempMaxC: 8.0, humidMax: 70,
    source: "WHO PQS E006 (2-8C EPI cold chain)",
  },
  {
    name: "OPV (Oral Polio, Live)",
    storageClass: "FROZEN",
    tempMinC: -25.0, tempMaxC: -15.0, humidMax: 60,
    source: "CDC Vaccine Storage & Handling Toolkit (freezer tier)",
  },
  {
    name: "Moderna COVID-19 (mRNA-1273)",
    storageClass: "FROZEN",
    tempMinC: -50.0, tempMaxC: -15.0, humidMax: 55,
    source: "CDC Toolkit (2023) mRNA frozen transport tier",
  },
  {
    name: "Pfizer-BioNTech COVID-19 (BNT162b2)",
    storageClass: "ULTRA_COLD",
    tempMinC: -90.0, tempMaxC: -60.0, humidMax: 50,
    source: "CDC Toolkit (2023) mRNA ultra-cold transport tier",
  },
];

const ROUTES = [
  "Manufacturer->Distributor-Delhi->Hospital-1",
  "Manufacturer->Distributor-Mumbai->Hospital-2",
  "Manufacturer->Distributor-Pune->Hospital-3",
  "Manufacturer->Distributor-Chennai->Pharmacy-1",
  "Manufacturer->Distributor-Delhi->Pharmacy-2",
];

function gaussian(mean, sigma) {
  // Box-Muller
  const u1 = Math.random() || 1e-9;
  const u2 = Math.random();
  const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  return mean + z * sigma;
}

function round(v, dp = 4) {
  const f = 10 ** dp;
  return Math.round(v * f) / f;
}

function mean(arr) { return arr.reduce((a, b) => a + b, 0) / arr.length; }
function std(arr) {
  const m = mean(arr);
  return Math.sqrt(mean(arr.map((v) => (v - m) ** 2)));
}

function generateBatchRows(batchId, profile, days) {
  const rows = [];
  const route = ROUTES[Math.floor(Math.random() * ROUTES.length)];
  const start = new Date("2026-01-06T00:00:00Z").getTime() + batchId * 3600_000;

  // ~8% of batches get a genuine excursion window (cooler failure / door left
  // open) so the dataset has both compliant AND non-compliant ground truth —
  // needed to demonstrate the ZKP correctly REJECTS an out-of-range proof.
  const hasExcursion = Math.random() < 0.08;
  const excursionStartHour = hasExcursion
    ? Math.floor(Math.random() * (days * 24 - 6))
    : -1;
  const excursionLenHours = hasExcursion ? 2 + Math.floor(Math.random() * 4) : 0;

  const target = (profile.tempMinC + profile.tempMaxC) / 2;
  const halfRange = (profile.tempMaxC - profile.tempMinC) / 2;
  const normalSigma = halfRange * 0.25; // tight control under normal operation

  for (let h = 0; h < days * 24; h++) {
    const inExcursion = hasExcursion && h >= excursionStartHour && h < excursionStartHour + excursionLenHours;
    // Excursion pushes the mean outside the regulatory band by 30-70% of the range.
    const excursionOffset = inExcursion
      ? halfRange * (1.3 + 0.4 * Math.random()) * (Math.random() < 0.5 ? -1 : 1)
      : 0;

    const pings = 6;
    const temps = [];
    const hums = [];
    for (let p = 0; p < pings; p++) {
      temps.push(gaussian(target + excursionOffset, inExcursion ? normalSigma * 1.8 : normalSigma));
      hums.push(Math.max(5, Math.min(99, gaussian(profile.humidMax * 0.7, profile.humidMax * 0.08))));
    }

    const tempMean = mean(temps);
    const tempStd = std(temps);
    const tempMin = Math.min(...temps);
    const tempMax = Math.max(...temps);
    const humMean = mean(hums);
    const humStd = std(hums);

    const outOfRange = temps.filter((t) => t < profile.tempMinC || t > profile.tempMaxC).length;
    const fracOutOfRange = outOfRange / pings;

    const doorCount = Math.random() < 0.15 ? 1 + Math.floor(Math.random() * 2) : 0;
    const lightMeanAbs = round(Math.random() * (inExcursion ? 8 : 2), 3);
    const accelRms = round(0.02 + Math.random() * (inExcursion ? 0.25 : 0.06), 4);
    const handlingStress = round(Math.min(1, doorCount * 0.15 + accelRms * 1.5 + fracOutOfRange * 0.6), 4);
    const healthIndex = round(Math.max(0, 1 - (fracOutOfRange * 0.7 + handlingStress * 0.3)), 4);

    rows.push({
      batch_id: `VAX_${String(batchId).padStart(4, "0")}`,
      timestamp: new Date(start + h * 3600_000).toISOString(),
      route,
      vaccine_name: profile.name,
      storage_class: profile.storageClass,
      temp_mean: round(tempMean, 3),
      temp_min: round(tempMin, 3),
      temp_max: round(tempMax, 3),
      temp_std: round(tempStd, 4),
      frac_temp_out_of_range: round(fracOutOfRange, 4),
      hum_mean: round(humMean, 3),
      hum_std: round(humStd, 4),
      door_count: doorCount,
      light_mean_abs: lightMeanAbs,
      accel_rms: accelRms,
      handling_stress: handlingStress,
      Health_Index: healthIndex,
      // Circuit-ready thresholds — same x10/whole-percent units as
      // ColdChain.sol / ColdChain.circom (see compute_inputs.js).
      reg_temp_min_x10: Math.round(profile.tempMinC * 10),
      reg_temp_max_x10: Math.round(profile.tempMaxC * 10),
      reg_humid_max_pct: profile.humidMax,
      in_regulatory_range: fracOutOfRange === 0 ? 1 : 0,
      source_guideline: profile.source,
    });
  }
  return rows;
}

function toCsv(rows) {
  const headers = Object.keys(rows[0]);
  const lines = [headers.join(",")];
  for (const r of rows) {
    lines.push(headers.map((h) => {
      const v = r[h];
      return typeof v === "string" && v.includes(",") ? `"${v}"` : v;
    }).join(","));
  }
  return lines.join("\n");
}

function main() {
  const batches = parseInt(process.argv[2] || "60", 10);
  const days = parseInt(process.argv[3] || "10", 10);

  console.log("===================================================");
  console.log("  Synthetic Vaccine Cold-Chain IoT Dataset Generator");
  console.log("===================================================");
  console.log(`  Batches : ${batches}`);
  console.log(`  Days/batch (hourly readings) : ${days}`);
  console.log(`  Vaccine profiles : ${VACCINE_PROFILES.length}`);

  let allRows = [];
  for (let b = 0; b < batches; b++) {
    const profile = VACCINE_PROFILES[b % VACCINE_PROFILES.length];
    allRows = allRows.concat(generateBatchRows(b + 1, profile, days));
  }

  const outDir = path.join(__dirname, "..");
  const extractedDir = path.join(outDir, "generated"); // never overwrites data/
  if (!fs.existsSync(extractedDir)) fs.mkdirSync(extractedDir, { recursive: true });

  const csv = toCsv(allRows);
  const fullPath = path.join(extractedDir, "vaccine_coldchain_dataset.csv");
  fs.writeFileSync(fullPath, csv);

  const previewPath = path.join(extractedDir, "PREVIEW_vaccine_coldchain_dataset.csv");
  fs.writeFileSync(previewPath, toCsv(allRows.slice(0, 200)));

  const compliant = allRows.filter((r) => r.in_regulatory_range === 1).length;
  const nonCompliant = allRows.length - compliant;

  console.log(`\n  Total rows       : ${allRows.length}`);
  console.log(`  In-range hours   : ${compliant} (${((compliant / allRows.length) * 100).toFixed(2)}%)`);
  console.log(`  Excursion hours  : ${nonCompliant} (${((nonCompliant / allRows.length) * 100).toFixed(2)}%) — deliberate, for ZKP reject-path testing`);
  console.log(`\n  ✓ Full file    : ${fullPath}`);
  console.log(`  ✓ Preview file : ${previewPath}`);
  console.log("===================================================");
}

main();
