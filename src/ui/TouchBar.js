import { h } from './dom.js';
import { t } from './i18n.js';
import { TOOL } from '../editor/EditorScene.js';

// ============================================================
//  The strip along the bottom of the workbench, under a finger.
//
//  With a keyboard that strip is a list of keys. There are none here, and
//  half of what they do has no other door: turning a part before it is put
//  down, taking one off again, picking out several. So it is the same strip
//  in the same place, and the keys on it can be pressed.
//
//  Design notes:
//
//  - ONLY WHAT IS SO NOW. Which buttons are up depends on what is in hand,
//    exactly as the list of keys does — it is told by the same line.
//
//  - THE PANELS ARE OPENED FROM HERE. A tab eighteen pixels wide on the edge
//    of a telephone is where the case is, and where the system listens for a
//    swipe of its own.
// ============================================================

/** What a finger does by itself, said above the buttons. */
const SAYS = {
  look: 'タップで選ぶ ・ なぞると回る ・ 2本指で拡大と移動',
  picked: '矢印を引いて動かす ・ 同じ所をもう一度タップで奥のパーツ',
  gather: 'タップで足し引き ・ なぞって囲む ・ 2本指で視点',
  place: 'タップで置く ・ 長押しで狙って置く ・ なぞると回る',
  row: 'なぞって並べて置く ・ 2本指で視点',
  pick: '写したいパーツをタップ',
  carve: 'なぞって加工 ・ 2本指で視点',
};

export class TouchBar {
  /** @param {import('./EditorUI.js').EditorUI} ui */
  constructor(ui) {
    this.ui = ui;
    this.app = ui.app;
    this.say = h('div', { class: 'tbsay' });
    this.acts = h('div', { class: 'tbacts' });
    this.left = h('button', { class: 'tbpanel', onClick: () => ui.togglePanel('left') }, t('道具'));
    this.right = h('button', { class: 'tbpanel', onClick: () => ui.togglePanel('right') }, t('機体と色'));
    this.el = h('div', { id: 'touchbar', class: 'touchonly' },
      this.say,
      h('div', { class: 'tbrow' }, this.left, this.acts, this.right));
  }

  _btn(label, onClick, { on = false, cls = '' } = {}) {
    return h('button', { class: `${on ? 'active ' : ''}${cls}`, onClick }, label);
  }

  /** @param {'look'|'picked'|'place'|'carve'} which see EditorUI.syncHint */
  sync(which) {
    if (!this.app.screen?.touch) return this;
    const { app, ui } = this;
    const ed = () => app.editor;
    const { finger, gizmoMode } = app.editor;
    const again = () => ui.syncTouchBar();
    const b = (label, fn, opts) => this._btn(label, fn, opts);

    this.left.classList.toggle('active', !ui.leftPanel.classList.contains('folded'));
    this.right.classList.toggle('active', !ui.rightPanel.classList.contains('folded'));

    this.el.classList.toggle('covered', this.left.classList.contains('active')
      || this.right.classList.contains('active'));

    const gather = b(t('まとめて選ぶ'), () => ed().setFinger({ gather: !ed().finger.gather }),
      { on: finger.gather });
    const stop = b(t('終える'), () => app.setTool(TOOL.SELECT), { cls: 'tbend' });

    let says = which;
    let kids = [];
    if (which === 'look') {
      if (finger.gather) says = 'gather';
      kids = [gather, b(t('全体を見る'), () => ed().frameAll())];
    } else if (which === 'picked') {
      if (finger.gather) says = 'gather';
      kids = [
        b(t('移動'), () => { app.setGizmoMode('translate'); again(); }, { on: gizmoMode !== 'rotate' }),
        b(t('回転'), () => { app.setGizmoMode('rotate'); again(); }, { on: gizmoMode === 'rotate' }),
        b(t('複製'), () => ed().duplicateSelected()),
        b(t('削除'), () => ed().deleteSelected({ ask: true }), { cls: 'danger' }),
        gather,
        b(t('寄って見る'), () => ed().frameSelection()),
        b(t('選択をやめる'), () => { ed().setFinger({ gather: false }); ed().clearSelection(); }),
      ];
    } else if (which === 'place') {
      says = finger.pick ? 'pick' : finger.row ? 'row' : 'place';
      kids = [
        stop,
        b(t('向き'), () => ed().turnPlacement(1)),
        b(t('並べる'), () => ed().setFinger({ row: !ed().finger.row, pick: false }), { on: finger.row }),
        b(t('写す'), () => ed().setFinger({ pick: !ed().finger.pick }), { on: finger.pick }),
        b(t('低く'), () => ed().liftWorkPlane(-1)),
        b(t('高く'), () => ed().liftWorkPlane(1)),
      ];
    } else {
      kids = [
        stop,
        b(t('細く'), () => ed().setBrush(ed().brushPercent - 1)),
        b(t('太く'), () => ed().setBrush(ed().brushPercent + 1)),
        b(t('ならす'), () => ed().sculptOnce('smooth')),
        b(t('穴をあける'), () => ed().sculptOnce('drill')),
        b(t('スポイト'), () => {
          const i = ed().pickColorUnderCursor();
          if (i >= 0) app.setColor(i);
        }),
      ];
    }
    this.say.textContent = t(SAYS[says]);
    // Kept where it was: it is a strip that slides, and pressing something
    // at the far end of it is not a reason to be taken back to the start.
    const at = which === this._which ? this.acts.scrollLeft : 0;
    this._which = which;
    this.acts.replaceChildren(...kids);
    this.acts.scrollLeft = at;
    return this;
  }
}
