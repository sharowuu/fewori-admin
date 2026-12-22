#!/usr/bin/env node
// Fewori Design System Guardrail Script
// Zero-dependency ESM script scanning app/**/*.tsx (excluding app/dev/ui/**).
//
// Usage:
//   node scripts/check-design-system.mjs                   # Compare against baseline (exit 1 on regression)
//   node scripts/check-design-system.mjs --report          # Print full breakdown by rule and top files
//   node scripts/check-design-system.mjs --update-baseline # Regenerate scripts/design-system-baseline.json

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const APP_DIR = path.join(ROOT, 'app');
const BASELINE_PATH = path.join(__dirname, 'design-system-baseline.json');

const RULES = [
  'inline-style',
  'raw-button',
  'raw-input',
  'raw-textarea',
  'raw-select',
  'raw-table',
  'hardcoded-hex'
];

function walkTsx(dir, acc = []) {
  if (!fs.existsSync(dir)) return acc;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    const rel = path.relative(ROOT, full).replace(/\\/g, '/');
    if (entry.isDirectory()) {
      if (rel === 'app/dev/ui' || rel.startsWith('app/dev/ui/')) continue;
      walkTsx(full, acc);
    } else if (entry.isFile() && entry.name.endsWith('.tsx')) {
      acc.push(rel);
    }
  }
  return acc;
}

function getLineNumber(text, index) {
  let line = 1;
  for (let i = 0; i < index; i++) {
    if (text.charCodeAt(i) === 10) line++;
  }
  return line;
}

function extractOpeningTag(content, startIdx) {
  let depth = 0;
  let inSingle = false;
  let inDouble = false;
  let inTemplate = false;
  for (let i = startIdx; i < content.length; i++) {
    const ch = content[i];
    const prev = i > 0 ? content[i - 1] : '';
    if (inSingle) {
      if (ch === "'" && prev !== '\\') inSingle = false;
      continue;
    }
    if (inDouble) {
      if (ch === '"' && prev !== '\\') inDouble = false;
      continue;
    }
    if (inTemplate) {
      if (ch === '`' && prev !== '\\') inTemplate = false;
      continue;
    }
    if (ch === "'") { inSingle = true; continue; }
    if (ch === '"') { inDouble = true; continue; }
    if (ch === '`') { inTemplate = true; continue; }
    if (ch === '{') { depth++; continue; }
    if (ch === '}') { depth = Math.max(0, depth - 1); continue; }
    if (ch === '>' && depth === 0) {
      return content.slice(startIdx, i + 1);
    }
  }
  return content.slice(startIdx, Math.min(content.length, startIdx + 200));
}

