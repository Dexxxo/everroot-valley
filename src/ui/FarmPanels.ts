/**
 * Окна этапа 03: ящик продажи, лавка, утренний отчёт о продажах, письма.
 * Окна собираются из общих частей интерфейса (пергамент, рамка, кнопки — 9-slice в CSS).
 * Отдельных картинок окон нет и не будет (решение автора 28.12, MODULAR_ART_MASTER_PLAN.md §19).
 */
import type { Game } from '../Game';
import type { ShippingRecord, ShopFail } from '../systems/EconomySystem';
import { qualityOf } from '../systems/InventorySystem';
import { DAYS_PER_SEASON } from '../core/CalendarSystem';
import type { LetterDefinition } from '../core/Content';
import { t } from '../core/i18n';
import { h } from './dom';
import { openModal } from './panels';
import { ItemTransfer } from './ItemGrid';

const QUALITY = ['', 'хорошее', 'отличное', 'исключительное'];


/** Ящик продажи: положить или забрать до конца дня, предварительная выручка. */
export function openShipping(game: Game, onClose: () => void, onChanged: () => void): () => void {
  const s = game.session!;
  const sys = s.systems;
  const lookup = (id: string) => game.content.item(id);
  return openModal(
    game,
    (close) => {
      const total = h('div', { class: 'ship-total' });
      const update = () => {
        const v = sys.shipping.preview(s.calendar.totalDays);
        total.replaceChildren(h('span', { text: 'Предварительная выручка утром: ' }), h('b', { text: `${v} мон.` }));
      };
      const grid = new ItemTransfer(
        game,
        [
          { id: 'bin', title: 'В ящике (заберут вечером, деньги — утром)', slots: sys.shipping.slots, accept: (sl) => sys.prices.isSellable(lookup(sl.itemId)) },
          { id: 'bag', title: 'Сумка (Shift+щелчок — в ящик)', slots: s.inventory.slots, hotbar: true },
        ],
        {
          quick: { bag: 'bin', bin: 'bag' },
          onChanged: () => {
            update();
            onChanged();
          },
          extraInfo: (sl) => {
            const p = sys.prices.sellPrice(sl.itemId, qualityOf(sl), s.calendar.totalDays);
            if (!p) return 'Не продаётся.';
            const why = sys.prices.activeFor(sl.itemId, s.calendar.totalDays).map((m) => `${m.reason} ${m.multiplier > 1 ? '+' : '−'}${Math.round(Math.abs(m.multiplier - 1) * 100)}%`);
            return `Цена: ${p} мон. за шт.${why.length ? ` (${why.join(', ')})` : ''}`;
          },
        },
      );
      update();
      return h(
        'div',
        { class: 'panel ornate modal wide shipping', role: 'dialog', 'aria-label': 'Ящик продажи' },
        h('h2', { text: 'Ящик продажи' }),
        grid.el,
        total,
        h('div', { class: 'actions' }, h('button', { class: 'btn small', type: 'button', text: 'Закрыть', onclick: close })),
      );
    },
    onClose,
  );
}

const SHOP_FAIL: Record<ShopFail, string> = {
  closed: 'Лавка закрыта',
  keeper_away: 'Продавца нет на месте',
  not_in_stock: 'Этого товара нет',
  gold: 'Не хватает монет',
  space: 'Не хватит места в сумке',
  quantity: 'Укажите количество',
};

