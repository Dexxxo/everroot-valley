import { evaluateQuest } from '../systems/QuestSystem';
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
/** 0.7.17: задания и выбор, куда вести компас (подарок Дамиана). */
function questsTab(game: Game, close: () => void): HTMLElement[] {
  const s = game.session!;
  const sys = s.systems;
  const world = s.world;
  const quests = game.content.quests.filter((q) => sys.activeQuests.includes(q.id));
  if (!quests.length) return [h('p', { class: 'hint', text: 'Сейчас заданий нет. Загляни к жителям: у кого-нибудь обязательно найдётся дело.' })];
  const owned = !!world.getFlag('compass.owned');
  const tracked = String(world.getFlag('compass.track') ?? '');
  const set = (id: string) => {
    world.setFlag('compass.track', id);
    game.toast(id ? 'Стрелка компаса повернулась к новому делу' : 'Компас снова сам выбирает, что важнее');
    close();
  };
  const head = owned
    ? h('div', { class: 'quest-track-row' + (tracked ? '' : ' on') }, h('strong', { text: 'Само подскажет' }), h('span', { class: 'hint', text: 'компас ведёт к тому, что сейчас важнее' }), tracked ? h('button', { class: 'btn small compass-track', type: 'button', text: 'Выбрать', onclick: () => set('') }) : null)
    : h('p', { class: 'hint', text: 'Компаса пока нет. Загляни в почтовый ящик у дома.' });
  return [
    head,
    ...quests.map((q) => {
      const v = evaluateQuest(q, (k) => world.getFlag(k), sys.check);
      const open = v.objectives.filter((o) => !o.done);
      const on = tracked === q.id;
      return h(
        'div',
        { class: 'quest-track-row' + (on ? ' on' : '') },
        h('strong', { text: q.title }),
        h('span', { text: open.map((o) => (o.count ? `${o.text} (${o.count[0]}/${o.count[1]})` : o.text)).join(' · ') || 'всё готово' }),
        owned && !on ? h('button', { class: 'btn small compass-track', type: 'button', text: 'Вести компасом', onclick: () => set(q.id) }) : null,
      );
    }),
  ];
}

