/**
 * The smallest window/document that InputManager needs in order to bind.
 * Headless by design: we drive the manager by pushing synthetic events
 * through the captured listeners rather than by faking a whole DOM.
 */
export function installFakeDom() {
  const listeners = new Map();

  const target = {
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(fn);
    },
    removeEventListener(type, fn) { listeners.get(type)?.delete(fn); },
  };

  const doc = {
    ...target,
    pointerLockElement: null,
    exitPointerLock() { doc.pointerLockElement = null; },
  };

  const prev = { window: globalThis.window, document: globalThis.document };
  globalThis.window = target;
  globalThis.document = doc;

  const el = {
    requestPointerLock() { doc.pointerLockElement = el; },
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }),
    addEventListener: target.addEventListener,
    removeEventListener: target.removeEventListener,
  };

  return {
    el,
    document: doc,
    /** Fire an event at every listener registered for `type`. */
    fire(type, event = {}) {
      for (const fn of listeners.get(type) ?? []) fn(event);
    },
    restore() {
      globalThis.window = prev.window;
      globalThis.document = prev.document;
      listeners.clear();
    },
  };
}

/** A minimal flat world, matching the interface EnvironmentInterference wants. */
export function testWorld(colliders = [], { gravity = 22, ceiling = 95 } = {}) {
  return {
    gravity,
    arenaRadius: 120,
    ceiling,
    colliders,
    groundHeight: () => 0,
  };
}

/**
 * The presets now ship with equipment, because a machine you cannot dash or
 * shoot with is not a fair starting point. Tests about "a machine with no
 * plates" need one anyway, so they strip them back off.
 */
export function stripEquips(assembly) {
  for (const p of assembly.equips()) assembly.remove(p.id);
  return assembly;
}


/**
 * A document real enough to build a panel in.
 *
 * `installFakeDom` above is deliberately tiny: it exists so InputManager can
 * bind, and it has no elements at all. Every screen in `src/ui` builds itself
 * out of `h()`, which wants createElement, attributes, classes, children and
 * listeners — so none of those screens could be tested, and thirteen modules
 * and nine thousand lines had nothing exercising them.
 *
 * This is not jsdom and does not try to be. There is no layout, no cascade
 * and no rendering. What it does have is the parts a panel actually uses:
 * a tree you can walk, attributes and classes you can read back, and events
 * that reach their handlers and bubble.
 */