/** Лавка: товары из данных, покупка нескольких штук, срок роста и сезон семян. */
export function openShop(game: Game, shopId: string, keeperPresent: () => boolean, onClose: () => void, onChanged: () => void): () => void {
  const s = game.session!;
  const sys = s.systems;
  const shop = sys.shops.get(shopId)!;
  return openModal(
    game,
    (close) => {
      const gold = h('div', { class: 'shop-gold' });
      const list = h('div', { class: 'shop-list' });
      const upgrades = h('div', { class: 'shop-list shop-upgrades' });
      const UPGRADE_FAIL: Record<string, string> = {
        closed: 'Лавка закрыта',
        keeper_away: 'Хозяина нет на месте',
        no_tool: 'Нужен сам инструмент — в сумке или в сундуке',
        pending: 'Уже заказано — привезут утром',
        done: 'Уже улучшен',
        gold: 'Не хватает монет',
        materials: 'Не хватает материалов в сумке',
        unknown: 'Такого заказа нет',
      };
      const renderUpgrades = () => {
        const defs = sys.toolUpgrades.all(shopId);
        if (!defs.length) return upgrades.replaceChildren();
        const ctx = () => ({
          gold: s.gold,
          containers: sys.containers(),
          bag: s.inventory.slots,
          shopOpen: sys.shops.isOpenAt(shopId, s.clock.displayMinute, s.calendar.weekday),
          keeperPresent: keeperPresent(),
        });
        upgrades.replaceChildren(
          h('h3', { text: 'Заказ у городского мастера' }),
          h('small', { class: 'shop-upgrades-lead', text: 'Старый инструмент остаётся у вас до утра — новый привезут и положат на его место.' }),
          ...defs.map((d) => {
            const to = game.content.item(d.to)!;
            const mats = d.materials.map(([id, q]) => `${game.content.item(id)?.name ?? id} ×${q} (есть ${s.inventory.count(id)})`).join(', ');
            const chk = sys.toolUpgrades.check(d.id, ctx());
            const state = !chk.ok && (chk.reason === 'pending' || chk.reason === 'done') ? UPGRADE_FAIL[chk.reason] : '';
            return h(
              'div',
              { class: 'shop-row' },
              game.assets.has(to.icon) ? h('img', { src: game.assets.url(to.icon), alt: '' }) : h('span'),
              h('div', { class: 'shop-name' }, h('b', { text: to.name }), h('small', { text: `${d.note} · ${mats}` })),
              h('div', { class: 'shop-price', text: `${sys.toolUpgrades.price(d)} мон.` }),
              state
                ? h('small', { class: 'shop-state', text: state })
                : h('button', {
                    class: 'btn small',
                    type: 'button',
                    text: 'Заказать',
                    onclick: () => {
                      const r = sys.toolUpgrades.order(d.id, ctx(), s.calendar.totalDays);
                      if (!r.ok) return game.toast(UPGRADE_FAIL[r.reason]);
                      s.gold -= r.cost;
                      s.world.setFlag(`tools.ordered.${d.id}`, true);
                      void game.audio.playSfx('sfx.coins');
                      game.toast(`Заказано: ${to.name}. Привезут утром.`);
                      sys.updateQuests();
                      onChanged();
                      render();
                    },
                  }),
            );
          }),
        );
      };
      const render = () => {
        gold.textContent = `У вас: ${s.gold} мон.`;
        renderUpgrades();
        const stock = sys.shops.stock(shopId, sys.hasUnlock);
        list.replaceChildren(
          ...stock.map((entry) => {
            const item = game.content.item(entry.item)!;
            const crop = sys.farming.cropForSeed(entry.item);
            let note = '';
            let warn = '';
            if (crop) {
              const days = sys.farming.growDays(crop);
              const seasons = crop.seasons.map((x) => t(`season.${x}`)).join(', ');
              note = `Нужно ${days} полив${plural(days, '', 'а', 'ов')} до урожая${crop.regrowDays ? `, затем сбор каждые ${crop.regrowDays} дн.` : ''} · ${seasons}`;
              // Этап 06.5: остаток сезона с учётом следующего разрешённого сезона. Оценка не обещает
              // ни дождя, ни полива; рискованную посадку не запрещаем.
              const left = DAYS_PER_SEASON - s.calendar.day;
              const avail = sys.farming.daysAvailable(crop, s.calendar.season, s.calendar.day, DAYS_PER_SEASON);
              if (!crop.seasons.includes(s.calendar.season)) warn = 'Сейчас не сезон для этой культуры.';
              else if (days > avail) warn = `Осталось ${left} дн. сезона — при ежедневном поливе не успеет созреть.`;
              else note += ` · осталось ${left} дн. сезона${avail > left ? ', переживёт смену сезона' : ''}`;
              // 0.7.15: спрос недели — подсказка, что сажать.
              if (entry.item === sys.seedDeal()) note += ' · скидка дня −25%';
              // Подсказываем, только если урожай успеет созреть до конца недели спроса.
              const dm = sys.market?.multiplier(crop.harvestItem) ?? 1;
              const weekLeft = sys.market ? sys.market.week().untilDay - s.calendar.totalDays : 0;
              if (dm > 1 && days <= weekLeft) note += ` · успеет к концу недели: скупщики берут на ${Math.round((dm - 1) * 100)}% дороже`;
              else if (dm < 1) note += ' · на этой неделе переизбыток, продаётся дешевле';
            }
            const qty = h('input', { type: 'number', min: '1', max: '99', value: '1', class: 'shop-qty', 'aria-label': `Количество: ${item.name}` }) as HTMLInputElement;
            const step = (d: number) => {
              qty.value = String(Math.max(1, Math.min(99, (Number(qty.value) || 1) + d)));
            };
            return h(
              'div',
              { class: 'shop-row' },
              game.assets.has(item.icon) ? h('img', { src: game.assets.url(item.icon), alt: '' }) : h('span'),
              h('div', { class: 'shop-name' }, h('b', { text: item.name }), h('small', { text: note || item.description }), warn ? h('small', { class: 'warn', text: warn }) : null),
              h('div', { class: 'shop-price', text: `${entry.price} мон.` }),
              h('div', { class: 'shop-stepper' }, h('button', { class: 'btn tiny', type: 'button', text: '−', onclick: () => step(-1) }), qty, h('button', { class: 'btn tiny', type: 'button', text: '+', onclick: () => step(1) })),
              h('button', {
                class: 'btn small',
                type: 'button',
                text: 'Купить',
                onclick: () => {
                  const n = Math.floor(Number(qty.value) || 0);
                  const r = sys.shops.buy(shopId, entry.item, n, {
                    minute: s.clock.displayMinute,
                    weekday: s.calendar.weekday,
                    gold: s.gold,
                    hasUnlock: sys.hasUnlock,
                    keeperPresent: keeperPresent(),
                    inventory: s.inventory.slots,
                  });
                  if (!r.ok) return game.toast(SHOP_FAIL[r.reason]);
                  s.gold -= r.cost;
                  s.world.setFlag(`shop.bought.${entry.item}`, true);
                  void game.audio.playSfx('sfx.coins');
                  game.toast(`Куплено: ${item.name} ×${n}`);
                  sys.updateQuests();
                  onChanged();
                  render();
                },
              }),
            );
          }),
        );
      };
      render();
      const panel = h(
        'div',
        { class: 'panel ornate modal wide shop', role: 'dialog', 'aria-label': shop.name },
        h('h2', { text: shop.name }),
        h('div', { class: 'shop-hours', text: `Открыто ${shop.hours.open}–${shop.hours.close}` }),
        list,
        upgrades,
        gold,
        h('div', { class: 'actions' }, h('button', { class: 'btn small', type: 'button', text: 'Уйти', onclick: close })),
      );
      return panel;
    },
    onClose,
  );
}


