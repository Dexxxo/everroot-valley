import type { Game } from '../Game';
import type { InventorySlot } from '../systems/InventorySystem';
import { h } from './dom';
import { openModal } from './panels';

/** Ячейка предмета (используется в инвентаре, сундуке). */
export function slotButton(game: Game, slot: InventorySlot | null, opts: { selected?: boolean; marked?: boolean; onClick: () => void; title?: string }): HTMLButtonElement {
  const item = slot ? game.content.item(slot.itemId) : undefined;
  return h(
    'button',
    {
      class: `hud-slot${opts.marked ? ' marked' : ''}`,
      type: 'button',
      'aria-pressed': String(!!opts.selected),
      title: opts.title ?? (item ? `${item.name} — ${item.description}` : 'Пусто'),
      onclick: opts.onClick,
    },
    item && game.assets.has(item.icon) ? h('img', { src: game.assets.url(item.icon), alt: item.name }) : null,
    slot && slot.quantity > 1 ? h('span', { class: 'qty', text: String(slot.quantity) }) : null,
  ) as HTMLButtonElement;
}

/** Инвентарь: 36 ячеек; щелчок по двум ячейкам меняет их местами (первые 12 — панель быстрого доступа). */
export function openInventory(game: Game, onClose: () => void, onChanged: () => void): () => void {
  const inv = game.session!.inventory;
  let picked: number | null = null;
  return openModal(
    game,
    (close) => {
      const grid = h('div', { class: 'inv-grid' });
      const info = h('div', { class: 'inv-info', text: 'Выберите ячейку, затем другую — предметы поменяются местами. Верхний ряд — панель быстрого доступа.' });
      const render = () => {
        grid.replaceChildren(
          ...inv.slots.map((slot, i) =>
            slotButton(game, slot, {
              selected: i === inv.selected,
              marked: i === picked,
              onClick: () => {
                if (picked === null) {
                  picked = i;
                  const item = slot ? game.content.item(slot.itemId) : undefined;
                  info.textContent = item ? `${item.name}: ${item.description}` : 'Пустая ячейка';
                } else {
                  const a = inv.slots[picked];
                  inv.slots[picked] = inv.slots[i];
                  inv.slots[i] = a;
                  picked = null;
                  onChanged();
                }
                render();
              },
            }),
          ),
        );
      };
      render();
      return h(
        'div',
        { class: 'panel ornate modal wide', role: 'dialog', 'aria-label': 'Инвентарь' },
        h('h2', { text: 'Сумка' }),
        grid,
        info,
        h('div', { class: 'actions' }, h('button', { class: 'btn small', type: 'button', text: 'Закрыть', onclick: close })),
      );
    },
    onClose,
  );
}

/** Сундук: перенос стопок между инвентарём и хранилищем (атомарно: что не влезло — остаётся на месте). */
export function openChest(
  game: Game,
  title: string,
  storage: (InventorySlot | null)[],
  onClose: () => void,
  onChanged: () => void,
): () => void {
  const inv = game.session!.inventory;
  const lookup = (id: string) => game.content.item(id);
  const putInto = (target: (InventorySlot | null)[], itemId: string, qty: number): number => {
    const max = lookup(itemId)?.maxStack ?? 99;
    let left = qty;
    for (const s of target) if (s && s.itemId === itemId && s.quantity < max && left > 0) {
      const n = Math.min(max - s.quantity, left);
      s.quantity += n;
      left -= n;
    }
    for (let i = 0; i < target.length && left > 0; i++) if (!target[i]) {
      const n = Math.min(max, left);
      target[i] = { itemId, quantity: n };
      left -= n;
    }
    return left;
  };
  return openModal(
    game,
    (close) => {
      const chestGrid = h('div', { class: 'inv-grid' });
      const invGrid = h('div', { class: 'inv-grid' });
      const render = () => {
        chestGrid.replaceChildren(
          ...storage.map((slot, i) =>
            slotButton(game, slot, {
              onClick: () => {
                if (!slot) return;
                const left = inv.add(slot.itemId, slot.quantity);
                storage[i] = left > 0 ? { itemId: slot.itemId, quantity: left } : null;
                onChanged();
                render();
              },
            }),
          ),
        );
        invGrid.replaceChildren(
          ...inv.slots.map((slot, i) =>
            slotButton(game, slot, {
              onClick: () => {
                if (!slot) return;
                const left = putInto(storage, slot.itemId, slot.quantity);
                inv.slots[i] = left > 0 ? { itemId: slot.itemId, quantity: left } : null;
                onChanged();
                render();
              },
            }),
          ),
        );
      };
      render();
      return h(
        'div',
        { class: 'panel ornate modal wide', role: 'dialog', 'aria-label': title },
        h('h2', { text: title }),
        h('div', { class: 'inv-caption', text: 'Содержимое (щелчок — забрать)' }),
        chestGrid,
        h('div', { class: 'inv-caption', text: 'Сумка (щелчок — положить)' }),
        invGrid,
        h('div', { class: 'actions' }, h('button', { class: 'btn small', type: 'button', text: 'Закрыть', onclick: close })),
      );
    },
    onClose,
  );
}