function scanFile(relPath) {
  const fullPath = path.join(ROOT, relPath);
  const content = fs.readFileSync(fullPath, 'utf8');
  const findings = [];

  // 1. inline-style: style={{
  const styleRe = /style\s*=\s*\{\{/g;
  let m;
  while ((m = styleRe.exec(content)) !== null) {
    findings.push({
      rule: 'inline-style',
      line: getLineNumber(content, m.index),
      snippet: content.slice(m.index, m.index + 60).replace(/\s+/g, ' ').trim()
    });
  }

  // 2-6. raw HTML elements
  const tagRules = [
    ['button', 'raw-button'],
    ['input', 'raw-input'],
    ['textarea', 'raw-textarea'],
    ['select', 'raw-select'],
    ['table', 'raw-table']
  ];
  for (const [tag, rule] of tagRules) {
    const tagRe = new RegExp('<' + tag + '(?=[\\s/>])', 'g');
    while ((m = tagRe.exec(content)) !== null) {
      const tagText = extractOpeningTag(content, m.index);
      if (tag === 'input') {
        if (/type\s*=\s*(?:"hidden"|'hidden'|\{\s*(?:"hidden"|'hidden')\s*\})/.test(tagText)) {
          continue;
        }
      }
      findings.push({
        rule,
        line: getLineNumber(content, m.index),
        snippet: tagText.replace(/\s+/g, ' ').slice(0, 80)
      });
    }
  }

  // 7. hardcoded-hex: #RGB, #RRGGBB, #RRGGBBAA inside quotes/JSX strings (excluding URL anchors like href="#..." or comments)
  const hexRe = /(['"`])([^'"`\n]*?#[0-9a-fA-F]{3,8}\b[^'"`\n]*?)\1/g;
  while ((m = hexRe.exec(content)) !== null) {
    const strVal = m[2];
    // Skip URL fragment links like href="#section" or "/path#anchor"
    if (/^(?:https?:\/\/|\/)?[^#]*#[a-zA-Z_-][a-zA-Z0-9_-]*$/.test(strVal)) continue;
    const hexMatches = strVal.match(/#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3})\b/g);
    if (!hexMatches) continue;
    for (const hex of hexMatches) {
      // Avoid false positives on 3-char hex words that look like anchors if preceded by href=
      const before = content.slice(Math.max(0, m.index - 12), m.index);
      if (/href\s*=\s*$/.test(before)) continue;
      findings.push({
        rule: 'hardcoded-hex',
        line: getLineNumber(content, m.index),
        snippet: hex + ' in ' + strVal.slice(0, 50)
      });
    }
  }

  const counts = {};
  for (const r of RULES) counts[r] = 0;
  for (const f of findings) counts[f.rule]++;
  const total = findings.length;

  return { relPath, counts, total, findings };
}

function scanAll() {
  const files = walkTsx(APP_DIR).sort();
  const perFile = {};
  const perRule = {};
  for (const r of RULES) perRule[r] = 0;
  let total = 0;
  const details = {};

  for (const rel of files) {
    const res = scanFile(rel);
    details[rel] = res.findings;
    if (res.total > 0) {
      const compact = {};
      for (const r of RULES) {
        if (res.counts[r] > 0) {
          compact[r] = res.counts[r];
          perRule[r] += res.counts[r];
        }
      }
      perFile[rel] = compact;
      total += res.total;
    }
  }

  return {
    scannedFiles: files.length,
    total,
    perRule,
    perFile,
    details
  };
}

function printReport(scan) {
  console.log('Fewori Design System Report');
  console.log('===========================');
  console.log(`Scanned TSX files (excluding app/dev/ui): ${scan.scannedFiles}`);
  console.log(`Total violations: ${scan.total}`);
  console.log('\nBy Rule:');
  for (const r of RULES) {
    console.log(`  ${r.padEnd(16)} ${scan.perRule[r]}`);
  }
  const ranked = Object.entries(scan.perFile)
    .map(([file, counts]) => ({
      file,
      total: Object.values(counts).reduce((a, b) => a + b, 0),
      counts
    }))
    .sort((a, b) => b.total - a.total);

  console.log(`\nTop Offending Files (${ranked.length} files with violations):`);
  for (const item of ranked.slice(0, 20)) {
    const breakdown = Object.entries(item.counts)
      .map(([k, v]) => `${k}=${v}`)
      .join(', ');
    console.log(`  ${String(item.total).padStart(3)}  ${item.file}  (${breakdown})`);
  }
}

const args = new Set(process.argv.slice(2));
const scan = scanAll();

if (args.has('--update-baseline')) {
  const baseline = {
    version: 1,
    scope: 'app/**/*.tsx (excluding app/dev/ui/**)',
    rules: RULES,
    total: scan.total,
    perRule: scan.perRule,
    files: scan.perFile
  };
  fs.writeFileSync(BASELINE_PATH, JSON.stringify(baseline, null, 2) + '\n', 'utf8');
  console.log(`Updated baseline at scripts/design-system-baseline.json`);
  console.log(`Total violations: ${scan.total} across ${Object.keys(scan.perFile).length} files (scanned ${scan.scannedFiles} files)`);
  for (const r of RULES) {
    console.log(`  ${r.padEnd(16)} ${scan.perRule[r]}`);
  }
  process.exit(0);
}

if (args.has('--report')) {
  printReport(scan);
  process.exit(0);
}

// Default: compare against baseline
if (!fs.existsSync(BASELINE_PATH)) {
  console.error('Baseline file not found: scripts/design-system-baseline.json');
  console.error('Run: node scripts/check-design-system.mjs --update-baseline');
  process.exit(1);
}

const baseline = JSON.parse(fs.readFileSync(BASELINE_PATH, 'utf8'));
const baseFiles = baseline.files || {};
const regressions = [];
const improvements = [];

const allFiles = new Set([...Object.keys(baseFiles), ...Object.keys(scan.perFile)]);
for (const file of [...allFiles].sort()) {
  const baseCounts = baseFiles[file] || {};
  const currCounts = scan.perFile[file] || {};
  for (const r of RULES) {
    const b = baseCounts[r] || 0;
    const c = currCounts[r] || 0;
    if (c > b) {
      const locs = (scan.details[file] || []).filter(d => d.rule === r);
      regressions.push({ file, rule: r, baseline: b, current: c, locs });
    } else if (c < b) {
      improvements.push({ file, rule: r, baseline: b, current: c, delta: b - c });
    }
  }
}

if (regressions.length > 0) {
  console.error(`Design System Check FAILED: ${regressions.length} regression(s) detected against baseline.`);
  for (const reg of regressions) {
    console.error(`\n  [REGRESSION] ${reg.file} (${reg.rule}: baseline ${reg.baseline} -> current ${reg.current})`);
    for (const loc of reg.locs) {
      console.error(`    ${reg.file}:${loc.line}  ${loc.snippet}`);
    }
  }
  console.error('\nFix violations using @/components/fewori-ui and DESIGN.md tokens.');
  process.exit(1);
}

const baseTotal = baseline.total ?? Object.values(baseFiles).reduce(
  (sum, fc) => sum + Object.values(fc).reduce((a, b) => a + b, 0),
  0
);
const delta = baseTotal - scan.total;

console.log(`Design System Check PASSED`);
console.log(`  Scanned files: ${scan.scannedFiles}`);
console.log(`  Total violations: ${scan.total} (baseline: ${baseTotal}${delta > 0 ? `, -${delta} reduced!` : ', no regressions'})`);
if (improvements.length > 0) {
  console.log(`  Improvements (${improvements.length}):`);
  for (const imp of improvements) {
    console.log(`    ${imp.file} [${imp.rule}]: ${imp.baseline} -> ${imp.current} (-${imp.delta})`);
  }
}
process.exit(0);
