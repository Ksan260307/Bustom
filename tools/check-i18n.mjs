// ============================================================
//  Which strings the game asks for, and which the catalogue answers.
//
//      node tools/check-i18n.mjs           what is missing
//      node tools/check-i18n.mjs --stale   entries nothing asks for any more
//      node tools/check-i18n.mjs --dump    every id, grouped by file
//
//  This is the price of using the Japanese text as the message id: editing
//  the Japanese quietly orphans its translation. Paid by a script rather
//  than by somebody noticing a mixed screen after release.
//
//  Exits non-zero when anything is missing, so CI can hold the line.
//
//  ---- what this used to look for, and why that was not enough
//
//  It found two things: `t('…')` calls, and Japanese inside SIX FILES NAMED
//  IN A LIST — the tables whose text is reached through a variable, as in
//  `t(EQUIP_META[kind].label)`, where no `t('…')` anywhere names the string.
//
//  A named list only ever knows about the files somebody remembered to
//  name. It reported "missing: 0" while the stage editor sat outside every
//  one of them, and it would have gone on reporting zero for any new file
//  for as long as nobody thought to add it — which is the failure mode of
//  every allowlist ever written. "Zero" meant "zero in the places I was
//  told to look", and it did not say so.
//
//  So it is the other way round now. EVERY Japanese string literal anywhere
//  under src/ has to be accounted for: translated, or excused by name with
//  a reason written down next to it. Adding a file to the game can no
//  longer quietly add an untranslated screen; it can only produce a
//  failure that has to be answered one way or the other.
// ============================================================
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { stringLiterals } from './jsstrings.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(HERE, '..');
const SRC = path.join(ROOT, 'src');

/** A `t(` sitting immediately before a literal is a message being asked for. */
const ASKING = /\bt\(\s*$/;

/** Hiragana, katakana, or a CJK ideograph. */
const JP = /[぀-ゟ゠-ヿ一-鿿]/;

/**
 * Files whose Japanese is deliberately NOT translated, and why.
 *
 * Every entry here is a decision somebody made on purpose. An entry with no
 * reason beside it is an entry that should not be here.
 */
const EXCUSED = [
  {
    match: (rel) => rel === 'src/ui/i18n.js' || rel.startsWith('src/ui/strings'),
    why: 'the catalogue itself: these ARE the translations',
  },
  {
    match: (rel) => rel.startsWith('src/stage/'),
    why: 'the stage editor is a developer tool, excluded from the shipped '
       + 'build (see package.json build.files) and written in English '
       + 'throughout. It has no Japanese of its own; what it does show is '
       + 'the arena names, read straight out of the game data',
  },
];

function excuseFor(rel) {
  return EXCUSED.find((e) => e.match(rel));
}

function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (e.name.endsWith('.js')) out.push(p);
  }
  return out;
}

/**
 * Every string literal in a file that has Japanese in it.
 *
 * A template literal with a `${}` in it is not a message id and cannot be
 * one — the id would change with the value — so those are left alone.
 */
function japaneseIn(src) {
  return stringLiterals(src)
    .filter((lit) => JP.test(lit.value) && !lit.interpolated)
    .map((lit) => lit.value);
}

async function main() {
  // A Windows path is not a URL, and the ESM loader only takes URLs.
  const { EN } = await import(pathToFileURL(path.join(ROOT, 'src/ui/strings.en.js')).href);

  const asked = new Map();          // msgid -> first file that asks
  const excused = new Map();        // rel -> how many it was let off

  for (const f of walk(SRC)) {
    const rel = path.relative(ROOT, f).replace(/\\/g, '/');
    const src = fs.readFileSync(f, 'utf8');

    const off = excuseFor(rel);
    if (off) {
      const n = japaneseIn(src).length;
      if (n) excused.set(rel, n);
      continue;
    }

    // Asked for by name — `t('…')` — in whatever alphabet. Two of the
    // message ids are pure format strings with no words in them at all
    // (`{0}: {1}`), and those still need an entry the day some language
    // wants the pieces in a different order.
    for (const lit of stringLiterals(src)) {
      if (lit.interpolated) continue;
      if (!ASKING.test(src.slice(Math.max(0, lit.start - 12), lit.start))) continue;
      if (!asked.has(lit.value)) asked.set(lit.value, rel);
    }
    // ...and asked for by sitting in the file at all. A table's label is
    // displayed through a variable and no `t('…')` names it; so is a
    // machine's one-line description, which is exactly the kind of thing
    // the old named list did not know about until it broke.
    for (const id of japaneseIn(src)) if (!asked.has(id)) asked.set(id, rel);
  }

  const missing = [...asked].filter(([id]) => EN[id] === undefined);
  const stale = Object.keys(EN).filter((id) => !asked.has(id));

  if (process.argv.includes('--dump')) {
    const byFile = new Map();
    for (const [id, rel] of asked) {
      if (!byFile.has(rel)) byFile.set(rel, []);
      byFile.get(rel).push(id);
    }
    for (const [rel, ids] of byFile) {
      console.log(`\n### ${rel}  (${ids.length})`);
      for (const id of ids) console.log(id);
    }
    return;
  }

  if (process.argv.includes('--stale')) {
    console.log(`entries nothing asks for: ${stale.length}`);
    stale.forEach((id) => console.log('  ', JSON.stringify(id)));
    return;
  }

  console.log(`asked for : ${asked.size}`);
  console.log(`translated: ${asked.size - missing.length}`);
  console.log(`missing   : ${missing.length}`);
  if (stale.length) console.log(`stale     : ${stale.length}  (run with --stale)`);
  // Said out loud, every run. A number that counts only what it was told to
  // look at should say what it did not look at.
  for (const [rel, n] of excused) {
    console.log(`excused   : ${rel}  (${n})  — ${excuseFor(rel).why}`);
  }

  if (missing.length) {
    const byFile = new Map();
    for (const [id, rel] of missing) {
      if (!byFile.has(rel)) byFile.set(rel, []);
      byFile.get(rel).push(id);
    }
    for (const [rel, ids] of byFile) {
      console.log(`\n  // ---- ${rel}  (${ids.length})`);
      for (const id of ids) console.log(`  ${JSON.stringify(id)}: '',`);
    }
    process.exitCode = 1;
  }
}

main();
