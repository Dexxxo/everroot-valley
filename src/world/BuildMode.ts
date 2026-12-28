import { Container, Graphics, Sprite } from 'pixi.js';
import type { Game } from '../Game';
import type { FacingDirection } from '../data/types';
import type { BuildContext, BuildError, BuildResult, ItemLedger, PlacedFurniture } from '../systems/BuildingSystem';
import { InventorySystem } from '../systems/InventorySystem';
import { h } from '../ui/dom';
import type { TileMapData } from './TileMap';

/**
 * Режим строительства (Build Mode) в перспективе Stardew Valley:
 * сетка, полупрозрачный предварительный спрайт с зелёной/красной подсветкой,
 * размещение, перемещение, поворот, удаление, полы, обои, декор на поверхностях,
 * отмена (Ctrl+Z) и повтор (Ctrl+Y). Время в этом режиме стоит.
 */
type Tool = 'place' | 'move' | 'rotate' | 'remove' | 'decor' | 'floor' | 'wallpaper';

export const BUILD_ERRORS: Record<BuildError, string> = {
  unknown_furniture: 'Неизвестный предмет',
  orientation: 'Этот предмет нельзя так повернуть',
  outside_area: 'Здесь строить нельзя',
  no_permission: 'Нет разрешения на строительство здесь',
  blocked_tile: 'Место занято стеной или водой',
  overlap: 'Место занято другой мебелью',
  player_in_way: 'Здесь стоит персонаж',
  blocks_exit: 'Так перекроется проход к выходу',
  in_use: 'Сейчас этим пользуются — подождите',
  fixed: 'Это часть дома — её не передвинуть',
  decor_no_room: 'В таком положении декору негде стоять — сначала уберите его',
  no_item: 'Нет нужного предмета в сумке',
  inventory_full: 'В сумке нет места для вещей',
  not_found: 'Объект не найден',
  surface_busy: 'Место на поверхности занято',
  surface_mismatch: 'Сюда это не поставить',
  locked_style: 'Этот вариант ещё не открыт',
  nothing_to_undo: 'Нечего отменять',
  nothing_to_redo: 'Нечего повторять',
};

export interface BuildModeHost {
  map: TileMapData;
  worldLayer: Container;
  objectLayer: Container;
  playerCell(): [number, number] | null;
  screenToWorld(clientX: number, clientY: number): { x: number; y: number };
  onChanged(): void;
  onExit(): void;
}

export function inventoryLedger(inv: InventorySystem, lookup: ConstructorParameters<typeof InventorySystem>[0]): ItemLedger {
  return {
    count: (id) => inv.count(id),
    canAddAll: (list) => {
      const copy = new InventorySystem(lookup, inv.size);
      copy.deserialize(inv.serialize());
      return list.every(([id, q]) => copy.add(id, q) === 0);
    },
    add: (id, q) => {
      const left = inv.add(id, q);
      if (left > 0) throw new Error('Нарушена атомарность: предмет не поместился после проверки');
    },
    remove: (id, q) => inv.remove(id, q),
  };
}

export class BuildMode {
  private tool: Tool = 'place';
  private selectedItem: string | null = null;
  private orientation: FacingDirection = 'down';
  private moving: PlacedFurniture | null = null;
  private hover: [number, number] | null = null;
  private lastTap: [number, number] | null = null;
  private readonly grid = new Graphics();
  private readonly cells = new Graphics();
  private readonly ghost = new Sprite();
  private readonly overlay = new Container();
  private readonly bar: HTMLElement;
  private readonly banner: HTMLElement;
  private readonly status: HTMLElement;
  private readonly catalog: HTMLElement;
  private readonly toolsEl: HTMLElement;

