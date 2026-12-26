// ============================================================
//  What every window of cards does: the shelf of machines, and the catalogue
//  of what goes on one.
//
//  A word to look for, the arrows to go about with, and pictures that are
//  taken when somebody is looking. One of each, because a window that is
//  browsed like the last one is a window nobody has to learn.
// ============================================================

/** The same word however it was typed: ろけっと, ﾛｹｯﾄ, ROCKET, rocket. */
export function plainWord(s) {
  return String(s ?? '').normalize('NFKC').toLowerCase()
    .replace(/[\u3041-\u3096]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0x60))
    .replace(/[\s・\-_]/g, '');
}

/** The arrows go to the card that is over there, whatever row it is in. */
export function walkCards(e, list) {
  const way = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
  const from = document.activeElement;
  if (!way || !from?.classList?.contains('shelfcard')) return;
  e.preventDefault();
  const mid = (el) => {
    const r = el.getBoundingClientRect();
    return [r.left + r.width / 2, r.top + r.height / 2];
  };
  const [x, y] = mid(from);
  let best = null;
  let least = Infinity;
  for (const card of list.querySelectorAll('.shelfcard')) {
    const [cx, cy] = mid(card);
    const along = (cx - x) * way[0] + (cy - y) * way[1];
    const aside = Math.abs((cx - x) * way[1]) + Math.abs((cy - y) * way[0]);
    if (along < 4) continue;
    // Sideways stays in its row.
    if (way[0] && aside > 4) continue;
    const far = along + aside * 0.5;
    if (far < least) { least = far; best = card; }
  }
  best?.focus();
  best?.scrollIntoView?.({ block: 'nearest' });
}

/**
 * In the box a word is typed into: out of it, and from it to what it found.
 *
 * @param {KeyboardEvent} e
 * @param {{ search: HTMLInputElement, list: HTMLElement, render: Function, close: Function }} it
 */
export function typedIn(e, { search, list, render, close }) {
  if (e.key === 'Escape') {
    e.preventDefault();
    e.stopPropagation();
    if (search.value) { search.value = ''; render(); } else close();
    return;
  }
  if (e.key !== 'ArrowDown' && e.key !== 'Enter') return;
  // Enter is also how a word is finished, in Japanese.
  if (e.isComposing) return;
  e.preventDefault();
  e.stopPropagation();
  const cards = list.querySelectorAll('.shelfcard');
  if (e.key === 'Enter' && cards.length === 1) cards[0].click(); else cards[0]?.focus();
}

/**
 * Pictures, taken when they are looked at.
 *
 * Two hundred parts stood up and photographed are some seconds, and so are a
 * hundred machines, and nobody has scrolled past most of them yet.
 */
export class Album {
  /** @param {HTMLElement} list what it is scrolled in */
  constructor(list) {
    this.list = list;
    this.watch = null;
  }

  /** @param {() => void} take what to do when this canvas comes into view */
  add(canvas, take) {
    if (typeof IntersectionObserver === 'undefined') { take(); return canvas; }
    this.watch ??= new IntersectionObserver((seen) => {
      for (const s of seen) {
        if (!s.isIntersecting) continue;
        this.watch?.unobserve(s.target);
        s.target.take?.();
      }
    }, { root: this.list, rootMargin: '200px' });
    canvas.take = take;
    this.watch.observe(canvas);
    return canvas;
  }

  /** The cards are about to be others. */
  clear() {
    this.watch?.disconnect();
    this.watch = null;
  }
}
