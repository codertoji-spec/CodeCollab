// One-variable test matrix generator for CodeCollab ad variants.
// Usage: node make-matrix.js > variants.csv
// Hold every column constant and vary ONLY `FIELD` so every test wave is clean.

const base = {
  benefit: "Edit together with live cursors, chat & instant run.",
  proof: "60+ Languages · Yjs CRDT · Post-Quantum Encrypted",
  cta: "Code together live — free",
  accent: "#FACC15",
  bg: "#0A0A0A",
};

// Vary ONLY this field per test wave; message-matched to `base.cta`.
const FIELD = "hook";
const values = [
  "Still screen-sharing code on calls?",
  "Stop pasting broken code in Slack.",
  "What if VS Code worked like Docs?",
  "Pair-program in 60+ langs in 3 sec.",
  "Why are you still zipping code?",
];

const esc = (s) => (/[",]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
const cols = ["id", "hook", "benefit", "proof", "cta", "accent", "bg"];

console.log(cols.join(","));
values.forEach((val, i) => {
  const row = {
    ...base,
    [FIELD]: val,
    id: `${FIELD}_${String(i + 1).padStart(2, "0")}`,
  };
  console.log(cols.map((c) => esc(row[c])).join(","));
});
