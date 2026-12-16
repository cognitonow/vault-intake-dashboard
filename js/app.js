import { initThemeToggle } from './theme.js';
import { bindDialogCloseBehaviors, closeTopLayerDialog, renderMarkdownSafe } from './modal.js';

const STORAGE_OVERRIDES_KEY = 'vault-intake-status-overrides-v1';
const STORAGE_PINS_KEY = 'vault-intake-pinned-cards-v1';

const SHELF_COLOR_VARS = {
  projects: { ink: 'var(--shelf-projects)', bg: 'var(--shelf-projects-bg)' },
  media: { ink: 'var(--shelf-media)', bg: 'var(--shelf-media-bg)' },
  gaming: { ink: 'var(--shelf-gaming)', bg: 'var(--shelf-gaming-bg)' },
  locations: { ink: 'var(--shelf-locations)', bg: 'var(--shelf-locations-bg)' },
  shopping: { ink: 'var(--shelf-shopping)', bg: 'var(--shelf-shopping-bg)' },
  recipes: { ink: 'var(--shelf-recipes)', bg: 'var(--shelf-recipes-bg)' },
  cars: { ink: 'var(--shelf-cars)', bg: 'var(--shelf-cars-bg)' },
  health: { ink: 'var(--shelf-health)', bg: 'var(--shelf-health-bg)' },
  music: { ink: 'var(--shelf-music)', bg: 'var(--shelf-music-bg)' },
  archive: { ink: 'var(--shelf-archive)', bg: 'var(--shelf-archive-bg)' },
};

const PRIORITY_RANK = { high: 3, medium: 2, low: 1 };

const state = {
  dataset: null,
  shelvesById: new Map(),
  activeShelf: 'all',
  includeArchive: false,
  search: '',
  statusFilter: 'all',
  priorityFilter: 'all',
  platformFilter: 'all',
  onlyPinned: false,
  sort: 'newest',
  view: 'grid',
  overrides: loadJsonStorage(STORAGE_OVERRIDES_KEY, {}),
  pinned: new Set(loadJsonStorage(STORAGE_PINS_KEY, [])),
  filteredCards: [],
  activeModalCardId: null,
};

const el = {
  sidebar: document.getElementById('shelf-sidebar'),
  sidebarScrim: document.getElementById('sidebar-scrim'),
  openSidebarBtn: document.getElementById('open-sidebar-btn'),
  closeSidebarBtn: document.getElementById('close-sidebar-btn'),
  shelfNav: document.getElementById('shelf-nav'),
  syncStamp: document.getElementById('sync-stamp'),
  includeArchiveCheckbox: document.getElementById('include-archive-checkbox'),
  activeShelfTitle: document.getElementById('active-shelf-title'),
  activeShelfDesc: document.getElementById('active-shelf-desc'),
  triageActions: document.getElementById('triage-actions'),
  overridesCount: document.getElementById('overrides-count'),
  exportOverridesBtn: document.getElementById('export-overrides-btn'),
  resetOverridesBtn: document.getElementById('reset-overrides-btn'),
  themeToggleBtn: document.getElementById('theme-toggle-btn'),
  statShowing: document.getElementById('stat-showing'),
  statTriage: document.getElementById('stat-triage'),
  statReview: document.getElementById('stat-review'),
  statPinned: document.getElementById('stat-pinned'),
  metricsRow: document.getElementById('metrics-row'),
  distributionBar: document.getElementById('distribution-bar'),
  distributionLegend: document.getElementById('distribution-legend'),
  searchInput: document.getElementById('search-input'),
  priorityFilter: document.getElementById('priority-filter'),
  platformFilter: document.getElementById('platform-filter'),
  sortSelect: document.getElementById('sort-select'),
  statusPills: document.getElementById('status-pills'),
  cardsContainer: document.getElementById('cards-container'),
  emptyState: document.getElementById('empty-state'),
  emptyStateTitle: document.getElementById('empty-state-title'),
  emptyStateBody: document.getElementById('empty-state-body'),
  clearFiltersBtn: document.getElementById('clear-filters-btn'),
  dialog: document.getElementById('card-dialog'),
  dialogShelf: document.getElementById('dialog-shelf'),
  dialogDate: document.getElementById('dialog-date'),
  dialogEditedBadge: document.getElementById('dialog-edited-badge'),
  dialogTitle: document.getElementById('dialog-title'),
  dialogPrevBtn: document.getElementById('dialog-prev-btn'),
  dialogNextBtn: document.getElementById('dialog-next-btn'),
  dialogPinBtn: document.getElementById('dialog-pin-btn'),
  dialogCloseBtn: document.getElementById('dialog-close-btn'),
  dialogStatusSelect: document.getElementById('dialog-status-select'),
  dialogLinks: document.getElementById('dialog-links'),
  dialogMetaGrid: document.getElementById('dialog-meta-grid'),
  dialogTags: document.getElementById('dialog-tags'),
  dialogMarkdown: document.getElementById('dialog-markdown'),
  dialogFilename: document.getElementById('dialog-filename'),
  dialogCopyMdBtn: document.getElementById('dialog-copy-md-btn'),
  toast: document.getElementById('toast'),
};

