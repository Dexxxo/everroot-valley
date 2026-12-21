/**
 * Сетки предметов (этап 03): сумка, сундук, ящик продажи. Перетаскивание мышью и
 * касанием, разделение стопок, объединение одинаковых, быстрый перенос между
 * контейнерами (Shift+щелчок или кнопка), подсказки, метки качества.
 *
 * Все изменения идут через операции InventorySystem (moveSlot, splitSlot,
 * transferSlot), которые сохраняют количество предметов.
 */
import type { Game } from '../Game';
import { moveSlot, qualityOf, splitSlot, transferSlot, type InventorySlot, type Slots } from '../systems/InventorySystem';
import { h } from './dom';

export interface GridSource {
  id: string;
  title: string;
  slots: Slots;
  /** Можно ли положить сюда этот предмет (ящик продажи — только продаваемое). */
  accept?: (slot: InventorySlot) => boolean;
  /** Отметить выбранную ячейку панели быстрого доступа (только сумка). */
  hotbar?: boolean;
}

export interface GridOptions {
  /** Куда переносить быстрым переносом: id источника → id цели. */
  quick?: Record<string, string>;
  onChanged: () => void;
  /** Подпись под описанием выбранного предмета (цена и т. п.). */
  extraInfo?: (slot: InventorySlot) => string | null;
  /** Свои кнопки для выбранного предмета. */
  extraActions?: (src: GridSource, index: number, slot: InventorySlot) => HTMLElement[];
}

const QUALITY_NAMES = ['Обычное', 'Хорошее', 'Отличное', 'Исключительное'];

export function itemIcon(game: Game, slot: InventorySlot | null): HTMLElement[] {
  if (!slot) return [];
  const item = game.content.item(slot.itemId);
  const out: HTMLElement[] = [];
  if (item && game.assets.has(item.icon)) out.push(h('img', { src: game.assets.url(item.icon), alt: item.name, draggable: 'false' }));
  const q = qualityOf(slot);
  if (q > 0) out.push(h('span', { class: `quality q${q}`, title: QUALITY_NAMES[q], 'aria-label': QUALITY_NAMES[q] }));
  if (slot.quantity > 1) out.push(h('span', { class: 'qty', text: String(slot.quantity) }));
  return out;
}

export function slotTitle(game: Game, slot: InventorySlot | null): string {
  if (!slot) return 'Пусто';
  const item = game.content.item(slot.itemId);
  if (!item) return slot.itemId;
  const q = qualityOf(slot);
  return `${item.name}${q ? ` (${QUALITY_NAMES[q].toLowerCase()})` : ''} — ${item.description}`;
}

export class ItemTransfer {
  readonly el: HTMLElement;
  private readonly grids = new Map<string, HTMLElement>();
  private readonly info = h('div', { class: 'inv-info' });
  private readonly actions = h('div', { class: 'inv-item-actions' });
  private selected: { src: string; index: number } | null = null;
  private drag: { src: string; index: number; startX: number; startY: number; ghost: HTMLElement | null; pointerId: number } | null = null;

