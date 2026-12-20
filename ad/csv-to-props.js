// CSV -> typed Remotion props parser with strict validation.
// Usage: node csv-to-props.js variants.csv ./props [aspect]
const fs = require("node:fs");
const path = require("node:path");

const [, , csvPath, outDir, aspect = "9x16"] = process.argv;
if (!csvPath || !outDir) {
  console.error("Usage: node csv-to-props.js <variants.csv> <outDir> [aspect]");
  process.exit(1);
}

const VALID_ASPECTS = new Set(["9x16", "4x5", "1x1", "16x9"]);
if (!VALID_ASPECTS.has(aspect)) {
  console.error(`✗ Invalid aspect "${aspect}". Use one of: 9x16, 4x5, 1x1, 16x9`);
  process.exit(1);
}

const REQUIRED = ["id", "hook", "benefit", "proof", "cta", "accent", "bg"];
const isHex = (s) => /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(s);

const parseCSV = (text) => {
  const [head, ...lines] = text.trim().split(/\r?\n/);
  const cols = head.split(",").map((c) => c.trim());
  return lines.filter(Boolean).map((line) => {
    const cells = [];
    let cur = "";
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (inQuotes) {
        if (ch === '"' && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else if (ch === '"') {
          inQuotes = false;
        } else {
          cur += ch;
        }
      } else if (ch === '"') {
        inQuotes = true;
      } else if (ch === ",") {
        cells.push(cur);
        cur = "";
      } else {
        cur += ch;
      }
    }
    cells.push(cur);

    const row = {};
    cols.forEach((c, i) => {
      row[c] = (cells[i] ?? "").trim();
    });
    return row;
  });
};

const rows = parseCSV(fs.readFileSync(csvPath, "utf8"));
fs.mkdirSync(outDir, { recursive: true });

const seen = new Set();
let errors = 0;

rows.forEach((row, n) => {
  const where = `row ${n + 2} (${row.id || "no-id"})`;
  REQUIRED.forEach((k) => {
    if (!row[k]) {
      console.error(`✗ ${where}: missing "${k}"`);
      errors++;
    }
  });
  if (seen.has(row.id)) {
    console.error(`✗ ${where}: duplicate id`);
    errors++;
  }
  seen.add(row.id);
  if (row.hook && row.hook.length > 60) {
    console.warn(`⚠ ${where}: hook >60 chars (${row.hook.length}) may clip in 9:16`);
  }
  ["accent", "bg"].forEach((k) => {
    if (row[k] && !isHex(row[k])) {
      console.error(`✗ ${where}: "${k}" (${row[k]}) is not a hex color`);
      errors++;
    }
  });
  if (errors) return;
  fs.writeFileSync(
    path.join(outDir, `${row.id}.json`),
    JSON.stringify({ v: row, aspect }, null, 2)
  );
});

if (errors) {
  console.error(`\n${errors} error(s) — no broken ads written.`);
  process.exit(1);
}
console.log(`✓ ${rows.length} variant prop files written to ${outDir} (${aspect})`);