let toastTimer = null;

function loadJsonStorage(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function saveJsonStorage(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {}
}

function showToast(message) {
  if (!el.toast) return;
  el.toast.textContent = message;
  el.toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.toast.hidden = true;
  }, 2400);
}

function getEffectiveStatus(card) {
  return state.overrides[card.id] ?? card.status;
}

function getStatusTone(status) {
  if (!status) return 'neutral';
  if (status === 'needs_triage') return 'triage';
  if (['ready_for_review', 'done', 'watched', 'visited', 'completed', 'bought', 'made'].includes(status)) {
    return 'review';
  }
  if (['approved', 'in_progress', 'watching', 'playing'].includes(status)) {
    return 'active';
  }
  return 'neutral';
}

function formatStatusLabel(status) {
  return String(status || 'unassigned').replace(/[_-]+/g, ' ');
}

function getShelfTheme(shelfId) {
  const shelf = state.shelvesById.get(shelfId);
  return SHELF_COLOR_VARS[shelf?.accent] || SHELF_COLOR_VARS.archive;
}

function setMobileSidebar(open) {
  el.sidebar.classList.toggle('is-open', open);
  el.sidebarScrim.hidden = !open;
  el.openSidebarBtn?.setAttribute('aria-expanded', String(open));
}

function getBaseScopedCards() {
  if (!state.dataset) return [];
  return state.dataset.cards.filter((card) => {
    if (state.activeShelf === 'all') {
      return state.includeArchive || card.shelf !== '99_Archive';
    }
    return card.shelf === state.activeShelf;
  });
}

function computeFilteredCards() {
  const scoped = getBaseScopedCards();
  const q = state.search.trim().toLowerCase();

  const filtered = scoped.filter((card) => {
    const status = getEffectiveStatus(card);

    if (state.onlyPinned && !state.pinned.has(card.id)) return false;
    if (state.statusFilter !== 'all' && status !== state.statusFilter) return false;
    if (state.priorityFilter !== 'all' && (card.priority || 'none') !== state.priorityFilter) {
      return false;
    }
    if (state.platformFilter !== 'all' && (card.platform || 'manual') !== state.platformFilter) {
      return false;
    }

    if (q) {
      const haystack = [
        card.title,
        card.shelfLabel,
        card.summary,
        card.category,
        card.platform,
        status,
        ...(card.tags || []),
        card.details?.city,
        card.details?.area,
        card.details?.brand,
        card.details?.cast,
        card.details?.imdbId,
        card.details?.price,
        card.body,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();

      return haystack.includes(q);
    }

    return true;
  });

  filtered.sort((a, b) => {
    // Keep pinned cards gently prioritized only if not sorting strictly by title
    if (state.sort === 'title') {
      return a.title.localeCompare(b.title);
    }
    if (state.sort === 'oldest') {
      return a.created.localeCompare(b.created) || a.title.localeCompare(b.title);
    }
    if (state.sort === 'priority') {
      const pDiff = (PRIORITY_RANK[b.priority] || 0) - (PRIORITY_RANK[a.priority] || 0);
      if (pDiff !== 0) return pDiff;
      return b.created.localeCompare(a.created) || a.title.localeCompare(b.title);
    }
    return b.created.localeCompare(a.created) || a.title.localeCompare(b.title);
  });

  state.filteredCards = filtered;
  return filtered;
}

function renderSidebar() {
  const frag = document.createDocumentFragment();
  const activeCount = state.includeArchive
    ? state.dataset.totalCards
    : state.dataset.activeCards;

  const allBtn = createShelfNavButton({
    id: 'all',
    label: 'All Intake Cards',
    count: activeCount,
    dotColor: 'var(--accent-primary)',
    isEmpty: false,
  });
  frag.appendChild(allBtn);

  const activeHeader = document.createElement('div');
  activeHeader.className = 'shelf-nav-section';
  activeHeader.textContent = 'Shelves';
  frag.appendChild(activeHeader);

  for (const shelf of state.dataset.shelves) {
    if (shelf.id === '99_Archive') continue;
    const theme = getShelfTheme(shelf.id);
    frag.appendChild(
      createShelfNavButton({
        id: shelf.id,
        label: shelf.label,
        count: shelf.count,
        dotColor: theme.ink,
        isEmpty: shelf.count === 0,
      })
    );
  }

  const archiveShelf = state.shelvesById.get('99_Archive');
  if (archiveShelf) {
    const archHeader = document.createElement('div');
    archHeader.className = 'shelf-nav-section';
    archHeader.textContent = 'Archive';
    frag.appendChild(archHeader);

    frag.appendChild(
      createShelfNavButton({
        id: archiveShelf.id,
        label: archiveShelf.label,
        count: archiveShelf.count,
        dotColor: 'var(--shelf-archive)',
        isEmpty: archiveShelf.count === 0,
      })
    );
  }

  el.shelfNav.replaceChildren(frag);
}

function createShelfNavButton({ id, label, count, dotColor, isEmpty }) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = `shelf-btn${isEmpty ? ' is-empty' : ''}`;
  btn.dataset.shelfId = id;
  if (state.activeShelf === id) {
    btn.setAttribute('aria-current', 'page');
  }

  const left = document.createElement('span');
  left.className = 'shelf-btn-left';

  const dot = document.createElement('span');
  dot.className = 'shelf-dot';
  dot.style.setProperty('--shelf-dot-color', dotColor);
  dot.setAttribute('aria-hidden', 'true');

  const lbl = document.createElement('span');
  lbl.className = 'shelf-btn-label';
  lbl.textContent = label;

  left.append(dot, lbl);

  const countSpan = document.createElement('span');
  countSpan.className = 'shelf-btn-count';
  countSpan.textContent = String(count);

  btn.append(left, countSpan);
  btn.addEventListener('click', () => {
    state.activeShelf = id;
    state.statusFilter = 'all';
    state.onlyPinned = false;
    setMobileSidebar(false);
    renderAll();
  });
  return btn;
}

