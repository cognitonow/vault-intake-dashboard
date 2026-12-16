#!/usr/bin/env node
/**
 * Compiles Vault/Intake markdown cards into structured data/cards.json.
 * Zero external dependencies — parses YAML frontmatter and extracts smart shelf metadata.
 *
 * Usage:
 *   node scripts/build-data.mjs [sourceDir] [outputJson]
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

export const SHELF_DEFINITIONS = [
  {
    id: '01_Projects',
    label: 'Projects',
    shortLabel: 'Projects',
    description: 'Technical builds, AI tools, skills, and repos moving through triage to review.',
    defaultStatus: 'needs_triage',
    statuses: ['needs_triage', 'approved', 'in_progress', 'ready_for_review', 'done', 'archived'],
    accent: 'projects',
    driveFolderId: '1xpPUzSKfhzR9VEqw4iyM2IqwP3CQlOVJ',
  },
  {
    id: '05_Movies_TV',
    label: 'Movies & TV',
    shortLabel: 'Movies & TV',
    description: 'Queued films, series, and recaps with IMDb links and cast metadata.',
    defaultStatus: 'queued',
    statuses: ['queued', 'watching', 'watched', 'archived'],
    accent: 'media',
    driveFolderId: '1TeEhWK9tYDu2ETdpQKrGVogt7ivPSscJ',
  },
  {
    id: '06_Gaming',
    label: 'Gaming',
    shortLabel: 'Gaming',
    description: 'Co-op and solo backlog across Steam, emulation, and upcoming releases.',
    defaultStatus: 'to-try',
    statuses: ['to-try', 'playing', 'completed', 'archived'],
    accent: 'gaming',
    driveFolderId: '1QQhuB_tz18SctFbLG9NTTm72gLFTT0VS',
  },
  {
    id: '03_Locations',
    label: 'Locations',
    shortLabel: 'Locations',
    description: 'Saved Dubai & UAE restaurants, cafes, desert escapes, and day trips.',
    defaultStatus: 'want-to-visit',
    statuses: ['want-to-visit', 'visited', 'archived'],
    accent: 'locations',
    driveFolderId: '1M80ZjVbhPmNjd-vMWewBpHanGHXMOT8H',
  },
  {
    id: '02_Shopping',
    label: 'Shopping',
    shortLabel: 'Shopping',
    description: 'Hardware, gadgets, and wishlist items with observed pricing.',
    defaultStatus: 'wishlist',
    statuses: ['wishlist', 'bought', 'archived'],
    accent: 'shopping',
    driveFolderId: '1OxPX92roHr5hJbcyQhQ5nNlwJB_xSL-2',
  },
  {
    id: '04_Recipes',
    label: 'Recipes',
    shortLabel: 'Recipes',
    description: 'Saved appetizers, dishes, and quick culinary ideas to try.',
    defaultStatus: 'to-try',
    statuses: ['to-try', 'made', 'archived'],
    accent: 'recipes',
    driveFolderId: '1v-vwuOIiHB2uOT43e5TWt4mMfcxXPBql',
  },
  {
    id: '07_Cars',
    label: 'Cars',
    shortLabel: 'Cars',
    description: 'Vehicle research, listings, and pre-purchase inspections.',
    defaultStatus: 'watching',
    statuses: ['watching', 'archived'],
    accent: 'cars',
    driveFolderId: '1c01Fv010iv2EgLbjimJSpwrXlT0eWa9X',
  },
  {
    id: '08_Health_Fitness',
    label: 'Health & Fitness',
    shortLabel: 'Health',
    description: 'Workouts, routines, and wellness protocols.',
    defaultStatus: 'to-try',
    statuses: ['to-try', 'done', 'archived'],
    accent: 'health',
    driveFolderId: '1t4L5BeRG86SyuAyj51f4u0aIIdhaa_zE',
  },
  {
    id: '09_Music',
    label: 'Music',
    shortLabel: 'Music',
    description: 'Albums, artists, and tracks queued for listening.',
    defaultStatus: 'to-listen',
    statuses: ['to-listen', 'listened', 'archived'],
    accent: 'music',
    driveFolderId: '1o9SZyq0p2uInaAvajoxyhWKJRom4qTkO',
  },
  {
    id: '99_Archive',
    label: 'Archive',
    shortLabel: 'Archive',
    description: 'Archived reference captures preserved without deletion.',
    defaultStatus: 'archived',
    statuses: ['archived'],
    accent: 'archive',
    driveFolderId: '1bFPhziNF5RK-ZZRnaaai6lsB-hNkP2FZ',
  },
];

const IGNORED_FILES = new Set(['_index.md', 'CONTEXT.md', 'AGENTS.md', 'CLAUDE.md', 'GEMINI.md']);

function stripQuotes(value) {
  const trimmed = value.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

function parseListValue(raw) {
  if (!raw) return [];
  const trimmed = raw.trim();
  if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
    const inner = trimmed.slice(1, -1).trim();
    if (!inner) return [];
    return inner
      .split(',')
      .map((item) => stripQuotes(item))
      .filter(Boolean);
  }
  return stripQuotes(trimmed)
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

export function parseFrontmatter(markdown) {
  const normalized = markdown.replace(/\r\n/g, '\n');
  if (!normalized.startsWith('---\n')) {
    return { meta: {}, body: normalized.trim() };
  }
  const endIdx = normalized.indexOf('\n---', 4);
  if (endIdx === -1) {
    return { meta: {}, body: normalized.trim() };
  }
  const fmBlock = normalized.slice(4, endIdx);
  const body = normalized.slice(endIdx + 4).replace(/^\n+/, '').trim();
  const meta = {};
  let currentListKey = null;

  for (const rawLine of fmBlock.split('\n')) {
    const line = rawLine.trimEnd();
    if (!line.trim() || line.trim().startsWith('#')) continue;

    if (/^\s*-\s+/.test(line) && currentListKey) {
      const val = stripQuotes(line.replace(/^\s*-\s+/, ''));
      if (!Array.isArray(meta[currentListKey])) meta[currentListKey] = [];
      if (val) meta[currentListKey].push(val);
      continue;
    }

    const colonIdx = line.indexOf(':');
    if (colonIdx === -1) continue;

    const key = line.slice(0, colonIdx).trim();
    const rawVal = line.slice(colonIdx + 1).trim();
    currentListKey = null;

    if (!rawVal) {
      currentListKey = key;
      meta[key] = [];
    } else if (key === 'tags' || key === 'stack_hint') {
      meta[key] = parseListValue(rawVal);
    } else {
      meta[key] = stripQuotes(rawVal);
    }
  }

  return { meta, body };
}

function extractHeading(body, filename) {
  const match = body.match(/^#\s+(.+)$/m);
  if (match) return match[1].trim();
  return filename
    .replace(/\.md$/i, '')
    .replace(/^\d{4}-\d{2}-\d{2}-[a-z]+-/i, '')
    .replace(/-/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function extractSummary(meta, body) {
  if (meta.description && meta.description.trim()) {
    return meta.description.trim();
  }
  const lines = body
    .replace(/^#\s+.+$/m, '')
    .split('\n')
    .map((line) => line.trim());

  const collected = [];
  let inSkippedSection = false;
  for (const line of lines) {
    if (!line) continue;
    if (/^##\s+/.test(line)) {
      const heading = line.replace(/^##\s+/, '').toLowerCase();
      inSkippedSection =
        heading.includes('source metadata') ||
        heading.includes('links') ||
        heading.includes('build log');
      continue;
    }
    if (inSkippedSection) continue;
    if (/^[-*]\s*(Maps|Store|Booking|IMDB|Link|Repo):/i.test(line)) continue;
    if (/^https?:\/\//i.test(line)) continue;
    if (/^Manual entry$/i.test(line)) continue;

    const cleaned = line
      .replace(/^[-*]\s+/, '')
      .replace(/\*\*(.+?)\*\*/g, '$1')
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replace(/`([^`]+)`/g, '$1')
      .trim();

    if (!cleaned || /^Summary:\s*Pending enrichment\.?$/i.test(cleaned)) continue;
    if (/^Rating:\s*Unknown$/i.test(cleaned)) continue;

    collected.push(cleaned);
    if (collected.join(' · ').length >= 165 || collected.length >= 2) break;
  }

  const joined = collected.join(' · ');
  if (joined.length > 220) {
    return `${joined.slice(0, 217).trimEnd()}…`;
  }
  return joined || 'Saved Vault/Intake card — open to inspect full notes.';
}

function isPrivateBookingUrl(url) {
  return /^https?:\/\/bookings\.motormec\.ae\//i.test(url || '');
}

function sanitizePublicText(text) {
  if (!text) return text;
  return text
    // Redact private booking URLs
    .replace(/https?:\/\/bookings\.motormec\.ae\/[^\s)>"']+/gi, '[booking link redacted]')
    // Redact booking reference numbers
    .replace(/\bref\s+MM-[A-Z0-9-]+\b/gi, 'ref [redacted]')
    // Redact advisor personal mobile number
    .replace(/(advisor\s+[A-Za-z]+\s+)0\d{2}\s*\d{3}\s*\d{4}/gi, '$1[phone redacted]')
    // Normalize local Windows home paths (e.g. C:\Users\<user>\...) to ~/
    .replace(/[A-Za-z]:\\Users\\[^\\/\s'"`]+\\/g, '~/')
    .replace(/\\/g, (m, offset, str) => {
      // Only convert backslashes that belong to a previously normalized ~/ path segment
      const before = str.slice(Math.max(0, offset - 60), offset);
      return /~\/[^\s'"`]*$/.test(before) ? '/' : m;
    });
}

