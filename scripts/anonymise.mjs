#!/usr/bin/env node
// Turns a real PMT export (HTML table saved as .xls) into an anonymised test
// fixture: real names and staff numbers ("mec") are replaced by fake ones,
// everything else (shift codes, classes, structure, whitespace) is kept as-is.
//
// Usage: node scripts/anonymise.mjs [input] [output]
//   defaults: ~/Downloads/PMTReport.xls -> tests/fixtures/pmt-dez-2026.html
//
// The real file must never be committed or copied into the repo.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const input = process.argv[2] ?? path.join(os.homedir(), 'Downloads', 'PMTReport.xls');
const output = process.argv[3] ?? path.join(import.meta.dirname, '..', 'tests', 'fixtures', 'pmt-dez-2026.html');

const FIRST = [
  'ALICE', 'BEATRIZ', 'CAROLINA', 'DIANA', 'EDUARDA', 'FABIANA', 'GABRIELA', 'HELOÍSA',
  'IRIS', 'JOANA', 'KARINA', 'LEONOR', 'MATILDE', 'NOÉMIA', 'OLÍVIA', 'PATRÍCIA',
  'RITA', 'SOFIA', 'TERESA', 'VERA', 'XÉNIA', 'ZULMIRA', 'RUI', 'TIAGO', 'VASCO',
];
const LAST = [
  'ALVES', 'BRAGA', 'CUNHA', 'DUARTE', 'ESTEVES', 'FARIA', 'GUERRA', 'HENRIQUES',
  'LOPES', 'MACHADO', 'NOGUEIRA', 'PAIVA', 'QUEIRÓS', 'RAMOS', 'TAVARES', 'VALENTE',
];

// Unique "FIRST LAST" combos (25 × 16 = 400 > any ward size).
const COMBOS = FIRST.flatMap((f, a) => LAST.map((_, b) => `${f} ${LAST[(a * 7 + b) % LAST.length]}`));
const uniqueCombos = [...new Set(COMBOS)];

function fakeName(i, original) {
  const name = uniqueCombos[(i * 53) % uniqueCombos.length];
  // Keep the original casing style (some rows are "Title Case").
  if (original !== original.toUpperCase()) {
    return name.toLowerCase().replace(/(^|\s)\p{L}/gu, (m) => m.toUpperCase());
  }
  return name;
}

const html = fs.readFileSync(input, 'utf8');

// Person rows: <td ...>NNN MEC NAME</td>
const personRe = />\s*(\d{3}) (\d{5,8}) ([^<]+?)\s*<\/td>/g;
const people = [...html.matchAll(personRe)].map((m) => ({ mec: m[2], name: m[3] }));
if (people.length === 0) throw new Error('No person rows found — is this a PMT export?');

const mecMap = new Map();
const nameMap = new Map();
people.forEach((p, i) => {
  mecMap.set(p.mec, String(900001 + i * 37));
  nameMap.set(p.name, fakeName(i, p.name));
});

let out = html;

// Staff numbers: replace only numbers we know are mecs (avoids touching CSS
// colours like #000000). A number that *ends* in a known mec (e.g. a typo'd
// "9123456" for "123456" in the Amamentação lines) keeps its extra prefix.
out = out.replace(/(?<![\w#])\d{6,8}(?!\w)/g, (num) => {
  if (mecMap.has(num)) return mecMap.get(num);
  for (const [real, fake] of mecMap) {
    if (num.length > real.length && num.endsWith(real)) return num.slice(0, num.length - real.length) + fake;
  }
  return num;
});

// Names: longest first so "ANA SOFIA OLIVEIRA" wins over any shorter overlap.
const names = [...nameMap.keys()].sort((a, b) => b.length - a.length);
for (const real of names) {
  const escaped = real.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  out = out.replace(new RegExp(escaped, 'g'), nameMap.get(real));
}

// Safety net: no real name or mec may survive.
const leaks = [
  ...[...mecMap.keys()].filter((m) => new RegExp(`(?<!\\d)${m}(?!\\d)`).test(out)),
  ...[...nameMap.keys()].filter((n) => out.includes(n)),
];
if (leaks.length) throw new Error(`Anonymisation incomplete: ${leaks.length} real identifiers remain`);

fs.mkdirSync(path.dirname(output), { recursive: true });
fs.writeFileSync(output, out, 'utf8');
console.log(`Anonymised ${people.length} people -> ${path.relative(process.cwd(), output)}`);
