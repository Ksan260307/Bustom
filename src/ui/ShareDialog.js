import qrcode from 'qrcode-generator';
import jsQR from 'jsqr';
import { h, resizable } from './dom.js';
import { measureShare, decodeShare, isShareCode, QR_BYTE_LIMIT } from '../core/Share.js';
import { t } from './i18n.js';
import { copyText, saveFile } from '../platform/android.js';

// ============================================================
//  Share : a build as a QR code, a text code, or a PNG.
//
//  Import accepts an image as well as text, because a code you can only
//  retype is not really shared. jsQR does the reading, so a photo of
//  someone else's screen works as well as the exported file.
// ============================================================

const QUIET = 4;          // modules of margin, per the spec's minimum
const MODULE = 6;         // on-screen pixels per module
const EXPORT_MODULE = 10; // pixels per module in the downloaded PNG

/** Draw a QR matrix onto a canvas, sized to the module count. */
export function drawQR(canvas, text, { module = MODULE, ecc = 'M' } = {}) {
  let qr = null;
  for (const level of [ecc, 'L']) {
    try {
      const q = qrcode(0, level);
      q.addData(text, 'Byte');
      q.make();
      qr = q;
      break;
    } catch {
      qr = null;
    }
  }
  if (!qr) throw new Error(t('データが大きすぎて QR にできません（{0} / {1} バイト）', [text.length, QR_BYTE_LIMIT]));

  const n = qr.getModuleCount();
  const size = (n + QUIET * 2) * module;
  canvas.width = size;
  canvas.height = size;

  const g = canvas.getContext('2d');
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, size, size);
  g.fillStyle = '#000000';
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (qr.isDark(r, c)) {
        g.fillRect((c + QUIET) * module, (r + QUIET) * module, module, module);
      }
    }
  }
  return { modules: n, size };
}

/** Pull a code back out of any image. Returns the decoded text, or null. */
export async function readQRFromImage(source) {
  const bitmap = await createImageBitmap(source);
  const canvas = document.createElement('canvas');
  // Very large photos slow jsQR down for no gain in accuracy.
  const scale = Math.min(1, 1400 / Math.max(bitmap.width, bitmap.height));
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const g = canvas.getContext('2d', { willReadFrequently: true });
  g.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close?.();

  const img = g.getImageData(0, 0, canvas.width, canvas.height);
  const found = jsQR(img.data, img.width, img.height, { inversionAttempts: 'attemptBoth' });
  return found?.data ?? null;
}

export class ShareDialog {
  /** @param {object} app */
  constructor(app) {
    this.app = app;
    this.open = false;
    this.code = '';

    this.canvas = h('canvas', {
      class: 'qrcanvas',
      title: t('クリックで拡大（スマホで読むときはこちら）'),
      onClick: () => this._toggleZoom(),
    });
    this.titleEl = h('div', { class: 'sharetitle' }, '—');
    this.sizeEl = h('div', { class: 'note' }, '');
    this.codeEl = h('textarea', { class: 'sharecode', readonly: 'readonly', rows: 4 });
    this.noteEl = h('div', { class: 'keynote' }, '');

    this.importEl = h('textarea', {
      class: 'sharecode', rows: 3, placeholder: t('BLO1: で始まる共有コードを貼り付け'),
    });

    this.fileInput = h('input', {
      type: 'file', accept: 'image/*', style: 'display:none',
      onChange: (e) => this._readFile(e.target.files?.[0]),
    });

    this.box = h('div', { class: 'keybox sharebox' },
        h('div', { class: 'keyhead' },
          h('div', { class: 'brand' }, 'SHARE', h('small', {}, 'QR CODE')),
          h('div', { class: 'spacer' }),
          h('button', { class: 'icon', title: t('閉じる'), onClick: () => this.close() }, '✕'),
        ),

        h('div', { class: 'sharebody' },
          h('div', { class: 'sharecol' },
            this.titleEl,
            this.canvas,
            this.sizeEl,
            h('div', { class: 'row tight' },
              h('button', { onClick: () => this._toggleZoom() }, t('拡大')),
              h('button', { onClick: () => this._copy() }, t('コードをコピー')),
              h('button', { onClick: () => this._savePng() }, t('PNG保存')),
            ),
            h('div', { class: 'note' },
              t('スマホで読むときは［拡大］、'),
              h('br'), t('ファイルで渡すときは［PNG保存］。')),
            this.codeEl,
          ),

          h('div', { class: 'sharecol' },
            h('h3', { class: 'inline' }, t('読み込む')),
            h('div', { class: 'note' },
              t('QR画像をここにドロップするか、コードを貼り付けてください。'),
              h('br'), t('機体はガレージに、パーツはパーツ庫に入ります。')),
            h('div', {
              class: 'dropzone',
              onClick: () => this.fileInput.click(),
              onDragover: (e) => { e.preventDefault(); e.currentTarget.classList.add('over'); },
              onDragleave: (e) => e.currentTarget.classList.remove('over'),
              onDrop: (e) => {
                e.preventDefault();
                e.currentTarget.classList.remove('over');
                this._readFile(e.dataTransfer?.files?.[0]);
              },
            }, t('QR画像をドロップ / クリックして選択')),
            this.importEl,
            h('button', { class: 'primary wide', onClick: () => this._importText() }, t('読み込む')),
          ),
        ),

        this.noteEl,
        this.fileInput,
    );
    resizable(this.box, { key: 'sharedlg', edges: 'es', minW: 360, minH: 260, speed: 2 });
    this.el = h('div', { id: 'sharedlg', class: 'hidden' }, this.box);
  }