export function openJournal(game: Game, onClose: () => void, onCast: (spellId: string) => void): () => void {
  const sys = game.session!.systems;
  return openModal(
    game,
    (close) => {
      const body = h('div');
      const tabs: [string, () => HTMLElement[]][] = [
        ['Задания', () => questsTab(game, close)],
        ['Жители', () => residentsTab(game)],
        ['Календарь', () => calendarTab(game)],
        [
          'Навыки',
          () => [
            ...sys.skills.skills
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
            ...pathPerks(game),
          ],
        ],
        [
          'Община',
          () => {
            const c = sys.community;
            if (!c || !c.open) return [h('p', { class: 'hint', text: 'Ольден ещё не показывал Книгу общины.' })];
            return [
              h('p', { class: 'hint', text: 'Сдавать вещи — у пюпитра с книгой у двери ратуши.' }),
              ...c.data.places.map((p) =>
                h(
                  'div',
                  { class: 'community-mini' },
                  h('strong', { text: `${c.isDone(p.id) ? '✓ ' : ''}${p.title}` }),
                  c.placeOpen(p)
                    ? h('ul', {}, ...p.bundles.map((b) => {
                        const [a, n] = c.progress(b.id);
                        return h('li', { text: `${c.isDone(b.id) ? '✓ ' : ''}${b.title}${b.gold ? ` — ${b.gold} мон.` : ` — ${a} / ${n}`}` });
                      }))
                    : h('p', { class: 'hint', text: p.locked ?? 'Пока закрыто.' }),
                ),
              ),
            ];
          },
        ],
        [
          'Увлечения',
          () => {
            const list = sys.hobbies.known();
            if (!list.length) return [h('p', { class: 'hint', text: 'Пока ничего. У жителей есть свои дела и увлечения — присмотритесь к ним.' })];
            const LABEL: Record<string, string> = { DISCOVERED: 'узнали', INVITED: 'приглашены', TRIED: 'попробовали', AVAILABLE: 'открыто' };
            return list.map((x) => {
              const mentor = game.content.social.residents.find((r) => r.id === x.def.mentor)?.name ?? '';
              return h('p', {}, h('strong', { text: x.def.name }), ` · ${mentor} · ${LABEL[x.state] ?? ''} — ${x.text}`);
            });
          },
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

const TIER_NAMES: Record<string, string> = { love: 'Обожает', like: 'Нравится', neutral: 'Всё равно', dislike: 'Не нравится', hate: 'Терпеть не может' };
const STAT_NAMES: [string, string][] = [
  ['trust', 'Доверие'],
  ['respect', 'Уважение'],
  ['affection', 'Симпатия'],
  ['resentment', 'Обида'],
];

/** Дневник: жители, с которыми игрок знаком. Неизвестные тайны и сведения скрыты. */
const SEASON_NAMES: Record<string, string> = { spring: 'весны', summer: 'лета', autumn: 'осени', winter: 'зимы' };
const SEASON_TITLES: Record<string, string> = { spring: 'Весна', summer: 'Лето', autumn: 'Осень', winter: 'Зима' };
const KIND_ICON: Record<string, string> = { festival: '🎪', fair: '🎪', exhibition: '🖼', birthday: '🎂' };

/** Календарь сезона (этап 05): праздники, выставки, дни рождения знакомых. Неизвестное не раскрывается. */
function calendarTab(game: Game): HTMLElement[] {
  const s = game.session!;
  const season = s.calendar.season;
  const entries = s.systems.events.calendarFor(season);
  const grid = h('div', { class: 'cal-grid' });
  for (let d = 1; d <= 28; d++) {
    const here = entries.filter((e) => e.day === d);
    const cell = h('div', { class: `cal-day${d === s.calendar.day ? ' today' : ''}${here.length ? ' has' : ''}`, title: here.map((e) => e.name).join(', ') }, h('b', { text: String(d) }));
    for (const e of here) cell.append(h('span', { class: `cal-mark ${e.status}`, text: KIND_ICON[e.kind] ?? '•' }));
    grid.append(cell);
  }
  const list = h('ul', { class: 'cal-list' });
  for (const e of entries) {
    const when = e.day === s.calendar.day ? 'сегодня' : e.day < s.calendar.day ? 'прошло' : `через ${e.day - s.calendar.day} дн.`;
    const note = e.status === 'scheduled' ? 'вы приглашены' : e.status === 'done' ? 'состоялось' : e.status === 'locked' ? 'пока не для вас' : '';
    list.append(h('li', { class: e.status }, h('span', { text: `${e.day}. ${KIND_ICON[e.kind] ?? ''} ${e.name}` }), h('small', { text: [when, note].filter(Boolean).join(' · ') })));
  }
  return [
    h('h3', { text: `${SEASON_TITLES[season] ?? season}, год ${s.calendar.year}` }),
    grid,
    entries.length ? list : h('p', { class: 'hint', text: 'В этом сезоне пока ничего не намечено. Приглашения приходят по почте.' }),
  ];
}

function residentsTab(game: Game): HTMLElement[] {
  const s = game.session!;
  const social = s.systems.social;
  const met = social.residents.filter((r) => !r.metFlag || s.world.getFlag(r.metFlag));
  if (!met.length) return [h('p', { class: 'hint', text: 'Вы пока ни с кем не знакомы. Загляните в Эвервуд.' })];
  const list = h('div', { class: 'res-list' });
  const card = h('div', { class: 'res-card' });
  const select = (id: string) => {
    list.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.id === id)));
    card.replaceChildren(...residentCard(game, id));
  };
  for (const r of met) list.append(h('button', { type: 'button', class: 'res-tab', 'data-id': r.id, text: r.name, onclick: () => select(r.id) }));
  select(met[0].id);
  return [h('div', { class: 'residents' }, list, card)];
}

/** 0.7.13: открытые ветки путей и выбранные улучшения (ярус I). */
const PATH_INFO: Record<string, { name: string; perks: Record<string, string> }> = {
  earth: { name: 'Земля', perks: { rows: 'Ровные грядки — мотыга и лейка тратят на 15% меньше сил', seed_eye: 'Глаз на семена — семена у Томаса на 10% дешевле' } },
  forest: { name: 'Лес', perks: { quiet_step: 'Тихий шаг — топор тратит на 15% меньше сил', colors: 'Цвета долины — Селин просит находки для красок' } },
  craft: { name: 'Ремесло', perks: { clean_chip: 'Чистый скол — кирка −15% сил, камень иногда даёт лишний', own_measure: 'Своя мерка — заказы у городского мастера на 15% дешевле' } },
  people: { name: 'Люди', perks: { gossip: 'Слух с площади — слух дня в утренней сводке', to_the_point: 'К месту — первый разговор за день даёт плюс к симпатии' } },
};
function pathPerks(game: Game): HTMLElement[] {
  const w = game.session!.world;
  const rows = Object.entries(PATH_INFO)
    .filter(([p]) => w.getFlag(`path.${p}.tier1`))
    .map(([p, info]) => {
      const perk = String(w.getFlag(`path.${p}.perk1`) ?? '');
      return h('p', {}, h('strong', { text: `${info.name}, ярус I: ` }), info.perks[perk] ?? 'улучшение не выбрано');
    });
  return rows.length ? [h('h4', { text: 'Пути' }), ...rows] : [];
}

/** Портрет в дневнике: если ещё не загружен, догружаем (раньше показывалась заглушка). */
function lazyPortrait(game: Game, id: string, alt: string): HTMLElement {
  const img = h('img', { class: 'res-portrait', alt }) as HTMLImageElement;
  if (game.assets.isFinal(id)) img.src = game.assets.url(id);
  else void game.assets.load([id]).then(() => (img.src = game.assets.url(id)));
  return img;
}

/** 0.7.13: сердечки дружбы как в Stardew (ChatGPT Q37c): 10 сердец, симпатия 0…100. */
function hearts(game: Game, affection: number): HTMLElement | null {
  if (!game.assets.has('ui.hearts') || !game.assets.isFinal('ui.hearts')) return null;
  const v = Math.max(0, Math.min(100, affection));
  const row = h('div', { class: 'res-hearts', title: `Симпатия: ${Math.round(v)} из 100` });
  for (let i = 0; i < 10; i++) {
    const left = v - i * 10;
    const frame = left >= 8 ? 2 : left >= 3 ? 1 : 0;
    const icon = h('i');
    icon.style.backgroundImage = `url(${game.assets.url('ui.hearts')})`;
    icon.style.backgroundPosition = `${-frame * 20}px 0`;
    row.append(icon);
  }
  return row;
}

function residentCard(game: Game, id: string): HTMLElement[] {
  const s = game.session!;
  const social = s.systems.social;
  const r = social.resident(id)!;
  const cast = game.content.cast.find((c) => c.id === r.cast);
  const portraitId = cast?.portraits?.[cast.defaultOutfit]?.[social.moodEmotion(id) as 'neutral'] ?? cast?.portraits?.[cast.defaultOutfit]?.neutral;
  const rel = s.relationships.peek(id, 'player');
  const statuses = social.statusesOf(id, 'player').map((x) => social.statusLabel(x));
  const known = social.state.known[id] ?? {};
  const knownItems = Object.entries(known);
  const others = social.residents
    .filter((o) => o.id !== id && (!o.metFlag || s.world.getFlag(o.metFlag)))
    .map((o) => ({ o, st: social.knownStatusesOf(id, o.id).filter((x) => x !== 'stranger') }))
    .filter((x) => x.st.length);
  const chapters = s.content.social.arcs.flatMap((a) => a.chapters.filter((c) => social.chapterSeen(c.id) && a.residents.includes(id)).map((c) => ({ a, c })));
  const secrets = r.secrets ?? [];
  const known_ = secrets.filter((x) => social.state.secrets.includes(x.id));
  const log = social.logFor(id).slice(-8).reverse();
  // Этап 06.2: что житель ценит (общая подсказка) и известные герою нерешённые недоразумения.
  // Никаких шкал готовности и точных условий — только открытые сведения.
  const fr = s.systems.friendship;
  const values = fr.profile(id)?.values;
  const conflicts = fr.openConflicts(id).map((c) => {
    const state = c.apologyAccepted ? 'извинения приняты, но дело ещё не исправлено' : s.calendar.totalDays - c.openedDay < fr.config.repair.minDaysAfterConflict ? 'пока не готов(а) это обсуждать' : 'можно спокойно поговорить';
    return `${c.summary ?? 'Недоразумение'} — ${state}.`;
  });
  return [
    h(
      'div',
      { class: 'res-head' },
      portraitId && game.assets.has(portraitId) ? lazyPortrait(game, portraitId, r.name) : h('div', { class: 'res-portrait' }),
      h(
        'div',
        {},
        h('h3', { text: r.name }),
        hearts(game, (rel?.stats as Record<string, number> | undefined)?.affection ?? 0),
        h('p', { class: 'hint', text: `${r.profession} · ${years(r.age)} · день рождения ${r.birthday.day} ${SEASON_NAMES[r.birthday.season] ?? ''}` }),
        h('p', { text: r.about }),
        h('p', {}, h('strong', { text: 'С вами: ' }), statuses.join(', ') || 'Незнакомцы', h('span', { class: 'hint', text: ` · настроение: ${social.moodLabel(id).toLowerCase()}` })),
      ),
    ),
    h(
      'div',
      { class: 'res-stats' },
      ...STAT_NAMES.map(([k, name]) => {
        const v = (rel?.stats as Record<string, number> | undefined)?.[k] ?? 0;
        const pct = k === 'resentment' ? v : (v + 100) / 2;
        return h('div', { class: `skill-row res-stat ${k}` }, h('span', { text: name }), h('div', { class: 'skill-bar' }, h('i', { style: `width:${Math.round(pct)}%` })));
      }),
    ),
    ...(values ? [h('p', { class: 'hint', text: `Что важно: ${values}` })] : []),
    ...(conflicts.length ? [h('h4', { text: 'Не решено' }), ...conflicts.map((t) => h('p', { text: t }))] : []),
    h('h4', { text: 'Известные предпочтения' }),
    knownItems.length
      ? h('p', {}, knownItems.map(([item, tier]) => `${TIER_NAMES[tier]}: ${game.content.item(item)?.name ?? item}`).join(' · '))
      : h('p', { class: 'hint', text: 'Пока неизвестны — подарите что-нибудь и посмотрите на реакцию.' }),
    ...(others.length
      ? [h('h4', { text: 'Отношения с другими' }), h('p', {}, others.map((x) => `${x.o.name}: ${x.st.map((st) => social.statusLabel(st).toLowerCase()).join(', ')}`).join(' · '))]
      : []),
    ...(chapters.length
      ? [h('h4', { text: 'Главы истории' }), ...chapters.map(({ a, c }) => h('p', {}, h('strong', { text: `${a.title}. ${c.title}. ` }), social.chapterSummary(c)))]
      : []),
    h('h4', { text: 'Тайны' }),
    ...known_.map((x) => h('p', {}, h('strong', { text: `${x.title}. ` }), x.text)),
    h('p', { class: 'hint', text: secrets.length - known_.length > 0 ? 'Кажется, здесь есть что-то, о чём вы пока не знаете.' : known_.length ? 'Больше секретов нет.' : 'Ничего не известно.' }),
    h('h4', { text: 'Совместные события' }),
    ...(log.length ? log.map((l) => h('p', { class: 'res-log' }, h('span', { class: 'hint', text: `День ${l.day}. ` }), l.text)) : [h('p', { class: 'hint', text: 'Пока ничего памятного.' })]),
  ];
}

function years(n: number): string {
  const d = n % 10;
  const dd = n % 100;
  const w = dd >= 11 && dd <= 14 ? 'лет' : d === 1 ? 'год' : d >= 2 && d <= 4 ? 'года' : 'лет';
  return `${n} ${w}`;
}
