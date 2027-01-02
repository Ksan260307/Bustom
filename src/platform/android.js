// ============================================================
//  The third home: a telephone, with the game as an app on it.
//
//  The app is this same build inside one full-screen web view. Three things
//  a browser does for a page have nobody to do them there — put a file where
//  it can be found, put text on the clipboard, and go back a step — so the
//  app does them, and this is where the two sides meet.
//
//  In a browser and on the desktop every one of these does what it always
//  did, so nothing that calls them has to ask where it is.
//
//  The other side is android/java/app/blostom/game/MainActivity.java.
// ============================================================

/** The app's half, or null everywhere else. Read fresh, like `bridge()`. */
export function shell() { return globalThis.blostomShell ?? null; }

/** True when the game is the app, and not a page in a browser. */
export function inApp() { return shell() !== null; }

/**
 * Whether what does the pointing here is a finger, as far as can be told
 * before anything has been touched. The app is on a telephone, whatever else
 * is plugged into it.
 */
export function underGlass() {
  if (inApp() && globalThis.navigator?.maxTouchPoints !== 0) return true;
  try {
    return typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  } catch {
    return false;
  }
}

/** What is in a file, as the letters a web view can hand across. */
function lettersOf(blob) {
  return new Promise((done, fail) => {
    const r = new FileReader();
    r.onload = () => done(String(r.result).split(',')[1] ?? '');
    r.onerror = () => fail(r.error);
    r.readAsDataURL(blob);
  });
}

/**
 * Give the player a file.
 *
 * @param {string} name
 * @param {Blob} blob
 * @returns {Promise<'saved'|'asked'|'failed'|'browser'>} 'asked': the phone
 *   has put up its own screen to choose where, and has the rest of it
 */
export async function saveFile(name, blob) {
  const app = shell();
  if (app) {
    try {
      return app.save(name, blob.type || 'application/octet-stream', await lettersOf(blob));
    } catch {
      return 'failed';
    }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  return 'browser';
}

/**
 * Put text on the clipboard. Refused, it throws, and the caller selects the
 * text instead.
 */
export async function copyText(text) {
  const app = shell();
  if (app) app.copy(text);
  else await navigator.clipboard.writeText(text);
}

/**
 * Who answers the phone's own Back key.
 *
 * @param {() => boolean} step false where there is nothing further back, and
 *   the app steps aside
 */
export function onBack(step) { globalThis.goBack = step; }