function renderHeaderAndMetrics() {
  if (state.activeShelf === 'all') {
    el.activeShelfTitle.textContent = 'All Intake Cards';
    el.activeShelfDesc.textContent = `${state.dataset.activeCards} active cards across ${state.dataset.shelves.filter((s) => s.id !== '99_Archive' && s.count > 0).length} populated shelves · ${state.dataset.totalCards - state.dataset.activeCards} archived`;
  } else {
    const shelf = state.shelvesById.get(state.activeShelf);
    el.activeShelfTitle.textContent = shelf?.label || state.activeShelf;
    el.activeShelfDesc.textContent = shelf?.description || '';
  }

  const overrideKeys = Object.keys(state.overrides);
  el.triageActions.hidden = overrideKeys.length === 0;
  el.overridesCount.textContent = String(overrideKeys.length);

  const allActiveCards = state.dataset.cards.filter((c) => c.shelf !== '99_Archive');
  const triageCount = allActiveCards.filter((c) => getEffectiveStatus(c) === 'needs_triage').length;
  const reviewCount = allActiveCards.filter((c) => getEffectiveStatus(c) === 'ready_for_review').length;

  el.statShowing.textContent = String(state.filteredCards.length);
  el.statTriage.textContent = String(triageCount);
  el.statReview.textContent = String(reviewCount);
  el.statPinned.textContent = String(state.pinned.size);

  for (const tile of el.metricsRow.querySelectorAll('.metric-tile')) {
    const mode = tile.dataset.quickFilter;
    const isActive =
      (mode === 'needs_triage' && state.statusFilter === 'needs_triage') ||
      (mode === 'ready_for_review' && state.statusFilter === 'ready_for_review') ||
      (mode === 'pinned' && state.onlyPinned) ||
      (mode === 'all' && state.statusFilter === 'all' && !state.onlyPinned && !state.search && state.priorityFilter === 'all' && state.platformFilter === 'all');
    tile.classList.toggle('is-active', isActive);
  }
}

function renderDistributionBar() {
  const populated = state.dataset.shelves.filter(
    (s) => s.count > 0 && (state.includeArchive || s.id !== '99_Archive')
  );
  const total = populated.reduce((sum, s) => sum + s.count, 0) || 1;

  const barFrag = document.createDocumentFragment();
  const legFrag = document.createDocumentFragment();

  for (const shelf of populated) {
    const theme = getShelfTheme(shelf.id);
    const pct = (shelf.count / total) * 100;

    const seg = document.createElement('button');
    seg.type = 'button';
    seg.className = 'dist-segment';
    seg.style.flexBasis = `${pct}%`;
    seg.style.background = theme.ink;
    seg.title = `${shelf.label}: ${shelf.count} cards`;
    seg.setAttribute('aria-label', `Filter by ${shelf.label} (${shelf.count} cards)`);
    seg.addEventListener('click', () => {
      state.activeShelf = shelf.id;
      state.statusFilter = 'all';
      state.onlyPinned = false;
      renderAll();
    });
    barFrag.appendChild(seg);

    const item = document.createElement('button');
    item.type = 'button';
    item.className = 'legend-item';
    const dot = document.createElement('span');
    dot.className = 'shelf-dot';
    dot.style.setProperty('--shelf-dot-color', theme.ink);
    dot.setAttribute('aria-hidden', 'true');

    const name = document.createElement('span');
    name.textContent = shelf.shortLabel;

    const cnt = document.createElement('span');
    cnt.className = 'legend-count';
    cnt.textContent = String(shelf.count);

    item.append(dot, name, cnt);
    item.addEventListener('click', () => {
      state.activeShelf = shelf.id;
      state.statusFilter = 'all';
      state.onlyPinned = false;
      renderAll();
    });
    legFrag.appendChild(item);
  }

  el.distributionBar.replaceChildren(barFrag);
  el.distributionLegend.replaceChildren(legFrag);
}