function extractUrls(meta, body) {
  const urls = {};
  const allUrls = [...body.matchAll(/https?:\/\/[^\s)>"']+/g)].map((m) =>
    m[0].replace(/[.,;]+$/, '')
  );

  if (meta.source_url && /^https?:\/\//i.test(meta.source_url) && !isPrivateBookingUrl(meta.source_url)) {
    urls.source = meta.source_url;
  }
  if (meta.project_repo && /^https?:\/\//i.test(meta.project_repo)) {
    urls.repo = meta.project_repo;
  } else {
    const gh = allUrls.find((u) => /github\.com\/[^/]+\/[^/]+/i.test(u));
    if (gh) urls.repo = gh;
  }

  if (meta.imdb_id) {
    urls.imdb = `https://www.imdb.com/title/${meta.imdb_id}/`;
  } else {
    const imdb = allUrls.find((u) => /imdb\.com\/title\//i.test(u));
    if (imdb) urls.imdb = imdb;
  }

  const maps = allUrls.find((u) =>
    /(maps\.google\.|google\.com\/maps|maps\.app\.goo\.gl)/i.test(u)
  );
  if (maps) urls.maps = maps;

  const steam = [meta.source_url, ...allUrls].find(
    (u) => u && /store\.steampowered\.com/i.test(u)
  );
  if (steam) urls.steam = steam;

  return urls;
}

function extractExtraDetails(meta, body) {
  const details = {};

  const priceLine = body.match(/Price:\s*(.+)/i);
  if (meta.price_seen) {
    details.price = meta.price_seen;
  } else if (priceLine) {
    details.price = priceLine[1].trim();
  }

  const yearMatch = body.match(/Type:\s*(?:movie|series|film|show)\s*\((\d{4})\)/i);
  if (yearMatch) details.year = yearMatch[1];

  const castMatch = body.match(/Cast\/Director:\s*(.+)/i);
  if (castMatch && !/^Unknown$/i.test(castMatch[1].trim())) {
    details.cast = castMatch[1].trim();
  }

  const ratingMatch = body.match(/Rating:\s*(.+)/i);
  if (ratingMatch && !/^Unknown$/i.test(ratingMatch[1].trim())) {
    details.rating = ratingMatch[1].trim();
  }

  if (meta.city) details.city = meta.city;
  if (meta.area) details.area = meta.area;
  if (meta.brand) details.brand = meta.brand;
  if (meta.media_type) details.mediaType = meta.media_type;
  if (meta.imdb_id) details.imdbId = meta.imdb_id;
  if (meta.started_at) details.startedAt = meta.started_at;
  if (meta.completed_at) details.completedAt = meta.completed_at;
  // Intentionally omit raw local workstation project_path from public payload

  return details;
}

export function buildCardsData(sourceDir, outputPath) {
  const manifestPath = path.join(sourceDir, 'manifest.json');
  const manifest = fs.existsSync(manifestPath)
    ? JSON.parse(fs.readFileSync(manifestPath, 'utf8'))
    : {};

  const cards = [];
  const shelfCounts = {};

  for (const shelf of SHELF_DEFINITIONS) {
    const shelfPath = path.join(sourceDir, shelf.id);
    const driveMap = new Map((manifest[shelf.id] || []).map((entry) => [entry.name, entry]));
    shelfCounts[shelf.id] = 0;

    if (!fs.existsSync(shelfPath)) continue;

    const files = fs
      .readdirSync(shelfPath)
      .filter((f) => f.endsWith('.md') && !IGNORED_FILES.has(f))
      .sort();

    for (const filename of files) {
      const raw = fs.readFileSync(path.join(shelfPath, filename), 'utf8');
      const { meta, body: rawBody } = parseFrontmatter(raw);
      const body = sanitizePublicText(rawBody);
      const driveEntry = driveMap.get(filename);

      const title = (meta.title && meta.title.trim()) || extractHeading(body, filename);
      const created =
        meta.created ||
        meta.date_added ||
        (filename.match(/^(\d{4}-\d{2}-\d{2})-/)?.[1]) ||
        (driveEntry?.createdTime ? driveEntry.createdTime.slice(0, 10) : '2026-12-15');
      const status = (meta.status && String(meta.status).trim()) || shelf.defaultStatus;
      const tags = [
        ...(Array.isArray(meta.tags) ? meta.tags : []),
        ...(Array.isArray(meta.stack_hint) ? meta.stack_hint : []),
      ]
        .map((t) => t.trim())
        .filter(Boolean);
      const uniqueTags = [...new Set(tags)];

      const urls = extractUrls(meta, body);
      if (driveEntry?.webViewLink) {
        urls.drive = driveEntry.webViewLink;
      }

      const id = `${shelf.id}/${filename.replace(/\.md$/i, '')}`
        .toLowerCase()
        .replace(/[^a-z0-9/_-]+/g, '-');

      cards.push({
        id,
        shelf: shelf.id,
        shelfLabel: shelf.label,
        filename,
        title,
        type: meta.type || shelf.shortLabel.toLowerCase(),
        status,
        rawStatus: meta.status || null,
        priority: meta.priority || null,
        confidence: meta.confidence || null,
        category: meta.category || null,
        platform: meta.platform || (meta.imdb_id ? 'imdb' : 'manual'),
        created,
        modifiedAt: driveEntry?.modifiedTime || null,
        tags: uniqueTags,
        summary: sanitizePublicText(extractSummary(meta, body)),
        details: extractExtraDetails(meta, body),
        urls,
        body,
      });
      shelfCounts[shelf.id] += 1;
    }
  }

  cards.sort((a, b) => {
    if (b.created !== a.created) return b.created.localeCompare(a.created);
    return a.title.localeCompare(b.title);
  });

  const payload = {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    vaultDriveFolderId: '1F7W1ZYW2o4iQartFfRaWZhulOJ_6j3jO',
    totalCards: cards.length,
    activeCards: cards.filter((c) => c.shelf !== '99_Archive').length,
    shelves: SHELF_DEFINITIONS.map((s) => ({
      ...s,
      count: shelfCounts[s.id] || 0,
    })),
    cards,
  };

  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  fs.writeFileSync(outputPath, JSON.stringify(payload, null, 2) + '\n', 'utf8');
  return payload;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const sourceDir = process.argv[2] || '/tmp/vault-intake-raw';
  const outputPath = process.argv[3] || path.join(ROOT, 'data', 'cards.json');
  const result = buildCardsData(sourceDir, outputPath);
  console.log(
    `Built ${result.totalCards} cards (${result.activeCards} active, ${result.totalCards - result.activeCards} archived) -> ${path.relative(ROOT, outputPath)}`
  );
  for (const s of result.shelves) {
    console.log(`  ${s.id.padEnd(18)} ${String(s.count).padStart(3)} cards`);
  }
}
