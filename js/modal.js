/**
 * Native <dialog> controller with Modern Web Guidance top-layer exit fallback
 * (`animate-to-from-top-layer`) and safe DOM-node Markdown rendering.
 */

let supportsDisplayTransition;

function canTransitionDisplay() {
  if (supportsDisplayTransition !== undefined) return supportsDisplayTransition;
  if (!window.CSS?.supports?.('transition-behavior', 'allow-discrete') || !document.body) {
    return false;
  }
  const probe = document.createElement('div');
  probe.style.cssText = 'transition: display 1s allow-discrete !important; display: block;';
  document.body.appendChild(probe);
  getComputedStyle(probe).display;
  probe.style.display = 'none';
  supportsDisplayTransition = getComputedStyle(probe).display === 'block';
  probe.remove();
  return supportsDisplayTransition;
}

function supportsTopLayerExit() {
  return Boolean(window.CSS?.supports?.('overlay', 'auto') && canTransitionDisplay());
}

export async function closeTopLayerDialog(dialog) {
  if (!dialog.open) return;

  if (!supportsTopLayerExit()) {
    dialog.setAttribute('data-closing', '');
    const animations = dialog.getAnimations({ subtree: true });
    if (animations.length > 0) {
      await Promise.race([
        Promise.allSettled(animations.map((a) => a.finished)),
        new Promise((resolve) => setTimeout(resolve, 600)),
      ]);
    }
    if (!dialog.hasAttribute('data-closing')) return;
    dialog.removeAttribute('data-closing');
  }

  dialog.close();
}

function isSafeHttpUrl(raw) {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function appendInlineNodes(parent, text) {
  // Tokenize markdown links, inline code, bold text, and bare URLs safely without innerHTML
  const tokenPattern =
    /(\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)|`([^`]+)`|\*\*([^*]+)\*\*|(https?:\/\/[^\s)>"']+))/g;
  let lastIndex = 0;
  let match;

  while ((match = tokenPattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parent.appendChild(document.createTextNode(text.slice(lastIndex, match.index)));
    }

    if (match[2] && match[3] && isSafeHttpUrl(match[3])) {
      const a = document.createElement('a');
      a.href = match[3];
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.textContent = match[2];
      parent.appendChild(a);
    } else if (match[4]) {
      const code = document.createElement('code');
      code.textContent = match[4];
      parent.appendChild(code);
    } else if (match[5]) {
      const strong = document.createElement('strong');
      strong.textContent = match[5];
      parent.appendChild(strong);
    } else if (match[6]) {
      const cleanUrl = match[6].replace(/[.,;]+$/, '');
      const trailing = match[6].slice(cleanUrl.length);
      if (isSafeHttpUrl(cleanUrl)) {
        const a = document.createElement('a');
        a.href = cleanUrl;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        a.textContent = cleanUrl.replace(/^https?:\/\/(www\.)?/, '').slice(0, 62);
        if (cleanUrl.replace(/^https?:\/\/(www\.)?/, '').length > 62) {
          a.textContent += '…';
        }
        parent.appendChild(a);
        if (trailing) parent.appendChild(document.createTextNode(trailing));
      } else {
        parent.appendChild(document.createTextNode(match[0]));
      }
    }

    lastIndex = tokenPattern.lastIndex;
  }

  if (lastIndex < text.length) {
    parent.appendChild(document.createTextNode(text.slice(lastIndex)));
  }
}

export function renderMarkdownSafe(markdown, container) {
  container.replaceChildren();
  const lines = (markdown || '').replace(/\r\n/g, '\n').split('\n');
  let listEl = null;
  let inCodeBlock = false;
  let codeLines = [];

  const flushList = () => {
    if (listEl) {
      container.appendChild(listEl);
      listEl = null;
    }
  };

  for (let i = 0; i < lines.length; i += 1) {
    const rawLine = lines[i];
    const trimmed = rawLine.trim();

    if (trimmed.startsWith('```')) {
      flushList();
      if (inCodeBlock) {
        const pre = document.createElement('pre');
        const code = document.createElement('code');
        code.textContent = codeLines.join('\n');
        pre.appendChild(code);
        container.appendChild(pre);
        inCodeBlock = false;
        codeLines = [];
      } else {
        inCodeBlock = true;
        codeLines = [];
      }
      continue;
    }

    if (inCodeBlock) {
      codeLines.push(rawLine);
      continue;
    }

    // Skip top-level H1 since the dialog header displays the card title
    if (/^#\s+/.test(trimmed) && i < 3) {
      continue;
    }

    if (!trimmed) {
      flushList();
      continue;
    }

    if (/^##\s+/.test(trimmed)) {
      flushList();
      const h3 = document.createElement('h3');
      h3.textContent = trimmed.replace(/^##\s+/, '');
      container.appendChild(h3);
      continue;
    }

    if (/^###\s+/.test(trimmed)) {
      flushList();
      const h4 = document.createElement('h4');
      h4.textContent = trimmed.replace(/^###\s+/, '');
      container.appendChild(h4);
      continue;
    }

    if (/^[-*]\s+/.test(trimmed)) {
      if (!listEl) listEl = document.createElement('ul');
      const li = document.createElement('li');
      appendInlineNodes(li, trimmed.replace(/^[-*]\s+/, ''));
      listEl.appendChild(li);
      continue;
    }

    flushList();
    const p = document.createElement('p');
    appendInlineNodes(p, trimmed);
    container.appendChild(p);
  }

  flushList();

  if (inCodeBlock && codeLines.length) {
    const pre = document.createElement('pre');
    const code = document.createElement('code');
    code.textContent = codeLines.join('\n');
    pre.appendChild(code);
    container.appendChild(pre);
  }
}

export function bindDialogCloseBehaviors(dialog, closeButton, onAfterClose) {
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault();
    closeTopLayerDialog(dialog);
  });

  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) {
      closeTopLayerDialog(dialog);
    }
  });

  closeButton?.addEventListener('click', () => {
    closeTopLayerDialog(dialog);
  });

  dialog.addEventListener('close', () => {
    dialog.removeAttribute('data-closing');
    onAfterClose?.();
  });
}
