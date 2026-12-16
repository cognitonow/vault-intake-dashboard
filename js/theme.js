/**
 * Two-state OS-respecting color scheme toggle.
 * Follows Modern Web Guidance (`dark-mode-toggle`):
 * - Updates `<meta name="color-scheme">` which CSS maps back onto `:root`.
 * - Stores explicit overrides only when diverging from system preference.
 * - Removes stored override when returning to system preference.
 * - Syncs across tabs via `storage` event without retroactively clearing on OS change.
 */

const STORAGE_KEY = 'color-scheme';
const darkMedia = window.matchMedia('(prefers-color-scheme: dark)');

function getMetaElement() {
  return document.querySelector('meta[name="color-scheme"]');
}

function getStoredScheme() {
  try {
    const val = localStorage.getItem(STORAGE_KEY);
    return val === 'light' || val === 'dark' ? val : null;
  } catch {
    return null;
  }
}

function applyScheme(stored) {
  const meta = getMetaElement();
  if (!meta) return;
  meta.content = stored ?? 'light dark';
}

function getRenderedScheme() {
  return getStoredScheme() ?? (darkMedia.matches ? 'dark' : 'light');
}

export function initThemeToggle(button) {
  applyScheme(getStoredScheme());

  button?.addEventListener('click', () => {
    const currentRendered = getRenderedScheme();
    const target = currentRendered === 'dark' ? 'light' : 'dark';
    const systemScheme = darkMedia.matches ? 'dark' : 'light';

    let nextStored = null;
    if (target !== systemScheme) {
      nextStored = target;
      try {
        localStorage.setItem(STORAGE_KEY, target);
      } catch {}
    } else {
      try {
        localStorage.removeItem(STORAGE_KEY);
      } catch {}
    }

    applyScheme(nextStored);
  });

  window.addEventListener('storage', (event) => {
    if (event.key === STORAGE_KEY) {
      applyScheme(getStoredScheme());
    }
  });
}
