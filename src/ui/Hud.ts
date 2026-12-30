import type { Game } from '../Game';
import { formatClock } from '../core/GameClock';
import { t } from '../core/i18n';
import type { LightingPhase } from '../data/types';
import type { StatId } from '../systems/CharacterStats';
import { evaluateQuest } from '../systems/QuestSystem';
import { GOAL_ORDER, currentGoalInfo } from '../systems/CurrentGoal';
import { objectiveWhere, type GoalWhere } from '../systems/QuestCompass';
import { itemIcon } from './ItemGrid';
import { h } from './dom';

/** Порядок клавиш в листе ui.keys (GPT_QUEUE Q37d). */
const HUD_KEYS = ['W', 'A', 'S', 'D', 'E', 'F', 'Q', 'R', 'I', 'J', 'M', 'B', 'C', 'X', 'Z', 'Tab', '1', '2', '3', '4', '5', '6', '7', '8', '9', '0', '-', '=', '↑', '↓', '←', '→'];

export type HudButton = 'inventory' | 'journal' | 'map' | 'build' | 'menu';

/**
 * Интерфейс мира по эталону игрового экрана (docs/art/reference_gameplay.png):
 * слева вверху — логотип и задания; справа вверху — дата, время, деньги и столбец кнопок;
 * слева внизу — портрет и шкалы здоровья/энергии/маны; по центру внизу — панель
 * инструментов; справа внизу — миникарта.
 * На сенсорных экранах портрет и шкалы переезжают наверх (низ занят джойстиком и кнопками).
 */
export class Hud {
  readonly el: HTMLElement;
  private readonly dateEl: HTMLElement;
  private readonly timeEl: HTMLElement;
  private readonly goldEl: HTMLElement;
  private readonly sunEl: HTMLElement;
  private readonly toolbar: HTMLElement;
  private readonly promptEl: HTMLElement;
  private readonly questEl: HTMLElement;
  private readonly effectsEl: HTMLElement;
  private readonly bars = new Map<StatId, { row: HTMLElement; fill: HTMLElement; text: HTMLElement }>();
  readonly minimap: HTMLCanvasElement;
  private readonly minimapDot: HTMLElement;
  private readonly minimapWrap: HTMLElement;
  /** На сенсорных экранах список заданий по умолчанию свёрнут в одну кнопку. */
  /** Свёрнута ли панель заданий: выбор игрока запоминается; на телефоне по умолчанию свёрнута. */
  private questCollapsed = (() => {
    try {
      const v = localStorage.getItem('everroot.ui.questsCollapsed');
      if (v !== null) return v === '1';
    } catch {
      /* хранилище недоступно */
    }
    return true; // P0: по умолчанию одна строка текущей цели
  })();