  // ---------------------------------------------------------- open / close

  async show() {
    this.open = true;
    this.el.classList.remove('hidden');
    this._note('');
    await this.refresh();
    return this;
  }

  close() {
    this.open = false;
    this.el.classList.remove('zoom');
    this.el.classList.add('hidden');
    return this;
  }

  /**
   * Fill the screen with the code. A 129-module QR needs roughly six screen
   * pixels per module before a phone will read it — about 780px — which is
   * more than the dialog can give it.
   */
  _toggleZoom() {
    if (this.canvas.classList.contains('hidden')) return this;
    this.el.classList.toggle('zoom');
    this._note(this.el.classList.contains('zoom')
      ? t('スマホのカメラで読み取ってください。もう一度クリックで戻ります')
      : '');
    return this;
  }

  /** Re-read the document being edited and redraw its code. */
  async refresh() {
    const assembly = this.app.assembly;
    const info = await measureShare(assembly);
    this.code = info.code;
    this.titleEl.textContent = t('{0}: {1}', [info.isPart ? t('パーツ') : t('機体'), info.name]);
    this.codeEl.value = info.code;

    try {
      const { modules } = drawQR(this.canvas, info.code);
      this.sizeEl.textContent = t('{0} バイト / QR {1}×{2}', [info.bytes, modules, modules]);
      this.canvas.classList.remove('hidden');
    } catch (e) {
      this.canvas.classList.add('hidden');
      this.sizeEl.textContent = t('{0} バイト — {1}。テキストコードは使えます。', [info.bytes, e.message]);
    }
    return this;
  }

  // ---------------------------------------------------------- export

  async _copy() {
    try {
      await copyText(this.code);
      this._note(t('共有コードをコピーしました'));
    } catch {
      this.codeEl.select();
      this._note(t('コピーできませんでした。選択されているので Ctrl+C を押してください'));
    }
  }

  async _savePng() {
    if (this.canvas.classList.contains('hidden')) {
      this._note(t('QR にできないサイズです。テキストコードを使ってください'));
      return;
    }
    // Redraw larger so the saved file is worth scanning from a screen.
    const big = document.createElement('canvas');
    drawQR(big, this.code, { module: EXPORT_MODULE });
    const name = `${(this.app.assembly.name || 'blostom').replace(/\s+/g, '_')}.qr.png`;
    const how = await saveFile(name, await new Promise((done) => { big.toBlob(done, 'image/png'); }));
    if (how === 'browser') this._note(t('PNG を保存しました'));
    else if (how === 'saved') this._note(t('ダウンロードに保存しました'));
    else if (how === 'failed') this._note(t('保存できませんでした'));
  }

  // ---------------------------------------------------------- import

  async _readFile(file) {
    if (!file) return;
    this._note(t('画像を読み取っています…'));
    try {
      const text = await readQRFromImage(file);
      if (!text) { this._note(t('画像から QR を読み取れませんでした')); return; }
      this.importEl.value = text;
      await this._import(text);
    } catch (e) {
      this._note(t('画像を読めませんでした: {0}', [e.message]));
    }
  }

  _importText() { return this._import(this.importEl.value); }

  async _import(text) {
    /*
     * `code`, not `t`.
     *
     * These two lines read `t` — the TRANSLATOR — instead of the string
     * that had just been put in `code`. `t` is a function, so it is always
     * truthy and `isShareCode(t)` is always false: every valid share code
     * anybody pasted was answered with "that is not a BLOSTOM share code",
     * and every QR image dropped on the window was too, because the image
     * path resolves the code and then hands it to this same method.
     *
     * So the whole of RECEIVING a machine was dead in the shipped build,
     * while sending one — encode, draw, save the PNG, copy the code —
     * worked perfectly. Nothing tells you: the person who sent it sees
     * every step succeed, and only the person on the other end finds out.
     *
     * The residue of renaming eleven local `t` variables that were
     * shadowing the translator. Two uses were left pointing at the thing
     * that had just been introduced instead of the thing that had just been
     * renamed. A round trip through this method is a smoke check now.
     */
    const code = String(text ?? '').trim();
    if (!code) { this._note(t('コードが空です')); return; }
    if (!isShareCode(code)) { this._note(t('BLOSTOM の共有コードではありません')); return; }
    try {
      const assembly = await decodeShare(code);
      const where = this.app.adoptShared(assembly);
      this._note(t('「{0}」を{1}に読み込みました', [assembly.name, where]));
      await this.refresh();
    } catch (e) {
      this._note(e.message);
    }
  }

  _note(msg) { this.noteEl.textContent = msg; }
}