function renderPlatformOptions() {
  const platforms = new Set();
  for (const card of state.dataset.cards) {
    if (card.platform) platforms.add(card.platform);
  }
  const sorted = [...platforms].sort();
  const frag = document.createDocumentFragment();
  const allOpt = document.createElement('option');
  allOpt.value = 'all';
  allOpt.textContent = 'All sources';
  frag.appendChild(allOpt);

  for (const p of sorted) {
    const opt = document.createElement('option');
    opt.value = p;
    opt.textContent = p.charAt(0).toUpperCase() + p.slice(1);
    frag.appendChild(opt);
  }
  el.platformFilter.replaceChildren(frag);
  el.platformFilter.value = state.platformFilter;
}

function renderStatusPills() {
  const scoped = getBaseScopedCards();
  const counts = new Map();
  for (const card of scoped) {
    const st = getEffectiveStatus(card);
    counts.set(st, (counts.get(st) || 0) + 1);
  }

  const orderedStatuses =
    state.activeShelf !== 'all'
      ? (state.shelvesById.get(state.activeShelf)?.statuses || []).filter((s) => counts.has(s))
      : [...counts.keys()].sort((a, b) => (counts.get(b) || 0) - (counts.get(a) || 0));

  for (const st of counts.keys()) {
    if (!orderedStatuses.includes(st)) orderedStatuses.push(st);
  }

  const frag = document.createDocumentFragment();
  frag.appendChild(createStatusPill('all', 'All statuses', scoped.length));
  for (const status of orderedStatuses) {
    frag.appendChild(createStatusPill(status, formatStatusLabel(status), counts.get(status) || 0));
  }
  el.statusPills.replaceChildren(frag);
}

function createStatusPill(value, label, count) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'status-pill';
  btn.setAttribute('aria-pressed', String(state.statusFilter === value));

  const text = document.createElement('span');
  text.textContent = label;

  const num = document.createElement('span');
  num.className = 'status-pill-count';
  num.textContent = String(count);

  btn.append(text, num);
  btn.addEventListener('click', () => {
    state.statusFilter = value;
    renderAll();
  });
  return btn;
}

function getCardQuickLinks(card, limit = 2) {
  const links = [];
  if (card.urls.repo) links.push({ label: 'GitHub', href: card.urls.repo });
  if (card.urls.imdb) links.push({ label: 'IMDb', href: card.urls.imdb });
  if (card.urls.steam) links.push({ label: 'Steam', href: card.urls.steam });
  if (card.urls.maps) links.push({ label: 'Maps', href: card.urls.maps });
  if (card.urls.source && !links.some((l) => l.href === card.urls.source)) {
    links.push({ label: 'Source', href: card.urls.source });
  }
  if (card.urls.drive && links.length < limit) {
    links.push({ label: 'Drive', href: card.urls.drive });
  }
  return links.slice(0, limit);
}

function createPinButton(cardId) {
  const isPinned = state.pinned.has(cardId);
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'pin-mini';
  btn.setAttribute('aria-pressed', String(isPinned));
  btn.setAttribute('aria-label', isPinned ? 'Unpin card' : 'Pin card');
  btn.title = isPinned ? 'Unpin card' : 'Pin card';
  btn.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="${
    isPinned ? 'currentColor' : 'none'
  }" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>`;
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    togglePin(cardId);
  });
  return btn;
}