  constructor(
    private readonly game: Game,
    private readonly onButton: (b: HudButton) => void,
    private readonly onSelectSlot: (i: number) => void,
  ) {
    this.sunEl = h('div', { class: 'hud-sun' }, h('i'));
    this.dateEl = h('div', { class: 'hud-box' });
    this.timeEl = h('div', { class: 'hud-box' });
    this.goldEl = h('div', { class: 'hud-box hud-gold' });
    this.toolbar = h('div', { class: 'hud-toolbar', role: 'toolbar', 'aria-label': 'Панель быстрого доступа' });
    this.promptEl = h('div', { class: 'hud-prompt', hidden: true });
    this.questEl = h('div', { class: 'hud-quests panel ornate' });
    this.effectsEl = h('div', { class: 'hud-effects' });

    // 0.7.14 (автор): аватарка героя в HUD не нужна — место отдаём игре, остаются полоски.
    // 0.7.17 (автор): на месте аватарки — компас Дамиана. Стрелка всегда к цели, нажатие — выбор задания.
    this.dialNeedle = h('i', { class: 'hud-compass-needle' });
    this.dial = h(
      'button',
      { class: 'hud-portrait hud-compass', type: 'button', hidden: true, title: 'Компас: выбрать задание', 'aria-label': 'Компас: выбрать задание', onclick: () => this.onButton('journal') },
      h('b', { class: 'hud-compass-face' }),
      this.dialNeedle,
    );
    const statsBlock = h(
      'div',
      { class: 'hud-stats' },
      this.dial,
      h('div', { class: 'hud-bars' }, ...(['health', 'energy', 'mana'] as StatId[]).map((id) => this.bar(id)), this.effectsEl),
    );

    const btn = (b: HudButton, label: string, title: string) =>
      h(
        'button',
        {
          class: `hud-btn hud-btn-${b}`,
          type: 'button',
          title,
          'aria-label': title,
          onclick: () => {
            buttons.classList.remove('open');
            this.onButton(b);
          },
        },
        h('span', { text: label }),
      );
    // Телефон (P0): одна кнопка «☰» открывает лист с остальными разделами; на ПК её не видно.
    const more = h(
      'button',
      {
        class: 'hud-btn hud-btn-more',
        type: 'button',
        title: 'Меню',
        'aria-label': 'Открыть меню: сумка, дневник, карта, стройка, настройки',
        'aria-expanded': 'false',
        onclick: () => {
          const open = buttons.classList.toggle('open');
          more.setAttribute('aria-expanded', String(open));
        },
      },
      h('span', { text: '☰' }),
    );
    const buttons = h('div', { class: 'hud-buttons' });
    document.addEventListener(
      'pointerdown',
      (e) => {
        if (buttons.classList.contains('open') && !buttons.contains(e.target as Node)) {
          buttons.classList.remove('open');
          more.setAttribute('aria-expanded', 'false');
        }
      },
      true,
    );

    this.minimap = h('canvas', { class: 'hud-minimap-canvas', width: 160, height: 120 }) as HTMLCanvasElement;
    this.minimapDot = h('div', { class: 'hud-minimap-dot' });
    this.minimapWrap = h('div', { class: 'hud-minimap', onclick: () => this.onButton('map') }, h('div', { class: 'hud-minimap-inner' }, this.minimap, this.minimapDot));

    this.el = h(
      'div',
      { class: 'hud' },
      h('div', { class: 'hud-topleft' }, h('div', { class: 'hud-logo', text: t('game.title') }), this.questEl),
      h(
        'div',
        { class: 'hud-topright' },
        h('div', { class: 'hud-clock', 'aria-live': 'off' }, this.sunEl, this.dateEl, this.timeEl, this.goldEl),
        (buttons.append(
          more,
          btn('inventory', 'Сумка', 'Инвентарь (I)'),
          btn('journal', 'Дневник', 'Дневник: задания, навыки, эффекты (J)'),
          btn('map', 'Карта', 'Карта (M)'),
          btn('build', 'Стройка', 'Режим строительства (B)'),
          btn('menu', 'Меню', 'Меню и настройки (Esc)'),
        ),
        buttons),
      ),
      statsBlock,
      this.toolbar,
      this.promptEl,
      this.minimapWrap,
    );
    this.renderToolbar();
    this.refreshQuests();
  }

  private weatherKey = '';
  private weatherEl: HTMLElement | null = null;

  private bar(id: StatId): HTMLElement {
    const fill = h('div', { class: 'fill' });
    const text = h('div', { class: 'value' });
    const label = { health: 'Здоровье', energy: 'Энергия', mana: 'Мана' }[id];
    const row = h('div', { class: `hud-bar hud-bar-${id}`, title: label, role: 'meter', 'aria-label': label }, h('i', { class: 'icon' }), h('div', { class: 'track' }, fill, text));
    this.bars.set(id, { row, fill, text });
    return row;
  }

  update(phase: LightingPhase): void {
    const s = this.game.session!;
    const cal = s.calendar;
    const dateText = `${t(`season.${cal.season}`)}, ${cal.day}`;
    const kind = s.systems.weatherToday;
    const wdef = s.systems.weather.definition(kind);
    if (this.weatherKey !== kind) {
      this.weatherKey = kind;
      const icon = h('span', { class: 'hud-weather', title: wdef?.label ?? '', 'aria-label': wdef?.label ?? '' });
      const assets = this.game.assets;
      if (assets.has('ui.icon.weather')) {
        const n = assets.entry('ui.icon.weather').frames;
        icon.style.backgroundImage = `url(${assets.url('ui.icon.weather')})`;
        icon.style.backgroundSize = `${n * 100}% 100%`;
        icon.style.backgroundPosition = `${((wdef?.icon ?? 0) / Math.max(1, n - 1)) * 100}% 0`;
      }
      this.weatherEl = icon;
    }
    this.dateEl.replaceChildren(h('span', { text: dateText }), ...(this.weatherEl ? [this.weatherEl] : []));
    this.timeEl.textContent = `${t(`weekday.short.${cal.weekday}`)}, ${formatClock(s.clock.displayMinute)}`;
    this.goldEl.textContent = s.gold.toLocaleString('ru-RU');
    this.sunEl.dataset.phase = phase;
    this.updateStats();
  }

  updateStats(): void {
    const sys = this.game.session!.systems;
    for (const [id, b] of this.bars) {
      const hidden = sys.stats.isHidden(id, sys.hasUnlock);
      b.row.hidden = hidden;
      if (hidden) continue;
      const v = sys.stats.get(id);
      const max = sys.stats.max(id);
      b.fill.style.width = `${(v / max) * 100}%`;
      b.text.textContent = `${Math.round(v)}/${max}`;
      b.row.setAttribute('aria-valuenow', String(Math.round(v)));
    }
    const effects = sys.effects.list;
    this.effectsEl.replaceChildren(
      ...effects.map((e) => {
        const def = sys.effects.definition(e.id)!;
        const left = Math.max(0, Math.round(e.remaining));
        return h('span', { class: 'hud-effect', title: `${def.name}: ${def.description} (ещё ${Math.floor(left / 60)} ч ${left % 60} мин)` }, def.name);
      }),
    );
  }

