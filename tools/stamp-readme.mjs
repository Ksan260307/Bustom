// ============================================================
//  The numbers in the README, counted rather than typed.
//
//      node tools/stamp-readme.mjs          rewrite them
//      node tools/stamp-readme.mjs --check  fail if they are stale
//
//  ---- why
//
//  The README said "1,214 tests". The next commit made it 1,219, and the
//  one after that 1,229, and nobody was going to notice — a number written
//  by hand in prose goes wrong on the first change after it was written and
//  then stays wrong, quietly, in the first document anybody reads.
//
//  This project already decided that question once, for the help screen:
//  the arena list, the weapon table and the control legend are all
//  GENERATED from the data, on the stated grounds that a hand-written
//  explanation is a lie within a week. The README was making exactly the
//  mistake the help screen was designed not to make.
//
//  It also carries a second set of numbers nobody had: how big the thing
//  actually is. The asset kit grew by 9 MB when two tracks were added and
//  the bundle grew by 5 MB when source maps were turned on — both of those
//  were right, and no line anywhere added them up.
//
//  Marked regions, so the prose around them stays hand-written:
//
//      <!-- counted:tests -->…<!-- /counted:tests -->
// ============================================================
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(HERE, '..');

/** A count with thousands separators, the way the prose writes them. */
const n = (v) => v.toLocaleString('en-US');

function walk(dir, hit, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, hit, out);
    else if (hit(e.name)) out.push(p);
  }
  return out;
}

/**
 * How many tests there are.
 *
 * Counted by asking vitest, not by counting `it(` — a test inside a
 * commented-out block is not a test, and `it.each` is several. `vitest
 * list` prints one line per test, `file > describe > name`.
 *
 * It leaves out whatever would be skipped, and eight tests skip themselves
 * where the asset kit has not been fetched. So this counted 1,776 on the
 * machine that stamps the README and 1,768 on CI, which told every push
 * that the README was stale. BLOSTOM_COUNT asks for those to be listed
 * wherever this runs; nothing is executed either way.
 */
function testCount() {
  const out = execFileSync(
    process.execPath,
    [path.join(ROOT, 'node_modules/vitest/vitest.mjs'), 'list'],
    {
      cwd: ROOT,
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'ignore'],
      env: { ...process.env, BLOSTOM_COUNT: '1' },
    },
  );
  const lines = out.split('\n').map((l) => l.trim()).filter((l) => l.includes(' > '));
  const files = new Set(lines.map((l) => l.split(' > ')[0]));
  return { tests: lines.length, files: files.size };
}

/**
 * How many smoke checks the shell run makes.
 *
 * They live in two arrays of `['name', fn]` pairs — one that runs in the
 * main process and one in the page — so the count is the rows in both.
 */
function smokeCount() {
  const src = fs.readFileSync(path.join(ROOT, 'tests/smoke/smoke.cjs'), 'utf8');
  let total = 0;
  for (const name of ['CHECKS', 'MAIN_CHECKS']) {
    const at = src.indexOf(`const ${name} = [`);
    if (at < 0) continue;
    const end = src.indexOf('\n];', at);
    total += (src.slice(at, end).match(/^\s{2}\[\s*'/gm) ?? []).length;
  }
  return total;
}

/** How many messages the catalogue answers. */
async function stringCount() {
  const { EN } = await import(
    pathToFileURL(path.join(ROOT, 'src/ui/strings.en.js')).href
  );
  return Object.keys(EN).length;
}

/** Bytes under a directory, or 0 if it is not there. */
function bytes(dir) {
  let total = 0;
  for (const f of walk(path.join(ROOT, dir), () => true)) total += fs.statSync(f).size;
  return total;
}

const mb = (b) => (b / 1024 / 1024).toFixed(1);

function sizes() {
  const kit = bytes('public/kit');
  const dist = bytes('dist');
  const maps = walk(path.join(ROOT, 'dist'), (f) => f.endsWith('.map'))
    .reduce((t, f) => t + fs.statSync(f).size, 0);
  return { kit, dist, maps };
}

const REGIONS = {
  tests: () => {
    const { tests, files } = testCount();
    return `${n(tests)}件（${files}ファイル）`;
  },
  smoke: () => `${smokeCount()}件`,
  strings: async () => `${n(await stringCount())}件`,
  size: () => {
    const s = sizes();
    if (!s.dist) return '（`npm run build` のあとで計測されます）';
    const rows = [
      ['アセットキット `public/kit/`', s.kit],
      ['ビルド `dist/`', s.dist],
      ['うちソースマップ', s.maps],
    ];
    return rows.map(([k, v]) => `| ${k} | ${mb(v)} MB |`).join('\n');
  },
};

/**
 * Which regions a `--check` is allowed to fail on.
 *
 * The sizes are read off `dist/` and `public/kit/`, and neither is in the
 * repository — a machine that has not built, or has not fetched the asset
 * kit, would read zero and be told the README is stale when it is not.
 * The counts that come from SOURCE are a different matter: those are the
 * same everywhere, and stale is stale.
 */
const CHECKED = new Set(['tests', 'smoke', 'strings']);

async function stamp(text, only = null) {
  let out = text;
  const seen = [];
  for (const [name, make] of Object.entries(REGIONS)) {
    if (only && !only.has(name)) continue;
    const open = `<!-- counted:${name} -->`;
    const close = `<!-- /counted:${name} -->`;
    if (!out.includes(open)) continue;
    // EVERY occurrence. The test count appears twice in this README and the
    // first version of this stamped the first one, which is the same
    // failure as writing it by hand with extra steps.
    const value = await make();
    let from = 0;
    for (;;) {
      const i = out.indexOf(open, from);
      if (i < 0) break;
      const j = out.indexOf(close, i);
      if (j < 0) throw new Error(`${name}: opened and never closed`);
      out = out.slice(0, i + open.length) + value + out.slice(j);
      from = i + open.length + value.length + close.length;
      seen.push(name);
    }
  }
  return { out, seen };
}

const file = path.join(ROOT, 'README.md');
const before = fs.readFileSync(file, 'utf8');
if (process.argv.includes('--check')) {
  const { out, seen } = await stamp(before, CHECKED);
  if (out === before) {
    console.log(`README is current (${seen.length} counted regions).`);
  } else {
    console.log('README is out of date. Run: node tools/stamp-readme.mjs');
    process.exitCode = 1;
  }
} else {
  const { out, seen } = await stamp(before);
  fs.writeFileSync(file, out);
  console.log(`stamped ${seen.length} regions: ${seen.join(', ')}`);
}