function createCardElement(card) {
  const article = document.createElement('article');
  article.className = 'card';
  article.dataset.cardId = card.id;

  const shelfTheme = getShelfTheme(card.shelf);
  const status = getEffectiveStatus(card);

  // Header region
  const header = document.createElement('header');
  const metaTop = document.createElement('div');
  metaTop.className = 'card-meta-top';

  const badgesLeft = document.createElement('div');
  badgesLeft.className = 'card-badges-left';

  const shelfTag = document.createElement('span');
  shelfTag.className = 'shelf-tag';
  shelfTag.style.setProperty('--tag-ink', shelfTheme.ink);
  shelfTag.style.setProperty('--tag-bg', shelfTheme.bg);
  shelfTag.textContent = card.shelfLabel;

  const statusBadge = document.createElement('span');
  statusBadge.className = 'status-badge';
  statusBadge.dataset.tone = getStatusTone(status);
  statusBadge.textContent = formatStatusLabel(status);

  badgesLeft.append(shelfTag, statusBadge);
  metaTop.append(badgesLeft, createPinButton(card.id));

  const h3 = document.createElement('h3');
  const openBtn = document.createElement('button');
  openBtn.type = 'button';
  openBtn.className = 'card-open';
  openBtn.textContent = card.title;
  openBtn.addEventListener('click', () => openCardModal(card.id));
  h3.appendChild(openBtn);

  header.append(metaTop, h3);

  // Content region
  const content = document.createElement('div');
  content.className = 'card-content';

  const summary = document.createElement('p');
  summary.className = 'card-summary';
  summary.textContent = card.summary;
  content.appendChild(summary);

  const facts = [];
  if (card.details?.area || card.details?.city) {
    facts.push([card.details.area, card.details.city].filter(Boolean).join(', '));
  }
  if (card.details?.mediaType || card.details?.year) {
    facts.push([card.details.mediaType, card.details.year].filter(Boolean).join(' · '));
  }
  if (card.details?.brand) facts.push(card.details.brand);
  if (card.details?.price) {
    facts.push(card.details.price.length > 42 ? `${card.details.price.slice(0, 40)}…` : card.details.price);
  }
  if (card.category && !facts.includes(card.category)) {
    facts.push(card.category);
  }

  if (facts.length) {
    const factsRow = document.createElement('div');
    factsRow.className = 'card-facts';
    for (const fact of facts.slice(0, 2)) {
      const span = document.createElement('span');
      span.className = 'fact-chip';
      span.textContent = fact;
      factsRow.appendChild(span);
    }
    content.appendChild(factsRow);
  }

  if (card.tags?.length) {
    const tagsRow = document.createElement('div');
    tagsRow.className = 'card-tags';
    for (const tag of card.tags.slice(0, 4)) {
      const chip = document.createElement('span');
      chip.className = 'tag-chip';
      chip.textContent = tag;
      tagsRow.appendChild(chip);
    }
    if (card.tags.length > 4) {
      const more = document.createElement('span');
      more.className = 'tag-chip';
      more.textContent = `+${card.tags.length - 4}`;
      tagsRow.appendChild(more);
    }
    content.appendChild(tagsRow);
  }

  // Footer region
  const footer = document.createElement('footer');
  const dateWrap = document.createElement('span');
  dateWrap.className = 'card-date';
  dateWrap.textContent = card.created;
  if (card.priority === 'high') {
    const prio = document.createElement('span');
    prio.className = 'priority-dot';
    prio.textContent = 'High';
    dateWrap.appendChild(prio);
  }

  const actions = document.createElement('div');
  actions.className = 'card-actions';
  for (const link of getCardQuickLinks(card, 2)) {
    const a = document.createElement('a');
    a.className = 'mini-link';
    a.href = link.href;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.textContent = `${link.label} ↗`;
    actions.appendChild(a);
  }

  footer.append(dateWrap, actions);
  article.append(header, content, footer);
  return article;
}

function renderGridView(cards) {
  el.cardsContainer.className = 'cards-grid';
  const frag = document.createDocumentFragment();
  for (const card of cards) {
    frag.appendChild(createCardElement(card));
  }
  el.cardsContainer.replaceChildren(frag);
}

function renderBoardView(cards) {
  el.cardsContainer.className = 'cards-board';
  const grouped = new Map();

  if (state.activeShelf !== 'all') {
    const shelf = state.shelvesById.get(state.activeShelf);
    for (const st of shelf?.statuses || []) {
      grouped.set(st, []);
    }
  }

  for (const card of cards) {
    const st = getEffectiveStatus(card);
    if (!grouped.has(st)) grouped.set(st, []);
    grouped.get(st).push(card);
  }

  const frag = document.createDocumentFragment();
  for (const [status, colCards] of grouped.entries()) {
    if (state.activeShelf === 'all' && colCards.length === 0) continue;

    const col = document.createElement('section');
    col.className = 'board-column';
    col.setAttribute('aria-label', `${formatStatusLabel(status)} column`);

    const header = document.createElement('div');
    header.className = 'board-column-header';

    const title = document.createElement('h2');
    title.className = 'board-column-title';
    title.textContent = formatStatusLabel(status);

    const cnt = document.createElement('span');
    cnt.className = 'shelf-btn-count';
    cnt.textContent = String(colCards.length);

    header.append(title, cnt);

    const list = document.createElement('div');
    list.className = 'board-column-cards';
    for (const card of colCards) {
      list.appendChild(createCardElement(card));
    }

    col.append(header, list);
    frag.appendChild(col);
  }
  el.cardsContainer.replaceChildren(frag);
}