  constructor(
    private readonly game: Game,
    private readonly sources: GridSource[],
    private readonly opts: GridOptions,
  ) {
    this.el = h('div', { class: 'item-transfer' });
    for (const s of sources) {
      const grid = h('div', { class: 'inv-grid', 'data-src': s.id });
      this.grids.set(s.id, grid);
      const touch = document.body.classList.contains('touch');
      const caption = touch ? s.title.replace(/\s*\(Shift[^)]*\)/, '') : s.title;
      this.el.append(h('div', { class: 'inv-caption', text: caption }), grid);
    }
    this.el.append(h('div', { class: 'inv-detail' }, this.info, this.actions));
    this.render();
  }

  private src(id: string): GridSource {
    return this.sources.find((s) => s.id === id)!;
  }

  render(): void {
    const inv = this.game.session!.inventory;
    for (const s of this.sources) {
      const grid = this.grids.get(s.id)!;
      grid.replaceChildren(
        ...s.slots.map((slot, i) => {
          const sel = this.selected?.src === s.id && this.selected.index === i;
          const b = h(
            'button',
            {
              class: `hud-slot${sel ? ' marked' : ''}${s.hotbar && i < 12 ? ' hotbar' : ''}`,
              type: 'button',
              title: slotTitle(this.game, slot),
              'data-src': s.id,
              'data-index': String(i),
              'aria-pressed': String(!!s.hotbar && i === inv.selected),
            },
            ...itemIcon(this.game, slot),
          );
          b.addEventListener('pointerdown', (e) => this.onDown(e, s.id, i));
          b.addEventListener('contextmenu', (e) => {
            e.preventDefault();
            if (splitSlot(s.slots, i)) this.changed();
          });
          return b;
        }),
      );
    }
    this.renderInfo();
  }

  private renderInfo(): void {
    const sel = this.selected;
    const slot = sel ? this.src(sel.src).slots[sel.index] : null;
    if (!sel || !slot) {
      this.info.textContent = document.body.classList.contains('touch')
        ? 'Перетащите предмет пальцем или коснитесь его, затем другой ячейки. Кнопки появятся под описанием.'
        : 'Перетащите предмет в другую ячейку. Щелчок — описание, Shift+щелчок — быстрый перенос, правая кнопка — разделить стопку.';
      this.actions.replaceChildren();
      return;
    }
    const extra = this.opts.extraInfo?.(slot);
    this.info.textContent = slotTitle(this.game, slot) + (extra ? ` ${extra}` : '');
    const src = this.src(sel.src);
    const btns: HTMLElement[] = [];
    if (slot.quantity > 1)
      btns.push(h('button', { class: 'btn small', type: 'button', text: 'Разделить', onclick: () => splitSlot(src.slots, sel.index) && this.changed() }));
    const target = this.opts.quick?.[src.id];
    if (target) btns.push(h('button', { class: 'btn small', type: 'button', text: `→ ${this.src(target).title.split(' (')[0]}`, onclick: () => this.quick(src.id, sel.index) }));
    btns.push(...(this.opts.extraActions?.(src, sel.index, slot) ?? []));
    this.actions.replaceChildren(...btns);
  }

  private changed(): void {
    const sel = this.selected;
    if (sel && !this.src(sel.src).slots[sel.index]) this.selected = null;
    this.opts.onChanged();
    this.render();
  }

  /** Быстрый перенос стопки в связанный контейнер. */
  quick(srcId: string, index: number): void {
    const targetId = this.opts.quick?.[srcId];
    if (!targetId) return;
    const from = this.src(srcId);
    const to = this.src(targetId);
    const slot = from.slots[index];
    if (!slot) return;
    if (to.accept && !to.accept(slot)) return this.game.toast('Это сюда положить нельзя');
    const moved = transferSlot((id) => this.game.content.item(id), from.slots, index, to.slots);
    if (!moved) this.game.toast('Нет места');
    this.changed();
  }

  private onDown(e: PointerEvent, srcId: string, index: number): void {
    if (e.button !== 0) return;
    const slot = this.src(srcId).slots[index];
    if (e.shiftKey && slot) {
      this.quick(srcId, index);
      return;
    }
    this.drag = { src: srcId, index, startX: e.clientX, startY: e.clientY, ghost: null, pointerId: e.pointerId };
    const move = (ev: PointerEvent) => this.onMove(ev);
    const up = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      this.onUp(ev);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  }

  private onMove(e: PointerEvent): void {
    const d = this.drag;
    if (!d || e.pointerId !== d.pointerId) return;
    const slot = this.src(d.src).slots[d.index];
    if (!slot) return;
    if (!d.ghost && Math.hypot(e.clientX - d.startX, e.clientY - d.startY) > 6) {
      d.ghost = h('div', { class: 'hud-slot drag-ghost' }, ...itemIcon(this.game, slot));
      document.body.append(d.ghost);
    }
    if (d.ghost) d.ghost.style.transform = `translate(${e.clientX - 20}px, ${e.clientY - 20}px)`;
  }

  private onUp(e: PointerEvent): void {
    const d = this.drag;
    this.drag = null;
    if (!d) return;
    if (!d.ghost) {
      // Щелчок: выбрать / отменить выбор; второй щелчок по другой ячейке — перенос.
      const prev = this.selected;
      if (prev && (prev.src !== d.src || prev.index !== d.index) && this.src(prev.src).slots[prev.index]) {
        this.moveTo(prev.src, prev.index, d.src, d.index);
        this.selected = null;
      } else this.selected = prev && prev.src === d.src && prev.index === d.index ? null : this.src(d.src).slots[d.index] ? { src: d.src, index: d.index } : null;
      if (d.src === 'bag' && d.index < 12 && this.src('bag')?.hotbar) this.game.session!.inventory.select(d.index);
      this.render();
      this.opts.onChanged();
      return;
    }
    d.ghost.remove();
    const target = (document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null)?.closest('[data-index]') as HTMLElement | null;
    if (!target) return;
    this.moveTo(d.src, d.index, target.dataset.src!, Number(target.dataset.index));
  }

  private moveTo(fromId: string, fi: number, toId: string, ti: number): void {
    const from = this.src(fromId);
    const to = this.src(toId);
    const slot = from.slots[fi];
    if (!slot) return;
    if (to !== from && to.accept && !to.accept(slot)) return this.game.toast('Это сюда положить нельзя');
    // Обмен с непринимаемым предметом из цели тоже запрещён.
    const back = to.slots[ti];
    if (back && to !== from && from.accept && !from.accept(back)) return this.game.toast('Это сюда положить нельзя');
    moveSlot((id) => this.game.content.item(id), from.slots, fi, to.slots, ti);
    this.changed();
  }
}
