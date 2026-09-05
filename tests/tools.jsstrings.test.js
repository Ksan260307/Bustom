import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { stringLiterals } from '../tools/jsstrings.mjs';

// ============================================================
//  Reading the strings out of a JavaScript file.
//
//  tools/ had nine scripts in it — fonts, sound, images, the icon, the
//  translation check — and not one test between them. The translation check
//  is the one that matters, because it is the thing standing between a
//  released build and a screen in two languages, and it reported
//  "missing: 0" for months while it was looking at six files out of forty.
//
//  What it now does is scan every string literal in src/, so the scanner is
//  the whole of its correctness. These are the cases that actually broke it.
// ============================================================

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(HERE, '..');
const values = (src) => stringLiterals(src).map((s) => s.value);

describe('pulling string literals out of JavaScript', () => {
  it('finds the ordinary ones, in all three quotes', () => {
    expect(values(`const a = 'one'; const b = "two"; const c = \`three\`;`))
      .toEqual(['one', 'two', 'three']);
  });

  it('resolves escapes to what the program actually has', () => {
    // The message id has to match to the character, so a `\\n` in the source
    // is a newline in the id, not a backslash and an n.
    expect(values(`t('a\\nb')`)).toEqual(['a\nb']);
    expect(values(`t('it\\'s')`)).toEqual(["it's"]);
    expect(values(`t('back\\\\slash')`)).toEqual(['back\\slash']);
  });

  it('skips comments', () => {
    expect(values(`// 'commented'\nconst a = 'real';`)).toEqual(['real']);
    expect(values(`/* 'block' */ const a = 'real';`)).toEqual(['real']);
    expect(values(`/** 'doc'\n * 'more'\n */\nconst a = 'real';`)).toEqual(['real']);
  });

  it('is not fooled by a comment opener INSIDE a string', () => {
    /*
     * This is the bug that started it. src/ui/ShareDialog.js contains
     *
     *     accept: 'image/*',
     *
     * and the old two-regex stripper treated that as the start of a block
     * comment, swallowing everything up to the next close — eighty lines,
     * and seven translated strings with it, which were then reported as
     * entries nothing asked for any more. They were on screen the whole
     * time.
     */
    const src = `const f = { accept: 'image/*' };\nconst msg = '見えている';`;
    expect(values(src)).toEqual(['image/*', '見えている']);
  });

  it('and not by a line-comment opener inside one either', () => {
    expect(values(`const url = 'https://example.test/x';\nconst m = 'still here';`))
      .toEqual(['https://example.test/x', 'still here']);
  });

  it('skips regular expressions, quotes and all', () => {
    // `/['"]/` would otherwise open a string that never closes and eat the
    // rest of the file.
    expect(values(`const re = /['"]/; const m = 'after';`)).toEqual(['after']);
    expect(values(`const re = /a\\/b/; const m = 'after';`)).toEqual(['after']);
    expect(values(`const re = /[/]/g; const m = 'after';`)).toEqual(['after']);
  });

  it('tells division from a pattern', () => {
    // `a / b` is arithmetic; `return /x/` is a value. Getting this backwards
    // either eats the file or leaves a pattern's contents in the results.
    expect(values(`const x = a / b; const m = 'after';`)).toEqual(['after']);
    expect(values(`function f() { return /x'y/; }\nconst m = 'after';`)).toEqual(['after']);
  });

  it('marks a template that has a value spliced into it', () => {
    const [plain, spliced] = stringLiterals('const a = `flat`; const b = `x${v}y`;');
    expect(plain.interpolated).toBe(false);
    expect(spliced.interpolated).toBe(true);
  });

  it('does not let that mark leak onto the literals inside it', () => {
    /*
     * The second bug, found the same way as the first. `interpolated` was
     * one shared variable, so a `t('…')` written INSIDE a template's `${ }`
     * came back marked interpolated — and the translation check skips
     * interpolated literals, because an id that changes with a value is not
     * an id. One real message vanished from the count that way.
     */
    const lits = stringLiterals("const s = `${t('重力')} ${n}`;");
    const inner = lits.find((l) => l.value === '重力');
    expect(inner, 'the inner literal is found at all').toBeTruthy();
    expect(inner.interpolated, 'and is a message in its own right').toBe(false);
    expect(lits.find((l) => l.quote === '`').interpolated).toBe(true);
  });

  it('handles a template inside a template', () => {
    const lits = stringLiterals('const s = `a${ `b${c}d` }e`;');
    expect(lits.map((l) => l.quote)).toEqual(['`', '`']);
    expect(lits.every((l) => l.interpolated)).toBe(true);
  });

  it('reports where each one starts, so the caller can look behind it', () => {
    // The check reads the twelve characters in front of a literal to decide
    // whether it was being handed to `t(`.
    const src = "x = t('hello');";
    const [lit] = stringLiterals(src);
    expect(src.slice(lit.start, lit.start + 7)).toBe("'hello'");
    expect(lit.line).toBe(1);
  });

  it('counts lines through everything it skips', () => {
    const src = "// a\n/* b\n c */\nconst m = 'here';";
    expect(stringLiterals(src)[0].line).toBe(4);
  });

  it('gives up on an unterminated string rather than eating the file', () => {
    expect(values("const bad = 'oops\nconst good = 'fine';")).toContain('fine');
  });
});

describe('the check reads the real source tree', () => {
  it('finds the string that started all this, in the file it is in', () => {
    const src = fs.readFileSync(path.join(ROOT, 'src/ui/ShareDialog.js'), 'utf8');
    const found = values(src);
    expect(found, 'the fake comment opener is still there').toContain('image/*');
    // And the strings it used to hide.
    expect(found).toContain('拡大');
    expect(found).toContain('PNG保存');
  });

  it('every excused file is excused for a reason that is written down', () => {
    // Read rather than imported: the checker runs its whole pass on import
    // and would print a report into the middle of the test output.
    const src = fs.readFileSync(path.join(ROOT, 'tools/check-i18n.mjs'), 'utf8');
    const excused = src.slice(src.indexOf('const EXCUSED'), src.indexOf('function excuseFor'));
    const matches = excused.match(/match:/g) ?? [];
    const whys = excused.match(/why:/g) ?? [];
    expect(matches.length, 'there are exclusions').toBeGreaterThan(0);
    expect(whys.length, 'and every one says why').toBe(matches.length);
  });
});
