// ============================================================
//  The two questions the shell asks about a URL, on their own.
//
//  1,214 lines of `electron/` and not one test, because every file in it
//  imports `electron` and a test process has no `electron` to import. The
//  parts that are worth testing are not the ones that need it: whether a
//  resolved path is really inside a directory, and whether a URL is the
//  app itself, are string questions with right answers.
//
//  Both were being answered with `startsWith`, and both were wrong in the
//  same way — a prefix is not a boundary:
//
//      C:\app\dist-stage\main.js      starts with  C:\app\dist
//      http://localhost:30000/evil    starts with  http://localhost:3000
//
//  The first one matters most, because `dist-stage` is a real directory in
//  every working copy and the check it defeats is the one standing between
//  a page and the player's disk.
// ============================================================
import path from 'node:path';

/**
 * Is `file` really inside `dir`?
 *
 * `path.relative` answers the question that was being asked: what you have
 * to do to get from the directory to the file. If that starts by going up,
 * or is an absolute path (a different drive on Windows), the file is not
 * inside it. An empty answer means they are the same place, which is not
 * a file and not something to serve.
 *
 * @param {string} dir  an absolute, already-resolved directory
 * @param {string} file an absolute, already-resolved path
 */
export function inside(dir, file) {
  const rel = path.relative(dir, file);
  return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel);
}

/**
 * Is this URL the app itself?
 *
 * Scheme, host and path — not a string prefix, and NOT `origin`. The built
 * game is served as one page under a custom scheme; a dev server serves a
 * whole tree. Both are "the same place" only if the scheme and host match
 * exactly and the path is under the directory the home page sits in.
 *
 * `origin` looks like the right field and is not: for any scheme the URL
 * standard does not call special — which is every custom scheme, including
 * this game's `game:` — it is the string "null". So `game://app/x` and
 * `game://elsewhere/x` have the SAME origin, and comparing origins would
 * have let one stand for the other. Chromium happens to give a registered
 * standard scheme a real origin, but a guard that depends on which engine
 * is parsing it is a guard that is right by luck.
 *
 * Anything unparseable is not the app. A URL this cannot read is a URL
 * nobody should be navigated to.
 *
 * @param {string} url
 * @param {string} home where the app lives
 */
export function sameApp(url, home) {
  try {
    const a = new URL(url);
    const b = new URL(home);
    if (a.protocol !== b.protocol || a.host !== b.host) return false;
    const dir = b.pathname.replace(/[^/]*$/, '');
    return a.pathname.startsWith(dir);
  } catch {
    return false;
  }
}

/**
 * May the game open this in the player's browser?
 *
 * The handler used to be `if (/^https?:/.test(url)) shell.openExternal(url)`
 * — the page's own string, handed to the operating system — under a comment
 * saying "nothing in this game navigates anywhere". The comment was right.
 *
 * `hosts` is empty in the shipped build, because the game links nowhere.
 * It exists so that adding one is a visible decision.
 *
 * @param {string} url
 * @param {string[]} hosts
 */
export function mayOpenExternally(url, hosts) {
  if (!Array.isArray(hosts) || !hosts.length) return false;
  try {
    const u = new URL(url);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return false;
    return hosts.includes(u.hostname);
  } catch {
    return false;
  }
}