/** Дневник: задания, навыки, временные эффекты, магия. */
export function openJournal(game: Game, onClose: () => void, onCast: (spellId: string) => void): () => void {
  const sys = game.session!.systems;
  return openModal(
    game,
    (close) => {
      const body = h('div');
      const tabs: [string, () => HTMLElement[]][] = [
        [
          'Навыки',
          () =>
            sys.skills.skills
              .filter((s) => !s.hiddenUntil || sys.hasUnlock(s.hiddenUntil))
              .map((s) =>
                h(
                  'div',
                  { class: 'skill-row' },
                  h('span', { text: s.name }),
                  h('div', { class: 'skill-bar' }, h('i', { style: `width:${Math.round(sys.skills.progress(s.id) * 100)}%` })),
                  h('strong', { text: String(sys.skills.level(s.id)) }),
                ),
              ),
        ],
        [
          'Эффекты',
          () => {
            const list = sys.effects.list;
            if (!list.length) return [h('p', { class: 'hint', text: 'Сейчас нет временных эффектов. Их дают еда, зелья, отдых, события и магия.' })];
            return list.map((e) => {
              const d = sys.effects.definition(e.id)!;
              return h('p', {}, h('strong', { text: `${d.name}${e.stacks > 1 ? ` ×${e.stacks}` : ''}` }), ` — ${d.description} Осталось: ${Math.floor(e.remaining / 60)} ч ${Math.round(e.remaining % 60)} мин.`);
            });
          },
        ],
        [
          'Магия',
          () => {
            if (!sys.hasUnlock('unlock.magic')) return [h('p', { class: 'hint', text: 'Магия ещё не пробудилась. Её откроет сюжет (или режим отладки, F9).' })];
            return [
              ...game.content.spells.schools.map((sc) => h('p', {}, h('strong', { text: sc.name }), ` — ${sc.description}`)),
              ...sys.magic.known().map((sp) => {
                const can = sys.magic.canCast(sp.id);
                return h(
                  'div',
                  { class: 'skill-row' },
                  h('span', { text: sp.name }),
                  h('span', { class: 'hint', text: `${sp.manaCost} маны · ${sp.description}` }),
                  h('button', { class: 'btn small', type: 'button', disabled: !can.ok, text: 'Применить', onclick: () => (close(), onCast(sp.id)) }),
                );
              }),
            ];
          },
        ],
      ];
      const tabBar = h('div', { class: 'tabs segmented' });
      const show = (i: number) => {
        tabBar.querySelectorAll('button').forEach((b, j) => b.setAttribute('aria-pressed', String(i === j)));
        body.replaceChildren(...tabs[i][1]());
      };
      tabs.forEach(([name], i) => tabBar.append(h('button', { type: 'button', text: name, onclick: () => show(i) })));
      show(0);
      return h(
        'div',
        { class: 'panel ornate modal wide', role: 'dialog', 'aria-label': 'Дневник' },
        h('h2', { text: 'Дневник' }),
        tabBar,
        body,
        h('div', { class: 'actions' }, h('button', { class: 'btn small', type: 'button', text: 'Закрыть', onclick: close })),
      );
    },
    onClose,
  );
}

export interface DebugAction {
  label: string;
  run: () => string | void | Promise<string | void>;
}

/** Режим отладки (F9): проверка магии, эффектов, времени и строительства без прохождения сюжета. */
export function openDebug(game: Game, actions: DebugAction[], onClose: () => void): () => void {
  return openModal(
    game,
    (close) => {
      const log = h('div', { class: 'debug-log' });
      const write = (msg: string) => (log.textContent = `${msg}\n${log.textContent}`.slice(0, 2000));
      return h(
        'div',
        { class: 'panel modal wide', role: 'dialog', 'aria-label': 'Режим отладки' },
        h('h2', { text: 'Режим отладки' }),
        h('p', { class: 'hint', text: `FPS: ${game.fps}. Изменения из этого окна не являются игровыми и служат для проверки систем.` }),
        h(
          'div',
          { class: 'debug-grid' },
          ...actions.map((a) =>
            h('button', {
              class: 'btn small light',
              type: 'button',
              text: a.label,
              onclick: async () => {
                const r = await a.run();
                write(`${a.label}: ${r ?? 'готово'}`);
              },
            }),
          ),
        ),
        log,
        h('div', { class: 'actions' }, h('button', { class: 'btn small', type: 'button', text: 'Закрыть', onclick: close })),
      );
    },
    onClose,
  );
}
