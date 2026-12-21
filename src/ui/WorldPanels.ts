import type { Game } from '../Game';
import { qualityOf, type InventorySlot } from '../systems/InventorySystem';
import { ItemTransfer, itemIcon } from './ItemGrid';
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
    ...itemIcon(game, slot),
  ) as HTMLButtonElement;
}

/** Инвентарь: перетаскивание, разделение, подсказки, качество. Первые 12 ячеек — панель быстрого доступа. */
export function openInventory(game: Game, onClose: () => void, onChanged: () => void): () => void {
  const inv = game.session!.inventory;
  const prices = game.session!.systems.prices;
  return openModal(
    game,
    (close) => {
      const grid = new ItemTransfer(game, [{ id: 'bag', title: 'Сумка (верхний ряд — панель быстрого доступа)', slots: inv.slots, hotbar: true }], {
        onChanged,
        extraInfo: (slot) => {
          const p = prices.sellPrice(slot.itemId, qualityOf(slot));
          return p ? `Цена продажи: ${p} мон.` : null;
        },
      });
      return h(
        'div',
        { class: 'panel ornate modal wide', role: 'dialog', 'aria-label': 'Инвентарь' },
        h('h2', { text: 'Сумка' }),
        grid.el,
        h('div', { class: 'actions' }, h('button', { class: 'btn small', type: 'button', text: 'Закрыть', onclick: close })),
      );
    },
    onClose,
  );
}

/** Сундук: перетаскивание и быстрый перенос между сумкой и хранилищем; качество сохраняется. */
export function openChest(
  game: Game,
  title: string,
  storage: (InventorySlot | null)[],
  onClose: () => void,
  onChanged: () => void,
): () => void {
  const inv = game.session!.inventory;
  return openModal(
    game,
    (close) => {
      const grid = new ItemTransfer(
        game,
        [
          { id: 'chest', title: `${title} (Shift+щелчок — в сумку)`, slots: storage },
          { id: 'bag', title: 'Сумка (Shift+щелчок — в сундук)', slots: inv.slots, hotbar: true },
        ],
        { quick: { chest: 'bag', bag: 'chest' }, onChanged },
      );
      return h(
        'div',
        { class: 'panel ornate modal wide', role: 'dialog', 'aria-label': title },
        h('h2', { text: title }),
        grid.el,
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
