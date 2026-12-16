# Vault Intake — Cards Dashboard

A fast, zero-build editorial dashboard for browsing, filtering, and triaging all of Kai's **`Vault/Intake/`** cards across Projects, Movies & TV, Gaming, Locations, Shopping, Recipes, Cars, Health & Fitness, Music, and Archive.

> **Live Dashboard:** https://cognitonow.github.io/vault-intake-dashboard/
> **Public-safe sync:** Private booking links, reference numbers, personal advisor phone numbers, and local workstation paths are automatically redacted during `npm run build:data` / `npm run sync` and enforced by `npm test`.

## Synced Shelf Snapshot (73 Cards)

| Shelf | Cards | Primary Lifecycle |
|---|---:|---|
| `01_Projects` | 25 | `needs_triage` → `approved` → `in_progress` → `ready_for_review` → `done` |
| `03_Locations` | 19 | `want-to-visit` → `visited` |
| `06_Gaming` | 14 | `to-try` → `playing` → `completed` |
| `05_Movies_TV` | 8 | `queued` → `watching` → `watched` |
| `02_Shopping` | 2 | `wishlist` → `bought` |
| `04_Recipes` | 2 | `to-try` → `made` |
| `07_Cars` | 1 | `watching` |
| `08_Health_Fitness` | 0 | Ready for first card |
| `09_Music` | 0 | Ready for first card |
| `99_Archive` | 2 | `archived` (toggleable in sidebar) |

## Features

- **Shelf Navigation & Distribution Bar:** Jump between all 10 Vault/Intake shelves with live counts and clickable proportional bars.
- **Three Views:** **Grid** (responsive editorial cards with smart IMDb / Steam / Maps / GitHub / Drive links), **Board** (status pipeline columns), and **List** (compact scannable table).
- **Instant Search & Faceted Filters:** Full-text search across titles, tags, stack hints, cast, cities, and full card notes, plus dynamic status pills, priority, source platform, and sorting.
- **Full Card Reader & Local Triage:** Click any card to open its full rendered Markdown in a native `<dialog>`, step through cards with `←` / `→`, pin favorites, or update statuses locally (`localStorage`) with one-click JSON export.
- **Light & Dark Theme:** Follows your OS preference by default (`color-scheme: light dark`) with a persistent two-state toggle.

## Keyboard Shortcuts

- `/` — Focus search
- `G` / `B` / `L` — Switch between **Grid**, **Board**, and **List** views
- `←` / `→` — Navigate previous / next card while detail dialog is open
- `Esc` — Close open dialog or mobile sidebar

## Local Usage & Refreshing from Drive

```bash
# Serve locally at http://localhost:4173
npm run dev

# Run integrity, syntax, and secret-hygiene verification
npm test

# Re-sync cards from Google Drive Vault/Intake (requires gdrive CLI)
npm run sync
```

## Deploying

Because this app uses plain static HTML, CSS, ES modules, and `data/cards.json`, it deploys with zero build step on **GitHub Pages** (workflow included at `.github/workflows/pages.yml`), **Vercel**, or **Firebase Hosting**.