  refreshQuests(): void {
    const sys = this.game.session!.systems;
    const world = this.game.session!.world;
    const quests = this.game.content.quests.filter((q) => sys.activeQuests.includes(q.id));
    if (!quests.length) {
      this.goalWhere = null;
      this.questEl.hidden = true;
      return;
    }
    this.questEl.hidden = false;
    this.questEl.classList.toggle('collapsed', this.questCollapsed);
    // 0.7.1: одна текущая цель — из тех же заданий и флагов (src/systems/CurrentGoal.ts).
    const session = this.game.session!;
    const cells = sys.farming.cellsOn('map.farm').filter((c) => c.cell.crop);
    const evalQ = (q: (typeof quests)[number]) => evaluateQuest(q, (k) => world.getFlag(k), sys.check).objectives.find((x) => !x.done);
    const info = currentGoalInfo({
        whereOf: (q, oid) => objectiveWhere(q, oid),
        flag: (k) => world.getFlag(k),
        active: quests,
        openObjective: (q) => evalQ(q),
        firstDay: session.calendar.totalDays === (this.game.content.index.newGame.calendar.day ?? 1) && session.calendar.year === 1 && session.calendar.season === this.game.content.index.newGame.calendar.season,
        minute: session.clock.displayMinute,
        unwateredCrops: cells.filter((c) => !c.cell.watered && !sys.farming.isRipe(c.cell.crop!)).length,
        ripeCrops: cells.filter((c) => sys.farming.isRipe(c.cell.crop!)).length,
        shippingPending: sys.shipping.lines().length,
      });
    // 0.7.17: задание, выбранное для компаса в дневнике, важнее автоматической цели.
    const trackedId = String(world.getFlag('compass.track') ?? '');
    const tracked = quests.find((q) => q.id === trackedId);
    const tOpen = tracked ? evalQ(tracked) : undefined;
    const goal = tracked && tOpen ? { text: tOpen.count ? `${tOpen.text} (${tOpen.count[0]}/${tOpen.count[1]})` : tOpen.text, where: objectiveWhere(tracked, tOpen.id) } : info;
    const firstOpen = goal?.text ?? quests[0].title;
    // Компас берёт «где» отсюда — одна цель на строку и стрелку.
    this.goalWhere = goal?.where ?? null;
    const rank = (id: string) => (GOAL_ORDER.includes(id) ? GOAL_ORDER.indexOf(id) : 99);
    quests.sort((a, b) => rank(a.id) - rank(b.id));
    const toggle = h('button', {
      class: 'hud-quests-toggle',
      type: 'button',
      text: this.questCollapsed ? `Сейчас: ${firstOpen} ▸` : 'Задания ▾',
      title: this.questCollapsed ? 'Показать задания' : 'Свернуть задания',
      'aria-expanded': String(!this.questCollapsed),
      onclick: () => {
        this.questCollapsed = !this.questCollapsed;
        try {
          localStorage.setItem('everroot.ui.questsCollapsed', this.questCollapsed ? '1' : '0');
        } catch {
          /* не страшно */
        }
        this.refreshQuests();
      },
    });
    // Развёрнуто — компактно: до трёх заданий, только невыполненные шаги (до трёх на задание).
    const MAX = 3;
    const shown = quests.slice(0, MAX);
    const items = this.questCollapsed
      ? []
      : shown.map((q) => {
          const full = evaluateQuest(q, (k) => world.getFlag(k), sys.check);
          const open = full.objectives.filter((o) => !o.done);
          const v = { ...full, objectives: (open.length ? open : full.objectives).slice(0, 3) };
          return h(
            'div',
            { class: 'hud-quest' },
            h('strong', { text: q.title }),
            h(
              'ul',
              {},
              ...v.objectives.map((o) =>
                h(
                  'li',
                  { class: o.done ? 'done' : '' },
                  h('i', { class: 'check' }),
                  h('span', { text: o.text }),
                  o.count ? h('em', { text: ` (${o.count[0]}/${o.count[1]})` }) : null,
                ),
              ),
            ),
          );
        });
    if (!this.questCollapsed && quests.length > MAX) items.push(h('div', { class: 'hud-quest-more', text: `Ещё ${quests.length - MAX} — в дневнике (J)` }));
    const note = this.goalNote ? h('div', { class: 'hud-goal-note', text: this.goalNote }) : null;
    this.questEl.replaceChildren(toggle, ...(note ? [note] : []), ...items);
  }

