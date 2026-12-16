#!/usr/bin/env node
/**
 * Automated verification suite for vault-intake-dashboard.
 * Validates compiled data integrity, asset links, JS syntax, and secret hygiene.
 */

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

let checksPassed = 0;
function check(name, fn) {
  fn();
  checksPassed += 1;
  console.log(`  PASS  ${name}`);
}

console.log('Verifying vault-intake-dashboard...\n');

// 1. Required files exist
const requiredFiles = [
  'index.html',
  'styles/main.css',
  'js/app.js',
  'js/modal.js',
  'js/theme.js',
  'data/cards.json',
  'scripts/build-data.mjs',
  'scripts/sync-from-drive.mjs',
  'README.md',
];

check('Required project files exist', () => {
  for (const rel of requiredFiles) {
    assert.ok(fs.existsSync(path.join(ROOT, rel)), `Missing required file: ${rel}`);
  }
});

// 2. JS syntax checks
check('JavaScript and module syntax valid', () => {
  for (const rel of ['js/app.js', 'js/modal.js', 'js/theme.js', 'scripts/build-data.mjs', 'scripts/sync-from-drive.mjs']) {
    execFileSync('node', ['--check', path.join(ROOT, rel)], { stdio: 'pipe' });
  }
});

// 3. Data integrity
const dataset = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/cards.json'), 'utf8'));

check('Dataset has expected schema and counts', () => {
  assert.equal(dataset.schemaVersion, 1);
  assert.ok(Array.isArray(dataset.shelves) && dataset.shelves.length === 10, 'Expected 10 Vault/Intake shelves');
  assert.ok(Array.isArray(dataset.cards) && dataset.cards.length > 0, 'Expected non-empty cards array');
  assert.equal(dataset.totalCards, dataset.cards.length);
  const activeCount = dataset.cards.filter((c) => c.shelf !== '99_Archive').length;
  assert.equal(dataset.activeCards, activeCount);

  const sumShelfCounts = dataset.shelves.reduce((sum, s) => sum + s.count, 0);
  assert.equal(sumShelfCounts, dataset.totalCards, 'Shelf counts must equal totalCards');
});

check('Every card has unique ID, title, status, created date, and valid URLs', () => {
  const seenIds = new Set();
  const shelfIds = new Set(dataset.shelves.map((s) => s.id));

  for (const card of dataset.cards) {
    assert.ok(card.id && !seenIds.has(card.id), `Duplicate or missing card ID: ${card.id}`);
    seenIds.add(card.id);
    assert.ok(shelfIds.has(card.shelf), `Unknown shelf ${card.shelf} on ${card.id}`);
    assert.ok(card.title && card.title.trim().length > 0, `Missing title on ${card.id}`);
    assert.ok(card.status && card.status.trim().length > 0, `Missing status on ${card.id}`);
    assert.match(card.created, /^\d{4}-\d{2}-\d{2}$/, `Invalid created date on ${card.id}: ${card.created}`);
    assert.ok(card.summary && card.summary.trim().length > 0, `Missing summary on ${card.id}`);
    assert.ok(typeof card.body === 'string' && card.body.trim().length > 0, `Missing body on ${card.id}`);

    for (const [key, url] of Object.entries(card.urls || {})) {
      const parsed = new URL(url);
      assert.ok(
        parsed.protocol === 'http:' || parsed.protocol === 'https:',
        `Non-HTTP URL in ${card.id}.urls.${key}: ${url}`
      );
    }
  }
});

// 4. HTML references and accessibility basics
check('HTML includes FOUC meta, single H1, and native dialog', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.match(html, /<meta name="color-scheme" content="light dark">/);
  const h1Matches = html.match(/<h1\b/g) || [];
  assert.equal(h1Matches.length, 1, 'Expected exactly one <h1>');
  assert.match(html, /<dialog id="card-dialog"/);
});

// 5. Secret & public PII hygiene scan
check('No committed API keys, tokens, private keys, or redacted PII', () => {
  const secretRegex = /(AIza[0-9A-Za-z\-_]{35}|sk-[0-9A-Za-z]{20,}|ghp_[0-9A-Za-z]{36}|xoxb-[0-9A-Za-z\-]{12,}|-----BEGIN [A-Z ]{3,}PRIVATE KEY-----)/;
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === '.git' || entry.name === 'node_modules') continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else {
        const text = fs.readFileSync(full, 'utf8');
        const hit = text.match(secretRegex);
        assert.ok(!hit, `Potential secret found in ${path.relative(ROOT, full)}`);
      }
    }
  };
  walk(ROOT);

  const cardsRaw = fs.readFileSync(path.join(ROOT, 'data/cards.json'), 'utf8');
  assert.ok(!/bookings\.motormec\.ae/i.test(cardsRaw), 'Private Motormec booking URL leaked in data/cards.json');
  assert.ok(!/\bMM-B\d+\b/i.test(cardsRaw), 'Private booking reference leaked in data/cards.json');
  assert.ok(!/advisor\s+[A-Za-z]+\s+0\d{2}\s*\d{3}\s*\d{4}/i.test(cardsRaw), 'Private advisor mobile leaked in data/cards.json');
  assert.ok(!/[A-Za-z]:\\+Users\\+/i.test(cardsRaw), 'Local Windows user path leaked in data/cards.json');
});

console.log(`\nAll ${checksPassed} checks passed (${dataset.totalCards} cards verified).`);