export function installDom() {
  class ClassList {
    constructor(el) { this._el = el; }

    get _set() {
      return new Set((this._el.className || '').split(/\s+/).filter(Boolean));
    }

    _write(set) { this._el.className = [...set].join(' '); }

    add(...names) { const s = this._set; names.forEach((n) => s.add(n)); this._write(s); }

    remove(...names) { const s = this._set; names.forEach((n) => s.delete(n)); this._write(s); }

    toggle(name, force) {
      const s = this._set;
      const on = force === undefined ? !s.has(name) : !!force;
      if (on) s.add(name); else s.delete(name);
      this._write(s);
      return on;
    }

    contains(name) { return this._set.has(name); }
  }

  class Node {
    constructor(tag) {
      this.tagName = String(tag).toUpperCase();
      this.nodeType = 1;
      this.children = [];
      this.parentNode = null;
      this.attributes = new Map();
      this.className = '';
      this.style = {};
      this.dataset = {};
      this.hidden = false;
      this.disabled = false;
      this.value = '';
      this.checked = false;
      this._text = '';
      this._listeners = new Map();
      this.classList = new ClassList(this);
    }

    get textContent() {
      if (this.children.length === 0) return this._text;
      return this.children.map((c) => c.textContent).join('');
    }

    set textContent(v) { this.children = []; this._text = String(v); }

    // Enough of innerHTML for panels that write a line of markup: the text
    // is kept, the tags are not parsed. Anything relying on parsing should
    // be building with h() instead, which is what the rest of the app does.
    get innerHTML() { return this._html ?? this.textContent; }

    set innerHTML(v) { this._html = String(v); this.children = []; this._text = String(v).replace(/<[^>]*>/g, ''); }

    setAttribute(k, v) {
      this.attributes.set(k, String(v));
      if (k === 'class') this.className = String(v);
      /*
       * A real input's `value` attribute seeds its `value` property, and
       * `h()` sets everything it is not told otherwise about through
       * setAttribute. Without this a field built with a value in hand read
       * back empty, and a test asking "did it remember the address" got the
       * shim's answer rather than the app's.
       */
      if (k === 'value') this.value = String(v);
      if (k === 'checked') this.checked = v !== false && v !== 'false';
      if (k === 'disabled') this.disabled = v !== false && v !== 'false';
    }

    getAttribute(k) { return this.attributes.has(k) ? this.attributes.get(k) : null; }

    removeAttribute(k) { this.attributes.delete(k); }

    hasAttribute(k) { return this.attributes.has(k); }

    append(...kids) {
      for (const kid of kids) {
        if (kid === null || kid === undefined) continue;
        const node = kid.nodeType ? kid : new Text(String(kid));
        node.parentNode = this;
        this.children.push(node);
      }
    }

    appendChild(kid) { this.append(kid); return kid; }

    removeChild(kid) {
      const i = this.children.indexOf(kid);
      if (i >= 0) { this.children.splice(i, 1); kid.parentNode = null; }
      return kid;
    }

    remove() { this.parentNode?.removeChild(this); }

    replaceChildren(...kids) { this.children = []; this.append(...kids); }

    addEventListener(type, fn) {
      if (!this._listeners.has(type)) this._listeners.set(type, new Set());
      this._listeners.get(type).add(fn);
    }

    removeEventListener(type, fn) { this._listeners.get(type)?.delete(fn); }

    /** Fire an event here and let it bubble, the way a click does. */
    dispatchEvent(event) {
      const ev = { target: this, preventDefault() {}, stopPropagation() {}, ...event };
      let node = this;
      while (node) {
        for (const fn of node._listeners.get(ev.type) ?? []) fn.call(node, ev);
        node = node.parentNode;
      }
      return true;
    }

    click() { return this.dispatchEvent({ type: 'click' }); }

    focus() { installDom.active = this; }

    blur() { if (installDom.active === this) installDom.active = null; }

    /** Depth-first, so a panel can be searched the way a person reads it. */
    * walk() {
      for (const c of this.children) {
        if (c.nodeType === 1) { yield c; yield* c.walk(); }
      }
    }

    querySelectorAll(sel) {
      const want = String(sel).trim();
      const out = [];
      for (const el of this.walk()) {
        if (want.startsWith('.') ? el.classList.contains(want.slice(1))
          : el.tagName === want.toUpperCase()) out.push(el);
      }
      return out;
    }

    querySelector(sel) { return this.querySelectorAll(sel)[0] ?? null; }

    getBoundingClientRect() { return { left: 0, top: 0, width: 200, height: 40 }; }

    /**
     * A 2D context that answers everything and draws nothing.
     *
     * Panels that paint — the machine portraits on the sortie screen, the
     * colour wheel — ask any element for one, so it lives on the node rather
     * than on a canvas subclass. Nothing here records: a test that cares
     * what was painted should hand in its own recorder, the way the read-out
     * test does.
     */
    getContext() {
      if (this._ctx) return this._ctx;
      this._ctx = new Proxy({}, {
        get: (_t, k) => {
          if (k === 'canvas') return this;
          if (k === 'createLinearGradient' || k === 'createRadialGradient'
            || k === 'createConicGradient') return () => ({ addColorStop() {} });
          if (k === 'createPattern') return () => null;
          if (k === 'measureText') return (v) => ({ width: String(v).length * 6 });
          // Real pixel buffers, because anything that paints one reads it
          // straight back — the colour wheel builds its face this way.
          if (k === 'getImageData' || k === 'createImageData') {
            return (a, b, c, d) => {
              // getImageData(x, y, w, h) and createImageData(w, h) both land
              // here, so the size is whichever pair of numbers came last.
              const w = Math.max(1, Math.round(c ?? a ?? 1));
              const hgt = Math.max(1, Math.round(d ?? b ?? 1));
              return { width: w, height: hgt, data: new Uint8ClampedArray(w * hgt * 4) };
            };
          }
          if (k === 'toDataURL') return () => 'data:,';
          return () => {};
        },
        set: () => true,
      });
      return this._ctx;
    }

    toDataURL() { return 'data:,'; }

    setPointerCapture() {}

    releasePointerCapture() {}

    /** Three's controls ask an element which document it belongs to. */
    getRootNode() { return globalThis.document; }

    contains(node) {
      for (const el of this.walk()) if (el === node) return true;
      return false;
    }

    scrollIntoView() {}
  }

  class Text {
    constructor(v) { this.nodeType = 3; this._text = String(v); this.parentNode = null; }

    get textContent() { return this._text; }

    set textContent(v) { this._text = String(v); }
  }

  const body = new Node('body');
  const doc = new Node('#document');
  doc.body = body;
  doc.nodeType = 9;
  doc.createElement = (tag) => new Node(tag);
  doc.createTextNode = (v) => new Text(v);
  doc.createDocumentFragment = () => new Node('fragment');
  doc.getElementById = () => null;
  doc.querySelector = (s) => body.querySelector(s);
  doc.querySelectorAll = (s) => body.querySelectorAll(s);
  doc.documentElement = new Node('html');
  doc.pointerLockElement = null;
  doc.exitPointerLock = () => { doc.pointerLockElement = null; };

  const win = new Node('window');
  win.devicePixelRatio = 1;
  win.innerWidth = 1280;
  win.innerHeight = 720;
  win.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
  win.requestAnimationFrame = (fn) => { fn(0); return 0; };
  win.cancelAnimationFrame = () => {};
  win.getComputedStyle = () => ({ getPropertyValue: () => '' });
  win.localStorage = (() => {
    const store = new Map();
    return {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k),
      clear: () => store.clear(),
      get length() { return store.size; },
      key: (i) => [...store.keys()][i] ?? null,
    };
  })();

  const prev = {
    window: globalThis.window,
    document: globalThis.document,
    localStorage: globalThis.localStorage,
  };
  globalThis.window = win;
  globalThis.document = doc;
  globalThis.localStorage = win.localStorage;

  return {
    window: win,
    document: doc,
    body,
    /** Every element under `root` whose text contains `s`. */
    findByText(s, root = body) {
      const out = [];
      for (const el of root.walk()) {
        if (el.textContent.includes(s)) out.push(el);
      }
      return out;
    },
    restore() {
      globalThis.window = prev.window;
      globalThis.document = prev.document;
      globalThis.localStorage = prev.localStorage;
    },
  };
}