function renderListView(cards) {
  el.cardsContainer.className = 'cards-list-wrap';
  const table = document.createElement('table');
  table.className = 'cards-table';

  const thead = document.createElement('thead');
  const headRow = document.createElement('tr');
  for (const col of ['Card', 'Shelf', 'Status', 'Details', 'Added', 'Links']) {
    const th = document.createElement('th');
    th.scope = 'col';
    th.textContent = col;
    headRow.appendChild(th);
  }
  thead.appendChild(headRow);

  const tbody = document.createElement('tbody');
  for (const card of cards) {
    const tr = document.createElement('tr');
    const status = getEffectiveStatus(card);
    const theme = getShelfTheme(card.shelf);

    // Title cell
    const tdTitle = document.createElement('td');
    const titleBtn = document.createElement('button');
    titleBtn.type = 'button';
    titleBtn.className = 'table-title-btn';
    titleBtn.textContent = card.title;
    titleBtn.addEventListener('click', () => openCardModal(card.id));

    const sub = document.createElement('span');
    sub.className = 'table-sub';
    sub.textContent = card.summary;
    tdTitle.append(titleBtn, sub);

    // Shelf cell
    const tdShelf = document.createElement('td');
    const shelfTag = document.createElement('span');
    shelfTag.className = 'shelf-tag';
    shelfTag.style.setProperty('--tag-ink', theme.ink);
    shelfTag.style.setProperty('--tag-bg', theme.bg);
    shelfTag.textContent = card.shelfLabel;
    tdShelf.appendChild(shelfTag);

    // Status cell
    const tdStatus = document.createElement('td');
    const statusBadge = document.createElement('span');
    statusBadge.className = 'status-badge';
    statusBadge.dataset.tone = getStatusTone(status);
    statusBadge.textContent = formatStatusLabel(status);
    tdStatus.appendChild(statusBadge);

    // Details cell
    const tdDetails = document.createElement('td');
    const detailBits = [
      card.category,
      card.details?.area || card.details?.city,
      card.details?.year,
      card.priority ? `${card.priority} priority` : null,
    ].filter(Boolean);
    tdDetails.textContent = detailBits.slice(0, 2).join(' · ') || '—';

    // Date cell
    const tdDate = document.createElement('td');
    tdDate.className = 'meta-mono';
    tdDate.textContent = card.created;

    // Links cell
    const tdLinks = document.createElement('td');
    const linksWrap = document.createElement('div');
    linksWrap.className = 'card-actions';
    for (const link of getCardQuickLinks(card, 2)) {
      const a = document.createElement('a');
      a.className = 'mini-link';
      a.href = link.href;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.textContent = `${link.label} ↗`;
      linksWrap.appendChild(a);
    }
    tdLinks.appendChild(linksWrap);

    tr.append(tdTitle, tdShelf, tdStatus, tdDetails, tdDate, tdLinks);
    tbody.appendChild(tr);
  }

  table.append(thead, tbody);
  el.cardsContainer.replaceChildren(table);
}

function renderResults() {
  const cards = computeFilteredCards();
  renderHeaderAndMetrics();

  if (cards.length === 0) {
    el.cardsContainer.replaceChildren();
    el.emptyState.hidden = false;
    const shelf = state.shelvesById.get(state.activeShelf);
    if (shelf && shelf.count === 0) {
      el.emptyStateTitle.textContent = `${shelf.label} is ready for its first card`;
      el.emptyStateBody.textContent = 'This shelf exists in Vault/Intake and has 0 notes yet.';
    } else {
      el.emptyStateTitle.textContent = 'No matching cards';
      el.emptyStateBody.textContent = 'Try adjusting your search query, status pill, or filters.';
    }
    return;
  }

  el.emptyState.hidden = true;
  if (state.view === 'board') {
    renderBoardView(cards);
  } else if (state.view === 'list') {
    renderListView(cards);
  } else {
    renderGridView(cards);
  }
}

function renderViewButtons() {
  for (const btn of document.querySelectorAll('.view-btn')) {
    btn.setAttribute('aria-pressed', String(btn.dataset.view === state.view));
  }
}

function renderAll() {
  renderSidebar();
  renderDistributionBar();
  renderStatusPills();
  renderViewButtons();
  renderResults();
}

function togglePin(cardId) {
  if (state.pinned.has(cardId)) {
    state.pinned.delete(cardId);
    showToast('Removed pin');
  } else {
    state.pinned.add(cardId);
    showToast('Pinned card');
  }
  saveJsonStorage(STORAGE_PINS_KEY, [...state.pinned]);
  renderResults();
  if (state.activeModalCardId === cardId && el.dialog.open) {
    populateDialog(cardId);
  }
}