  private readonly onKey = (e: KeyboardEvent) => {
    if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ') {
      e.preventDefault();
      this.report(e.shiftKey ? this.building.redo(this.ctx()) : this.building.undo(this.ctx()), e.shiftKey ? 'Повторено' : 'Отменено');
    } else if ((e.ctrlKey || e.metaKey) && e.code === 'KeyY') {
      e.preventDefault();
      this.report(this.building.redo(this.ctx()), 'Повторено');
    } else if (e.code === 'KeyR') {
      this.rotateGhost();
    } else if (e.code === 'Escape' || e.code === 'KeyB') {
      e.preventDefault();
      e.stopPropagation();
      this.exit();
    }
  };

  private readonly onPointerMove = (e: PointerEvent) => {
    if (e.pointerType === 'mouse') this.setHover(e.clientX, e.clientY);
  };

  private readonly onPointerDown = (e: PointerEvent) => {
    if (e.target !== this.game.app.canvas) return;
    const cell = this.setHover(e.clientX, e.clientY);
    // На сенсорном экране первое касание двигает призрак, повторное по той же клетке — подтверждает.
    if (e.pointerType !== 'mouse' && (this.tool === 'place' || this.tool === 'move') && (this.selectedItem || this.moving)) {
      if (!this.lastTap || this.lastTap[0] !== cell[0] || this.lastTap[1] !== cell[1]) {
        this.lastTap = cell;
        this.setStatus('Коснитесь ещё раз, чтобы поставить');
        return;
      }
    }
    this.lastTap = null;
    this.click(cell);
  };

  constructor(
    private readonly game: Game,
    private readonly host: BuildModeHost,
  ) {
    this.ghost.alpha = 0.65;
    this.ghost.anchor.set(0.5, 1);
    this.overlay.addChild(this.grid, this.cells);
    this.status = h('div', { class: 'build-status', 'aria-live': 'polite' });
    this.catalog = h('div', { class: 'build-catalog' });
    this.toolsEl = h('div', { class: 'build-tools' });
    this.bar = h('div', { class: 'panel build-bar' }, this.toolsEl, this.catalog, this.status);
    this.banner = h('div', { class: 'build-banner', text: 'Режим строительства · время остановлено' });
    // 07.0 F: на телефоне крупная кнопка поворота — только когда выбран предмет.
    this.rotateBtn = h('button', { class: 'build-rotate', type: 'button', text: '↻', title: 'Повернуть (R)', 'aria-label': 'Повернуть', hidden: true });
    this.rotateBtn.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      e.preventDefault();
      this.rotateGhost();
    });
  }

  private readonly rotateBtn: HTMLButtonElement;

  private get building() {
    return this.game.session!.systems.building;
  }

  ctx(): BuildContext {
    const s = this.game.session!;
    const map = this.host.map;
    return {
      isSolidTile: (_m, tx, ty) => {
        if (tx < 0 || ty < 0 || tx >= map.width || ty >= map.height) return true;
        const i = ty * map.width + tx;
        return map.layers.some((l) => l.data[i] >= 0 && (l.collision || map.tileset.tiles.get(l.data[i])?.collides));
      },
      playerCell: this.host.playerCell(),
      ledger: inventoryLedger(s.inventory, (id) => this.game.content.item(id)),
      hasUnlock: s.systems.hasUnlock,
      inUse: (uid) => {
        const p = this.building.get(uid);
        if (!p) return false;
        return (this.building.orientationDef(p).slots ?? []).some((sl) => !s.systems.reservations.isFree(uid, sl.id));
      },
    };
  }

  enter(): void {
    this.host.worldLayer.addChild(this.overlay);
    this.host.objectLayer.addChild(this.ghost);
    this.drawGrid();
    this.game.ui.append(this.bar, this.banner, this.rotateBtn);
    this.building.artAvailable = (id) => this.game.assets.status(id) !== 'placeholder';
    window.addEventListener('keydown', this.onKey, true);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerdown', this.onPointerDown);
    this.renderTools();
    this.renderCatalog();
    this.setStatus('Выберите мебель внизу и щёлкните по клетке. R — повернуть, Ctrl+Z — отменить.');
  }

  exit(): void {
    // Возврат «поднятой» мебели на место, если перемещение не завершено.
    this.moving = null;
    this.building.clearHistory();
    window.removeEventListener('keydown', this.onKey, true);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerdown', this.onPointerDown);
    this.overlay.removeFromParent();
    this.ghost.removeFromParent();
    this.bar.remove();
    this.banner.remove();
    this.rotateBtn.remove();
    this.host.onExit();
  }

  // ---------- Интерфейс ----------

  private renderTools(): void {
    const tool = (id: Tool, label: string) =>
      h('button', {
        class: 'btn small light',
        type: 'button',
        'aria-pressed': String(this.tool === id),
        text: label,
        onclick: () => {
          this.tool = id;
          this.moving = null;
          this.renderTools();
          this.renderCatalog();
          this.updateGhost();
        },
      });
    this.toolsEl.replaceChildren(
      tool('place', 'Разместить'),
      tool('move', 'Переместить'),
      tool('rotate', 'Повернуть'),
      tool('remove', 'Убрать'),
      tool('decor', 'Декор'),
      tool('floor', 'Пол'),
      tool('wallpaper', 'Обои'),
      h('span', { class: 'sep' }),
      h('button', { class: 'btn small light', type: 'button', text: 'Отменить', disabled: !this.building.canUndo, onclick: () => this.report(this.building.undo(this.ctx()), 'Отменено') }),
      h('button', { class: 'btn small light', type: 'button', text: 'Повторить', disabled: !this.building.canRedo, onclick: () => this.report(this.building.redo(this.ctx()), 'Повторено') }),
      h('button', { class: 'btn small', type: 'button', text: 'Готово', onclick: () => this.exit() }),
    );
    this.toolsEl.querySelectorAll('button[aria-pressed]').forEach((b) => b.classList.toggle('active', b.getAttribute('aria-pressed') === 'true'));
  }

  private renderCatalog(): void {
    const s = this.game.session!;
    const assets = this.game.assets;
    const item = (opts: { id: string; label: string; img: string; count?: number; disabled?: boolean; pressed?: boolean; onClick: () => void }) =>
      h(
        'button',
        { class: 'build-item', type: 'button', disabled: !!opts.disabled, 'aria-pressed': String(!!opts.pressed), title: opts.label, onclick: opts.onClick },
        h('img', { src: assets.has(opts.img) ? assets.url(opts.img) : '', alt: '' }),
        h('span', { text: opts.count !== undefined ? `${opts.label} ×${opts.count}` : opts.label }),
      );
    let children: HTMLElement[] = [];
    if (this.tool === 'place') {
      children = this.building.allFurniture().filter((f) => !this.game.content.item(f.itemId) || true).map((f) => {
        const count = s.inventory.count(f.itemId);
        const sprite = Object.values(f.orientations)[0]!.sprite;
        return item({
          id: f.id,
          label: f.name,
          img: sprite,
          count,
          disabled: count === 0,
          pressed: this.selectedItem === f.itemId,
          onClick: () => {
            this.selectedItem = f.itemId;
            this.orientation = this.building.allowedOrientations(f.id)[0];
            this.renderCatalog();
            this.updateGhost();
          },
        });
      });
    } else if (this.tool === 'decor') {
      children = this.building.allDecor().map((d) => {
        const count = s.inventory.count(d.itemId);
        return item({
          id: d.id,
          label: this.game.content.item(d.itemId)?.name ?? d.id,
          img: d.sprite,
          count,
          disabled: count === 0,
          pressed: this.selectedItem === d.itemId,
          onClick: () => {
            this.selectedItem = d.itemId;
            this.renderCatalog();
            this.setStatus('Щёлкните по столу — предмет встанет на свободное место. Щелчок по стоящему декору убирает его в сумку.');
          },
        });
      });
    } else if (this.tool === 'floor' || this.tool === 'wallpaper') {
      const rooms = this.host.map.zones.filter((z) => z.type === 'room');
      const styles = this.tool === 'floor' ? this.building.floorStyles : this.building.wallpaperStyles;
      children = styles.map((st) => {
        const locked = !!st.unlock && !s.systems.hasUnlock(st.unlock);
        const current = rooms.some((r) => this.building.roomStyle(this.host.map.id, r.id)?.[this.tool === 'floor' ? 'floor' : 'wallpaper'] === st.id);
        return item({
          id: st.id,
          label: locked ? `${st.name} (закрыто)` : st.name,
          img: st.asset,
          disabled: locked || !rooms.length,
          pressed: current,
          onClick: () => {
            for (const r of rooms) this.report(this.building.setStyle(this.ctx(), this.host.map.id, r.id, this.tool as 'floor', st.id), 'Готово');
            this.renderCatalog();
          },
        });
      });
    } else {
      children = [h('p', { class: 'hint', text: { move: 'Щёлкните по мебели, затем по новому месту.', rotate: 'Щёлкните по мебели, чтобы повернуть.', remove: 'Щёлкните по мебели — она вернётся в сумку вместе с вещами.' }[this.tool] ?? '' })];
    }
    this.catalog.replaceChildren(...children);
  }

  private setStatus(text: string, bad = false): void {
    this.status.textContent = text;
    this.status.classList.toggle('bad', bad);
  }

  private report(r: BuildResult, okText: string): void {
    if (r.ok) {
      this.setStatus(okText);
      void this.game.audio.playSfx('sfx.build_place');
      this.host.onChanged();
    } else {
      this.setStatus(BUILD_ERRORS[r.error], true);
      void this.game.audio.playSfx('sfx.build_error');
    }
    this.renderTools();
    this.renderCatalog();
    this.updateGhost();
  }

  // ---------- Мир ----------

  private drawGrid(): void {
    const g = this.grid;
    g.clear();
    const ts = this.host.map.tileSize;
    for (const a of this.building.areasOn(this.host.map.id)) {
      for (let x = 0; x <= a.w; x++) g.moveTo((a.x + x) * ts, a.y * ts).lineTo((a.x + x) * ts, (a.y + a.h) * ts);
      for (let y = 0; y <= a.h; y++) g.moveTo(a.x * ts, (a.y + y) * ts).lineTo((a.x + a.w) * ts, (a.y + y) * ts);
    }
    g.stroke({ color: 0xfff2d0, width: 1, alpha: 0.35, pixelLine: true });
  }

  private setHover(clientX: number, clientY: number): [number, number] {
    const p = this.host.screenToWorld(clientX, clientY);
    const ts = this.host.map.tileSize;
    const furnitureId = this.ghostFurniture();
    // Призрак центрируется по занимаемой площади относительно курсора.
    let ox = 0;
    let oy = 0;
    if (furnitureId) {
      const fp = this.building.definition(furnitureId)!.orientations[this.orientation]!.footprint;
      ox = Math.floor((fp.w - 1) / 2);
      oy = fp.h - 1;
    }
    this.hover = [Math.floor(p.x / ts) - ox, Math.floor(p.y / ts) - oy];
    this.updateGhost();
    return this.hover;
  }

  private ghostFurniture(): string | null {
    if (this.tool === 'move' && this.moving) return this.moving.furnitureId;
    if (this.tool === 'place' && this.selectedItem) return this.building.definitionByItem(this.selectedItem)?.id ?? null;
    return null;
  }

  private rotateGhost(): void {
    const id = this.ghostFurniture();
    if (id) {
      this.orientation = this.building.nextOrientation(id, this.orientation);
      this.updateGhost();
    }
  }

  private updateGhost(): void {
    const id = this.ghostFurniture();
    this.rotateBtn.hidden = !id || this.building.allowedOrientations(id).length < 2;
    this.cells.clear();
    if (!id || !this.hover) {
      this.ghost.visible = false;
      return;
    }
    const def = this.building.definition(id)!;
    const o = def.orientations[this.orientation] ?? Object.values(def.orientations)[0]!;
    const [tx, ty] = this.hover;
    const ts = this.host.map.tileSize;
    const v = this.building.validate(this.ctx(), this.host.map.id, id, tx, ty, this.orientation, this.moving?.uid);
    const e = this.game.assets.entry(o.sprite);
    this.ghost.texture = this.game.assets.frames(o.sprite)[0];
    this.ghost.width = e.frameWidth;
    this.ghost.height = e.frameHeight;
    this.ghost.visible = true;
    this.ghost.position.set(tx * ts + (o.footprint.w * ts) / 2, (ty + o.footprint.h) * ts);
    this.ghost.zIndex = 1e6;
    this.ghost.tint = v.ok ? 0xb8ffb8 : 0xff9a9a;
    this.cells.rect(tx * ts, ty * ts, o.footprint.w * ts, o.footprint.h * ts).fill({ color: v.ok ? 0x40d060 : 0xe04040, alpha: 0.35 });
    if (!v.ok) this.setStatus(BUILD_ERRORS[v.error], true);
    else this.setStatus(this.tool === 'move' ? 'Щёлкните, чтобы поставить здесь' : 'Можно разместить');
  }

  private furnitureAt(cell: [number, number]): PlacedFurniture | undefined {
    return this.building.onMap(this.host.map.id).find((p) => this.building.cells(p).some(([x, y]) => x === cell[0] && y === cell[1]));
  }

  private click(cell: [number, number]): void {
    const ctx = this.ctx();
    const mapId = this.host.map.id;
    switch (this.tool) {
      case 'place': {
        const def = this.selectedItem && this.building.definitionByItem(this.selectedItem);
        if (!def) return this.setStatus('Сначала выберите мебель внизу');
        const r = this.building.place(ctx, mapId, def.id, cell[0], cell[1], this.orientation);
        if (r.ok) this.game.session!.world.setFlag('build.placed_any', true);
        this.report(r, 'Размещено');
        if (this.game.session!.inventory.count(def.itemId) === 0) this.selectedItem = null;
        this.updateGhost();
        return;
      }
      case 'move': {
        if (!this.moving) {
          const p = this.furnitureAt(cell);
          if (!p) return this.setStatus('Здесь нет мебели');
          this.moving = p;
          this.orientation = p.orientation;
          this.updateGhost();
          return;
        }
        const r = this.building.move(ctx, this.moving.uid, cell[0], cell[1], this.orientation);
        if (r.ok) this.moving = null;
        this.report(r, 'Перемещено');
        return;
      }
      case 'rotate': {
        const p = this.furnitureAt(cell);
        if (!p) return this.setStatus('Здесь нет мебели');
        return this.report(this.building.rotate(ctx, p.uid), 'Повёрнуто');
      }
      case 'remove': {
        const p = this.furnitureAt(cell);
        if (!p) return this.setStatus('Здесь нет мебели');
        return this.report(this.building.remove(ctx, p.uid), 'Убрано в сумку');
      }
      case 'decor': {
        const p = this.furnitureAt(cell);
        if (!p) return this.setStatus('Щёлкните по мебели с поверхностью');
        const surfaces = this.building.orientationDef(p).surfaces ?? [];
        if (!surfaces.length) return this.setStatus('У этой мебели нет поверхности', true);
        // Ближайший к щелчку слот.
        const ts = this.host.map.tileSize;
        const cx = (cell[0] + 0.5) * ts;
        const target = [...surfaces].sort(
          (a, b) => Math.abs(p.tx * ts + a.offset[0] - cx) - Math.abs(p.tx * ts + b.offset[0] - cx),
        );
        const occupied = target.find((s) => p.surfaces[s.id]);
        const free = target.find((s) => !p.surfaces[s.id]);
        const decor = this.selectedItem && this.building.decorByItem(this.selectedItem);
        if (decor && free) return this.report(this.building.placeDecor(ctx, p.uid, free.id, decor.id), 'Поставлено');
        if (occupied) return this.report(this.building.removeDecor(ctx, p.uid, occupied.id), 'Убрано в сумку');
        return this.setStatus(decor ? 'Свободных мест нет' : 'Выберите декор внизу', true);
      }
      default:
        return;
    }
  }
}