/** Утренний отчёт о продажах. Возвращает промис, который разрешится по закрытию. */
export function showShippingReport(game: Game, record: ShippingRecord): Promise<void> {
  return new Promise((resolve) => {
    openModal(
      game,
      (close) => {
        const rows = record.items.map((l) => {
          const item = game.content.item(l.itemId);
          return h(
            'div',
            { class: 'report-row' },
            item && game.assets.has(item.icon) ? h('img', { src: game.assets.url(item.icon), alt: '' }) : h('span'),
            h('span', { class: 'report-name', text: `${item?.name ?? l.itemId}${l.quality ? ` (${QUALITY[l.quality]})` : ''}` }),
            h('span', { class: 'report-qty', text: `${l.quantity} × ${l.unitPrice}` }),
            h('b', { class: 'report-sum', text: `${l.total}` }),
          );
        });
        const panel = h(
          'div',
          { class: 'panel ornate modal report', role: 'dialog', 'aria-label': 'Выручка' },
          h('h2', { text: 'Утренняя выручка' }),
          h('p', { class: 'report-lead', text: 'Староста забрал ящик вечером и оставил записку с расчётом:' }),
          h('div', { class: 'report-list' }, ...rows),
          h('div', { class: 'report-total' }, h('span', { text: 'Итого' }), h('b', { text: `${record.total} мон.` })),
          h('div', { class: 'actions' }, h('button', { class: 'btn', type: 'button', text: 'Отлично', onclick: close })),
        );
        return panel;
      },
      resolve,
    );
  });
}