function populateDialog(cardId) {
  const card = state.dataset.cards.find((c) => c.id === cardId);
  if (!card) return;

  state.activeModalCardId = cardId;
  const shelf = state.shelvesById.get(card.shelf);
  const theme = getShelfTheme(card.shelf);
  const currentStatus = getEffectiveStatus(card);

  el.dialogShelf.textContent = card.shelfLabel;
  el.dialogShelf.style.setProperty('--tag-ink', theme.ink);
  el.dialogShelf.style.setProperty('--tag-bg', theme.bg);
  el.dialogDate.textContent = `Added ${card.created}`;
  el.dialogEditedBadge.hidden = !Object.hasOwn(state.overrides, card.id);
  el.dialogTitle.textContent = card.title;
  el.dialogFilename.textContent = `${card.shelf}/${card.filename}`;

  const isPinned = state.pinned.has(card.id);
  el.dialogPinBtn.setAttribute('aria-pressed', String(isPinned));
  el.dialogPinBtn.title = isPinned ? 'Unpin card' : 'Pin card';

  // Status selector options for this shelf
  const statusOptions = [...new Set([...(shelf?.statuses || []), card.status, currentStatus])];
  const optFrag = document.createDocumentFragment();
  for (const st of statusOptions) {
    const opt = document.createElement('option');
    opt.value = st;
    opt.textContent = formatStatusLabel(st);
    optFrag.appendChild(opt);
  }
  el.dialogStatusSelect.replaceChildren(optFrag);
  el.dialogStatusSelect.value = currentStatus;

  // Quick links
  const linkFrag = document.createDocumentFragment();
  const linkDefs = [
    { key: 'repo', label: 'GitHub Repo' },
    { key: 'imdb', label: 'IMDb' },
    { key: 'steam', label: 'Steam Store' },
    { key: 'maps', label: 'Google Maps' },
    { key: 'source', label: 'Original Source' },
    { key: 'drive', label: 'Open in Drive' },
  ];
  const seenHrefs = new Set();
  for (const def of linkDefs) {
    const href = card.urls?.[def.key];
    if (!href || seenHrefs.has(href)) continue;
    seenHrefs.add(href);
    const a = document.createElement('a');
    a.className = 'dialog-link-btn';
    a.href = href;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.textContent = `${def.label} ↗`;
    linkFrag.appendChild(a);
  }
  el.dialogLinks.replaceChildren(linkFrag);

  // Structured metadata grid
  const metaPairs = [
    ['Category', card.category],
    ['Priority', card.priority],
    ['Confidence', card.confidence],
    ['Platform', card.platform],
    ['Location', [card.details?.area, card.details?.city].filter(Boolean).join(', ')],
    ['Media', [card.details?.mediaType, card.details?.year].filter(Boolean).join(' · ')],
    ['Cast / Director', card.details?.cast],
    ['Brand', card.details?.brand],
    ['Observed Price', card.details?.price],
    ['IMDb ID', card.details?.imdbId],
  ].filter(([, val]) => Boolean(val));

  const metaFrag = document.createDocumentFragment();
  for (const [k, v] of metaPairs) {
    const wrap = document.createElement('div');
    wrap.className = 'dialog-meta-item';
    const dt = document.createElement('dt');
    dt.textContent = k;
    const dd = document.createElement('dd');
    dd.textContent = String(v);
    wrap.append(dt, dd);
    metaFrag.appendChild(wrap);
  }
  el.dialogMetaGrid.replaceChildren(metaFrag);

  // Tags
  if (card.tags?.length) {
    el.dialogTags.hidden = false;
    const tagFrag = document.createDocumentFragment();
    for (const tag of card.tags) {
      const chip = document.createElement('span');
      chip.className = 'tag-chip';
      chip.textContent = tag;
      tagFrag.appendChild(chip);
    }
    el.dialogTags.replaceChildren(tagFrag);
  } else {
    el.dialogTags.hidden = true;
    el.dialogTags.replaceChildren();
  }

  // Body markdown
  renderMarkdownSafe(card.body, el.dialogMarkdown);

  // Prev / Next state
  const idx = state.filteredCards.findIndex((c) => c.id === cardId);
  el.dialogPrevBtn.disabled = idx <= 0;
  el.dialogNextBtn.disabled = idx === -1 || idx >= state.filteredCards.length - 1;
}

function openCardModal(cardId) {
  populateDialog(cardId);
  if (!el.dialog.open) {
    el.dialog.showModal();
  }
}

function navigateModal(delta) {
  if (!state.activeModalCardId) return;
  const idx = state.filteredCards.findIndex((c) => c.id === state.activeModalCardId);
  const next = state.filteredCards[idx + delta];
  if (next) {
    populateDialog(next.id);
  }
}