  private dial!: HTMLElement;
  private dialNeedle!: HTMLElement;
  private dialAngle = 0;
  /** Компас в HUD: угол стрелки на экране (рад, 0 — вверх) или null — цели нет, стрелка «ищет». */
  setCompass(owned: boolean, angle: number | null, dt: number): void {
    this.dial.hidden = !owned;
    if (!owned) return;
    const target = angle ?? this.dialAngle + Math.sin(performance.now() / 700) * 0.6 * dt;
    // Плавный поворот по кратчайшей дуге, как у настоящей стрелки.
    let d = target - this.dialAngle;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    this.dialAngle += d * Math.min(1, dt * 8);
    this.dialNeedle.style.transform = `rotate(${this.dialAngle}rad)`;
    this.dial.classList.toggle('idle', angle === null);
  }

  /** 0.7.17: куда идти по текущей цели (читает компас в WorldScene). */
  goalWhere: GoalWhere | null = null;
  private goalNote = '';
  /** Пояснение под строкой цели: где житель, чем добыть ресурс. */
  setGoalNote(text: string): void {
    if (text === this.goalNote) return;
    this.goalNote = text;
    const el = this.questEl.querySelector('.hud-goal-note');
    if (el && text) el.textContent = text;
    else this.refreshQuests();
  }

  renderToolbar(): void {
    const s = this.game.session!;
    const slots = s.inventory.slots.slice(0, 12);
    this.toolbar.replaceChildren(
      ...slots.map((slot, i) => {
        const item = slot ? this.game.content.item(slot.itemId) : undefined;
        const key = i < 9 ? String(i + 1) : i === 9 ? '0' : i === 10 ? '-' : '=';
        return h(
          'button',
          {
            class: 'hud-slot',
            type: 'button',
            'aria-pressed': String(i === s.inventory.selected),
            title: item ? `${item.name} — ${item.description}` : '',
            onclick: () => this.onSelectSlot(i),
          },
          h('span', { class: 'key', text: key }),
          ...itemIcon(this.game, slot),
          item?.use?.farm === 'water' ? this.waterGauge() : null,
        );
      }),
    );
  }

  /** Запас воды в лейке — тонкая полоска на ячейке. */
  private waterGauge(): HTMLElement {
    const can = this.game.session!.systems.farming.can;
    const pct = can.capacity ? (can.water / can.capacity) * 100 : 0;
    return h(
      'span',
      { class: `water-gauge${can.water === 0 ? ' empty' : ''}`, title: `Вода: ${can.water}/${can.capacity}` },
      h('i', { style: `width:${pct}%` }),
    );
  }

  /**
   * Подсказка действия. С клавишей (0.7.13) — нарисованная клавиша из ui.keys (Q37d),
   * если лист есть; иначе текстом «E — …».
   */
  setPrompt(text: string | null, key?: string): void {
    this.promptEl.hidden = !text;
    if (!text) return;
    const assets = this.game.assets;
    // 0.7.15: с геймпада действие — кнопка A.
    if (key && this.game.input.lastDevice === 'gamepad') {
      this.promptEl.replaceChildren(h('span', { class: 'padcap', 'aria-label': 'Кнопка A', text: 'A' }), h('span', { text }));
      return;
    }
    const idx = key ? HUD_KEYS.indexOf(key) : -1;
    if (idx < 0 || !assets.has('ui.keys') || !assets.isFinal('ui.keys')) {
      this.promptEl.textContent = key ? `${key} — ${text}` : text;
      return;
    }
    const cap = h('span', { class: 'keycap', 'aria-label': key });
    cap.style.backgroundImage = `url(${assets.url('ui.keys')})`;
    cap.style.backgroundPosition = `${-(idx % 16) * 2}em ${-Math.floor(idx / 16) * 2}em`;
    this.promptEl.replaceChildren(cap, h('span', { text }));
  }

  /** Положение героя на миникарте (доли 0..1). */
  setMinimapPlayer(fx: number, fy: number): void {
    this.minimapDot.style.left = `${fx * 100}%`;
    this.minimapDot.style.top = `${fy * 100}%`;
  }

  setMinimapImage(source: HTMLCanvasElement | null, aspect: number): void {
    const ctx = this.minimap.getContext('2d')!;
    const w = 160;
    const hgt = Math.round(w / aspect);
    this.minimap.width = w;
    this.minimap.height = hgt;
    ctx.imageSmoothingEnabled = true;
    if (source) ctx.drawImage(source, 0, 0, w, hgt);
  }

  setVisible(visible: boolean): void {
    this.el.classList.toggle('hud-hidden', !visible);
  }

  setBuildMode(on: boolean): void {
    this.el.classList.toggle('hud-build', on);
  }
}
