// ============================================================
//  Can the text be read?
//
//      node tools/check-contrast.mjs          report
//      node tools/check-contrast.mjs --all    show every rule, not only the
//                                             ones that fail
//
//  The palette was never the problem. Against the page ground:
//
//      --dim   #7c93a8   6.22:1
//      --fg    #d7e6f4  15.58:1
//
//  Both comfortable. What was on top of them was not: fifteen of the
//  twenty-nine `opacity` rules in style.css were 0.5 or under, and opacity
//  multiplies. At 0.45 the ordinary text colour lands at 3.77:1 and the dim
//  one at 2.11:1 — under the 3:1 that WCAG asks for large text, let alone
//  the 4.5:1 it asks for body text.
//
//  ---- the rule this holds
//
//  Opacity is for decoration. Text gets a COLOUR, at full strength, and if
//  it needs to be quieter than `--dim` then `--dim` is the wrong token and
//  a quieter one should exist. A rule that dims text with alpha is dimming
//  it by an amount nobody computed.
//
//  Exits non-zero when text falls under the floor, so CI can hold it.
// ============================================================
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(HERE, '..');
const CSS = path.join(ROOT, 'src/ui/style.css');

/** WCAG AA: body text, and the concession for large or bold text. */
export const AA_BODY = 4.5;
export const AA_LARGE = 3.0;

const hex = (h) => {
  let s = String(h).replace('#', '').trim();
  if (s.length === 3) s = s.split('').map((c) => c + c).join('');
  return [0, 2, 4].map((i) => parseInt(s.slice(i, i + 2), 16));
};
const channel = (c) => {
  const v = c / 255;
  return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
};
const luminance = ([r, g, b]) => 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);

/** How far apart two colours are, 1 (identical) to 21 (black on white). */
export function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** What `fg` looks like drawn at `alpha` over `bg`. */
export const composite = (fg, bg, alpha) => fg.map((c, i) => c * alpha + bg[i] * (1 - alpha));

/** The interface's own variables, read out of the stylesheet. */
export function tokensFrom(css) {
  const out = {};
  for (const m of css.matchAll(/--([\w-]+):\s*(#[0-9a-fA-F]{3,8})\s*;/g)) out[m[1]] = m[2];
  return out;
}

/**
 * Every rule that dims something, and what it leaves behind.
 *
 * A block counts as TEXT when it sets type properties or its selector names
 * something that is read. Decoration — a resize grip, a disabled button's
 * whole box — is measured and reported but not held to the floor, because
 * "this control is off" is a state and not a sentence.
 */
export function fadedRules(css) {
  const tokens = tokensFrom(css);
  const bg = hex(tokens.bg ?? '#070a10');
  const fg = hex(tokens.fg ?? '#d7e6f4');
  const dim = hex(tokens.dim ?? '#7c93a8');
  const out = [];
  for (const [, selector, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const m = body.match(/(?:^|[;\s])opacity:\s*(0?\.\d+|0|1)\s*;/);
    if (!m) continue;
    const alpha = Number(m[1]);
    // 1 is not dimmed, and 0 is not text: a toast at rest and a folded
    // panel are HIDDEN, which is a state rather than something unreadable.
    if (alpha >= 1 || alpha === 0) continue;
    // Comments run into the selector when they sit above a rule; the part
    // after the last `*/` is the selector itself.
    const sel = selector.split('*/').pop().trim().replace(/\s+/g, ' ');
    const text = /font|letter-spacing|text-transform|text-align|color\s*:/.test(body)
      || /label|note|hint|dim|sub|title|name|val|legend|foot|head|small|blurb|tag|stat|source|caret|fold|pick|stage|row|col/i
        .test(sel);
    // A selector that names something dim is drawn in the dim colour.
    const base = /dim|note|hint|sub|small|faint/i.test(sel) ? dim : fg;
    out.push({ selector: sel, alpha, text, ratio: contrast(composite(base, bg, alpha), bg) });
  }
  return out.sort((a, b) => a.ratio - b.ratio);
}

function main() {
  const css = fs.readFileSync(CSS, 'utf8');
  const tokens = tokensFrom(css);
  const bg = hex(tokens.bg ?? '#070a10');

  console.log('the palette, against the page ground');
  for (const [name, value] of Object.entries(tokens)) {
    if (name === 'bg') continue;
    const r = contrast(hex(value), bg);
    console.log(`  --${name.padEnd(14)} ${value}  ${r.toFixed(2)}:1`);
  }

  const rules = fadedRules(css);
  const failing = rules.filter((r) => r.text && r.ratio < AA_BODY);
  const showAll = process.argv.includes('--all');

  console.log(`\n${rules.length} rules draw something at less than full strength`);
  console.log(`${failing.length} of them are text under ${AA_BODY}:1\n`);

  for (const r of showAll ? rules : failing) {
    const mark = r.ratio < AA_LARGE ? 'FAIL' : r.ratio < AA_BODY ? 'thin' : '  ok';
    console.log(`  ${mark}  ${r.ratio.toFixed(2).padStart(5)}:1  alpha ${r.alpha.toFixed(2)}  ${r.selector.slice(0, 52)}`);
  }

  if (failing.length) {
    console.log('\nOpacity is for decoration. Text takes a colour at full strength;');
    console.log('if it must be quieter than --dim, --dim is the wrong token for it.');
    process.exitCode = 1;
  }
}

if (process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1]))) main();
