#!/usr/bin/env node
/**
 * Re-syncs all markdown cards from Kai's Vault/Intake Google Drive folder
 * using the `gdrive` CLI (readonly) and rebuilds data/cards.json.
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SHELF_DEFINITIONS, buildCardsData } from './build-data.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const TMP_DIR = path.join(ROOT, '.vault-sync-tmp');
const IGNORED = new Set(['_index.md', 'CONTEXT.md', 'AGENTS.md', 'CLAUDE.md', 'GEMINI.md']);

fs.rmSync(TMP_DIR, { recursive: true, force: true });
fs.mkdirSync(TMP_DIR, { recursive: true });

const manifest = {};

for (const shelf of SHELF_DEFINITIONS) {
  const shelfDir = path.join(TMP_DIR, shelf.id);
  fs.mkdirSync(shelfDir, { recursive: true });
  const stdout = execFileSync('gdrive', ['readonly', 'ls', shelf.driveFolderId, '--json'], {
    encoding: 'utf8',
  });
  const items = stdout.trim() ? JSON.parse(stdout) : [];
  const entries = [];

  for (const item of items) {
    if (item.mimeType === 'application/vnd.google-apps.folder') continue;
    if (!item.name?.endsWith('.md') || IGNORED.has(item.name)) continue;

    const outFile = path.join(shelfDir, item.name);
    execFileSync('gdrive', ['readonly', 'download', item.id, '--out', outFile], {
      stdio: 'pipe',
    });
    entries.push({
      id: item.id,
      name: item.name,
      modifiedTime: item.modifiedTime,
      createdTime: item.createdTime,
      webViewLink: `https://drive.google.com/file/d/${item.id}/view`,
    });
  }
  manifest[shelf.id] = entries;
  console.log(`Synced ${shelf.id}: ${entries.length} cards`);
}

fs.writeFileSync(path.join(TMP_DIR, 'manifest.json'), JSON.stringify(manifest, null, 2));
const outputPath = path.join(ROOT, 'data', 'cards.json');
const result = buildCardsData(TMP_DIR, outputPath);
fs.rmSync(TMP_DIR, { recursive: true, force: true });
console.log(`\nRefresh complete: ${result.totalCards} cards written to data/cards.json`);
