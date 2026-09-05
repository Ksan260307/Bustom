import { describe, it, expect } from 'vitest';
import path from 'node:path';
import { inside, sameApp, mayOpenExternally } from '../electron/guards.js';

// ============================================================
//  The first tests the shell has ever had.
//
//  1,214 lines of `electron/` and nothing checking any of it, because every
//  file in there imports `electron` and a test process has no `electron` to
//  import. That is a reason those files are hard to test; it was not a
//  reason these three decisions were, and they are the ones that decide
//  what a page is allowed to reach.
//
//  All three were `startsWith`, or nearly. A prefix is not a boundary.
// ============================================================

const DIST = path.resolve('/app/dist');
const at = (rel) => path.join(DIST, rel);

describe('is this path inside that directory', () => {
  it('says yes to the build', () => {
    expect(inside(DIST, at('index.html'))).toBe(true);
    expect(inside(DIST, at('assets/main-abc123.js'))).toBe(true);
    expect(inside(DIST, at('kit/sfx/ui-move.ogg'))).toBe(true);
  });

  it('says no to the sibling directory that beat the old check', () => {
    /*
     * The whole reason this function exists. With DIST = /app/dist,
     * `file.startsWith(DIST)` is TRUE of /app/dist-stage/main.js, because
     * the string /app/dist is a prefix of it — and `dist-stage` is a real
     * directory in every working copy, holding a second built program.
     */
    expect(inside(DIST, at('../dist-stage/main.js'))).toBe(false);
    expect(inside(DIST, at('../dist-backup/index.html'))).toBe(false);
    // And the plain traversal the old check did stop.
    expect(inside(DIST, at('../../secrets.txt'))).toBe(false);
  });

  it('says no to the directory itself', () => {
    // Not a file, and nothing to serve.
    expect(inside(DIST, DIST)).toBe(false);
  });

  it('says no to somewhere else entirely', () => {
    expect(inside(DIST, path.resolve('/etc/passwd'))).toBe(false);
    expect(inside(DIST, path.resolve('/app/package.json'))).toBe(false);
  });
});

describe('is this URL the app itself', () => {
  const HOME = 'game://app/index.html';

  it('says yes to the page and what sits beside it', () => {
    expect(sameApp('game://app/index.html', HOME)).toBe(true);
    expect(sameApp('game://app/assets/main.js', HOME)).toBe(true);
  });

  it('says no to another origin under the same scheme', () => {
    expect(sameApp('game://elsewhere/index.html', HOME)).toBe(false);
  });

  it('says no to the port that merely starts the same way', () => {
    /*
     * The dev-server case. `url.startsWith('http://localhost:3000')` is
     * true of `http://localhost:30000/`, which is a different server on a
     * different port — and in dev that string is what the check used.
     */
    const dev = 'http://localhost:3000';
    expect(sameApp('http://localhost:3000/index.html', dev)).toBe(true);
    expect(sameApp('http://localhost:30000/evil', dev)).toBe(false);
    expect(sameApp('http://localhost:3000.example.com/', dev)).toBe(false);
  });

  it('says no to anything it cannot read', () => {
    // A URL this cannot parse is a URL nobody should be navigated to.
    for (const bad of ['', 'not a url', null, undefined, 'javascript:alert(1)']) {
      expect(sameApp(bad, HOME), String(bad)).toBe(false);
    }
  });
});

describe('may the game open this in the player’s browser', () => {
  it('says no to everything, because the game links nowhere', () => {
    // The shipped list is empty on purpose. This is what the handler used
    // to allow: anything at all that began with http.
    expect(mayOpenExternally('https://example.com/', [])).toBe(false);
    expect(mayOpenExternally('http://anything.at.all/', [])).toBe(false);
  });

  it('says yes only to a host somebody wrote down', () => {
    const hosts = ['blostom.example'];
    expect(mayOpenExternally('https://blostom.example/credits', hosts)).toBe(true);
    expect(mayOpenExternally('https://evil.test/', hosts)).toBe(false);
    // A subdomain is a different host and is not implied by the parent.
    expect(mayOpenExternally('https://x.blostom.example/', hosts)).toBe(false);
  });

  it('says no to schemes that are not the web', () => {
    const hosts = ['blostom.example'];
    for (const url of [
      'file:///etc/passwd',
      'javascript:alert(1)',
      'ms-msdt:/id',
      'game://app/index.html',
    ]) {
      expect(mayOpenExternally(url, hosts), url).toBe(false);
    }
  });

  it('says no to a string that is not a URL', () => {
    expect(mayOpenExternally('https://blostom.example evil', ['blostom.example'])).toBe(false);
    expect(mayOpenExternally('', ['blostom.example'])).toBe(false);
  });
});
