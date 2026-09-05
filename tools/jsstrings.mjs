// ============================================================
//  Pulling the string literals out of a JavaScript file, without
//  pretending that a regular expression can read JavaScript.
//
//  ---- why this exists
//
//  Both halves of the translation check used to strip comments with
//
//      src.replace(/\/\*[\s\S]*?\*\//g, '')
//
//  which is fine right up until a STRING contains the two characters that
//  open a comment. src/ui/ShareDialog.js has this in it:
//
//      accept: 'image/*',
//
//  and that `/*` opened a comment that ran for eighty lines, taking seven
//  translated strings with it and reporting them as entries nothing asks
//  for any more. The strings were on screen the whole time.
//
//  A single left-to-right pass that knows what it is inside of costs about
//  forty lines and cannot be fooled that way. It is also the only piece of
//  the translation check with any real logic in it, which is why it is its
//  own file with its own tests: tools/ had nine scripts and not one test,
//  and this is exactly the sort of quiet wrongness that buys.
// ============================================================

/**
 * Where the scanner can be, going left to right.
 *
 * `regex` is here because a regular expression literal can contain quotes
 * and slashes that mean nothing — `/['"]/` would otherwise open a string
 * that never closes.
 */
const CODE = 0;
const LINE_COMMENT = 1;
const BLOCK_COMMENT = 2;
const STRING = 3;
const TEMPLATE = 4;
const REGEX = 5;

/**
 * Whether a `/` at this point starts a regular expression or divides.
 *
 * The standard heuristic: look back at the last thing that was not
 * whitespace. After a value — a name, a number, a closing bracket — a slash
 * divides. After an operator, a comma, or an opening bracket, it opens a
 * pattern. It is not a parser and it does not need to be; being wrong here
 * costs a misread literal, and being wrong the other way (not handling
 * regexes at all) costs eighty lines of a file.
 */
function regexCanFollow(src, i) {
  for (let j = i - 1; j >= 0; j--) {
    const c = src[j];
    if (c === ' ' || c === '\t' || c === '\n' || c === '\r') continue;
    if (/[a-zA-Z0-9_$)\]]/.test(c)) {
      // `return /re/` and `typeof /re/` are values, not division.
      const word = /[a-zA-Z0-9_$]$/.test(c) ? (src.slice(0, j + 1).match(/[a-zA-Z0-9_$]+$/) || [''])[0] : '';
      return ['return', 'typeof', 'case', 'in', 'of', 'new', 'delete', 'void',
        'instanceof', 'do', 'else', 'yield', 'await'].includes(word);
    }
    return true;
  }
  return true;
}

/**
 * Every string literal in a piece of JavaScript source.
 *
 * Comments are skipped, regular expressions are skipped, and escapes are
 * resolved the way the engine would resolve them so that the result is the
 * string the program actually has — which for this codebase is the message
 * id, and has to match to the character.
 *
 * @param {string} src
 * @returns {{value: string, quote: string, line: number, start: number,
 *   interpolated: boolean}[]}
 */
export function stringLiterals(src) {
  const out = [];
  let state = CODE;
  let quote = '';
  let buf = '';
  let startLine = 1;
  let start = 0;
  let line = 1;
  let interpolated = false;
  /** Depth of `${ }` we are inside, so a nested template closes correctly. */
  const stack = [];

  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    const next = src[i + 1];
    if (c === '\n') line++;

    if (state === CODE) {
      if (c === '/' && next === '/') { state = LINE_COMMENT; i++; continue; }
      if (c === '/' && next === '*') { state = BLOCK_COMMENT; i++; continue; }
      if (c === '/' && regexCanFollow(src, i)) { state = REGEX; continue; }
      if (c === "'" || c === '"') {
        state = STRING; quote = c; buf = ''; startLine = line; start = i;
        // Its own flag. This is shared state and it used to leak: a `t('…')`
        // written INSIDE a template's `${ }` came back marked interpolated,
        // because the template that contained it had set the flag and
        // nothing reset it on the way in.
        interpolated = false;
        continue;
      }
      if (c === '`') {
        state = TEMPLATE; quote = c; buf = ''; startLine = line; start = i;
        interpolated = false;
        continue;
      }
      if (c === '}' && stack.length) {
        // Back out of `${ … }` and into the template that opened it.
        const held = stack.pop();
        state = TEMPLATE; quote = '`'; buf = held.buf; startLine = held.startLine;
        start = held.start;
        interpolated = held.interpolated;
        continue;
      }
      continue;
    }

    if (state === LINE_COMMENT) {
      if (c === '\n') state = CODE;
      continue;
    }

    if (state === BLOCK_COMMENT) {
      if (c === '*' && next === '/') { state = CODE; i++; }
      continue;
    }

    if (state === REGEX) {
      if (c === '\\') { i++; continue; }
      if (c === '[') {
        // A character class may hold an unescaped `/`.
        while (i < src.length && src[i] !== ']') {
          if (src[i] === '\\') i++;
          if (src[i] === '\n') line++;
          i++;
        }
        continue;
      }
      if (c === '/') state = CODE;
      continue;
    }

    // ---- inside a string or a template
    if (c === '\\') {
      const e = src[i + 1];
      buf += e === 'n' ? '\n' : e === 't' ? '\t' : e === 'r' ? '\r' : e;
      i++;
      continue;
    }
    if (state === TEMPLATE && c === '$' && next === '{') {
      stack.push({ buf, startLine, start, interpolated: true });
      state = CODE;
      i++;
      continue;
    }
    if (c === quote) {
      out.push({ value: buf, quote, line: startLine, start, interpolated });
      state = CODE;
      buf = '';
      interpolated = false;
      continue;
    }
    if (state === STRING && c === '\n') {
      // An unterminated single-quoted string. Give up on it rather than
      // running to the end of the file looking for a partner.
      state = CODE;
      buf = '';
      continue;
    }
    buf += c;
  }
  return out;
}

export default stringLiterals;