function exportLocalOverrides() {
  const entries = Object.entries(state.overrides).map(([id, newStatus]) => {
    const card = state.dataset.cards.find((c) => c.id === id);
    return {
      file: card ? `${card.shelf}/${card.filename}` : id,
      title: card?.title || id,
      previousStatus: card?.status || null,
      newStatus,
    };
  });

  const payload = {
    exportedAt: new Date().toISOString(),
    vaultDriveFolderId: state.dataset.vaultDriveFolderId,
    statusUpdates: entries,
    pinnedCards: [...state.pinned],
  };

  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `vault-intake-triage-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
  showToast(`Exported ${entries.length} local status update(s)`);
}

function bindEvents() {
  initThemeToggle(el.themeToggleBtn);

  bindDialogCloseBehaviors(el.dialog, el.dialogCloseBtn, () => {
    state.activeModalCardId = null;
  });

  el.openSidebarBtn?.addEventListener('click', () => setMobileSidebar(true));
  el.closeSidebarBtn?.addEventListener('click', () => setMobileSidebar(false));
  el.sidebarScrim?.addEventListener('click', () => setMobileSidebar(false));

  el.includeArchiveCheckbox.addEventListener('change', (e) => {
    state.includeArchive = e.target.checked;
    renderAll();
  });

  el.searchInput.addEventListener('input', (e) => {
    state.search = e.target.value;
    renderResults();
  });

  el.priorityFilter.addEventListener('change', (e) => {
    state.priorityFilter = e.target.value;
    renderResults();
  });

  el.platformFilter.addEventListener('change', (e) => {
    state.platformFilter = e.target.value;
    renderResults();
  });

  el.sortSelect.addEventListener('change', (e) => {
    state.sort = e.target.value;
    renderResults();
  });

  for (const btn of document.querySelectorAll('.view-btn')) {
    btn.addEventListener('click', () => {
      state.view = btn.dataset.view;
      renderViewButtons();
      renderResults();
    });
  }

  for (const tile of el.metricsRow.querySelectorAll('.metric-tile')) {
    tile.addEventListener('click', () => {
      const mode = tile.dataset.quickFilter;
      if (mode === 'all') {
        state.activeShelf = 'all';
        state.statusFilter = 'all';
        state.priorityFilter = 'all';
        state.platformFilter = 'all';
        state.onlyPinned = false;
        state.search = '';
        el.searchInput.value = '';
        el.priorityFilter.value = 'all';
        el.platformFilter.value = 'all';
      } else if (mode === 'needs_triage' || mode === 'ready_for_review') {
        state.activeShelf = '01_Projects';
        state.onlyPinned = false;
        state.statusFilter = state.statusFilter === mode ? 'all' : mode;
      } else if (mode === 'pinned') {
        state.onlyPinned = !state.onlyPinned;
      }
      renderAll();
    });
  }

  el.clearFiltersBtn.addEventListener('click', () => {
    state.search = '';
    state.statusFilter = 'all';
    state.priorityFilter = 'all';
    state.platformFilter = 'all';
    state.onlyPinned = false;
    el.searchInput.value = '';
    el.priorityFilter.value = 'all';
    el.platformFilter.value = 'all';
    renderAll();
  });

  el.dialogPrevBtn.addEventListener('click', () => navigateModal(-1));
  el.dialogNextBtn.addEventListener('click', () => navigateModal(1));
  el.dialogPinBtn.addEventListener('click', () => {
    if (state.activeModalCardId) togglePin(state.activeModalCardId);
  });

  el.dialogStatusSelect.addEventListener('change', (e) => {
    const card = state.dataset.cards.find((c) => c.id === state.activeModalCardId);
    if (!card) return;
    const nextStatus = e.target.value;
    if (nextStatus === card.status) {
      delete state.overrides[card.id];
    } else {
      state.overrides[card.id] = nextStatus;
    }
    saveJsonStorage(STORAGE_OVERRIDES_KEY, state.overrides);
    el.dialogEditedBadge.hidden = !Object.hasOwn(state.overrides, card.id);
    renderAll();
    showToast(`Status set to ${formatStatusLabel(nextStatus)}`);
  });

  el.dialogCopyMdBtn.addEventListener('click', async () => {
    const card = state.dataset.cards.find((c) => c.id === state.activeModalCardId);
    if (!card) return;
    try {
      await navigator.clipboard.writeText(card.body);
      showToast('Copied card markdown');
    } catch {
      showToast('Clipboard unavailable in this browser');
    }
  });

  el.exportOverridesBtn.addEventListener('click', exportLocalOverrides);

  el.resetOverridesBtn.addEventListener('click', () => {
    state.overrides = {};
    saveJsonStorage(STORAGE_OVERRIDES_KEY, {});
    renderAll();
    if (state.activeModalCardId && el.dialog.open) {
      populateDialog(state.activeModalCardId);
    }
    showToast('Cleared local status edits');
  });

  document.addEventListener('keydown', (event) => {
    const activeTag = document.activeElement?.tagName;
    const isTyping = activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT';

    if (el.dialog.open) {
      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        navigateModal(-1);
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        navigateModal(1);
      }
      return;
    }

    if (!isTyping && event.key === '/') {
      event.preventDefault();
      el.searchInput.focus();
      el.searchInput.select();
    } else if (!isTyping && event.key.toLowerCase() === 'g') {
      state.view = 'grid';
      renderViewButtons();
      renderResults();
    } else if (!isTyping && event.key.toLowerCase() === 'b') {
      state.view = 'board';
      renderViewButtons();
      renderResults();
    } else if (!isTyping && event.key.toLowerCase() === 'l') {
      state.view = 'list';
      renderViewButtons();
      renderResults();
    } else if (event.key === 'Escape' && el.sidebar.classList.contains('is-open')) {
      setMobileSidebar(false);
    }
  });
}

async function bootstrap() {
  bindEvents();
  try {
    const res = await fetch('./data/cards.json');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const dataset = await res.json();
    state.dataset = dataset;
    state.shelvesById = new Map(dataset.shelves.map((s) => [s.id, s]));

    if (dataset.generatedAt) {
      const stamp = new Date(dataset.generatedAt);
      el.syncStamp.textContent = `${dataset.totalCards} cards · ${stamp.toISOString().slice(0, 10)}`;
    }

    renderPlatformOptions();
    renderAll();
  } catch (err) {
    el.activeShelfDesc.textContent = `Could not load data/cards.json (${err.message})`;
    el.emptyState.hidden = false;
    el.emptyStateTitle.textContent = 'Unable to load Vault Intake data';
    el.emptyStateBody.textContent = 'Run a local server (npm run dev) or open via GitHub Pages so data/cards.json can be fetched.';
  }
}

bootstrap();