/** 0.7.13: утренняя сводка — всё, что случилось за ночь и что ждёт сегодня, одним окном. */
export interface MorningSummary {
  title: string;
  sales: ShippingRecord | null;
  weather: { icon: number; text: string }[];
  farm: string[];
  village: string[];
  todo: string[];
}

export function showMorningSummary(game: Game, m: MorningSummary): Promise<void> {
  return new Promise((resolve) => {
    openModal(
      game,
      (close) => {
        const section = (title: string, lines: string[]) =>
          lines.length ? h('div', { class: 'summary-section' }, h('h3', { text: title }), h('ul', {}, ...lines.map((l) => h('li', { text: l })))) : null;
        const sales = m.sales && m.sales.total > 0
          ? h(
              'div',
              { class: 'summary-section' },
              h('h3', { text: 'Выручка' }),
              h('p', { class: 'report-lead', text: 'Староста забрал ящик вечером и оставил записку с расчётом:' }),
              h(
                'div',
                { class: 'report-list' },
                ...m.sales.items.map((l) => {
                  const item = game.content.item(l.itemId);
                  return h(
                    'div',
                    { class: 'report-row' },
                    item && game.assets.has(item.icon) ? h('img', { src: game.assets.url(item.icon), alt: '' }) : h('span'),
                    h('span', { class: 'report-name', text: `${item?.name ?? l.itemId}${l.quality ? ` (${QUALITY[l.quality]})` : ''}` }),
                    h('span', { class: 'report-qty', text: `${l.quantity} × ${l.unitPrice}` }),
                    h('b', { class: 'report-sum', text: `${l.total}` }),
                  );
                }),
              ),
              h('div', { class: 'report-total' }, h('span', { text: 'Итого' }), h('b', { text: `${m.sales.total} мон.` })),
            )
          : null;
        const icons = game.assets.has('ui.icon.weather') ? game.assets.entry('ui.icon.weather') : null;
        const weather = h(
          'div',
          { class: 'summary-section summary-weather' },
          h('h3', { text: 'Погода' }),
          ...m.weather.map((w) => {
            const icon = h('span', { class: 'summary-wicon' });
            if (icons) {
              icon.style.backgroundImage = `url(${game.assets.url('ui.icon.weather')})`;
              icon.style.backgroundSize = `${icons.frames * 100}% 100%`;
              icon.style.backgroundPosition = `${(w.icon / Math.max(1, icons.frames - 1)) * 100}% 0`;
            }
            return h('div', { class: 'summary-wline' }, icon, h('span', { text: w.text }));
          }),
        );
        return h(
          'div',
          { class: 'panel ornate modal report summary', role: 'dialog', 'aria-label': m.title },
          h('h2', { text: m.title }),
          sales,
          weather,
          section('На ферме', m.farm),
          section('В долине', m.village),
          section('Чем заняться сегодня', m.todo),
          h('div', { class: 'actions' }, h('button', { class: 'btn', type: 'button', text: 'За дело', onclick: close })),
        );
      },
      resolve,
    );
  });
}

/** Письмо из почтового ящика. */
export function openLetter(game: Game, letter: LetterDefinition, onClose: () => void): () => void {
  return openModal(
    game,
    (close) =>
      h(
        'div',
        { class: 'panel ornate modal letter', role: 'dialog', 'aria-label': letter.title },
        h('h2', { text: letter.title }),
        h('div', { class: 'letter-from', text: `От: ${letter.from}` }),
        h('div', { class: 'letter-body' }, ...letter.text.split('\n').map((p) => (p ? h('p', { text: p }) : h('br')))),
        h('div', { class: 'actions' }, h('button', { class: 'btn small', type: 'button', text: 'Закрыть', onclick: close })),
      ),
    onClose,
  );
}

/** Русское окончание по числу: 1 полив, 2 полива, 5 поливов. */
function plural(n: number, one: string, few: string, many: string): string {
  const a = n % 10;
  const b = n % 100;
  if (a === 1 && b !== 11) return one;
  if (a >= 2 && a <= 4 && (b < 12 || b > 14)) return few;
  return many;
}
