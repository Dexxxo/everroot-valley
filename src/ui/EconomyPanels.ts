/**
 * 0.7.15: окна живой экономики — Книга общины (пюпитр у двери ратуши) и мельница
 * (у калитки северной тропы). Собраны из тех же частей, что лавка и ящик продажи.
 */
import type { Game } from '../Game';
import type { CommunityPlace, CommunityReward, CommunitySlot } from '../systems/CommunitySystem';
import { h } from './dom';
import { openModal } from './panels';

const QUALITY_NAME = ['', 'хорошего', 'отличного', 'исключительного'];

function rewardText(r: CommunityReward): string {
  return r.text;
}

/** Книга общины. canDonate = false — только посмотреть (из дневника). */
export function openCommunity(game: Game, canDonate: boolean, onClose: () => void, onChanged: () => void): () => void {
  const s = game.session!;
  const c = s.systems.community!;
  const name = (id: string) => game.content.item(id)?.name ?? id;
  const slotName = (sl: CommunitySlot) => sl.label ?? `${sl.item ? name(sl.item) : sl.tag}${sl.quality ? ` (${QUALITY_NAME[sl.quality]} качества и выше)` : ''}`;
  return openModal(
    game,
    (close) => {
      const body = h('div', { class: 'community-list' });
      const gold = h('div', { class: 'shop-gold' });
      const render = () => {
        gold.textContent = `У вас: ${s.gold} мон. · Восстановлено мест: ${c.placesDone()} из ${c.data.places.length}`;
        body.replaceChildren(
          ...c.data.places.map((p: CommunityPlace) => {
            const open = c.placeOpen(p);
            const done = c.isDone(p.id);
            return h(
              'section',
              { class: `community-place${done ? ' done' : ''}${open ? '' : ' locked'}` },
              h('h3', { text: `${done ? '✓ ' : ''}${p.title}` }),
              h('p', { class: 'hint', text: open ? p.description : (p.locked ?? 'Пока закрыто.') }),
              ...(open
                ? p.bundles.map((b) => {
                    const bdone = c.isDone(b.id);
                    const [have, need] = c.progress(b.id);
                    const rows = b.gold
                      ? [h('li', { text: `Взнос: ${b.gold} мон.` })]
                      : (b.slots ?? []).map((sl, i) => {
                          const got = Math.min(sl.qty, c.given(b.id, i));
                          const inBag = c.fits(sl).reduce((n, f) => n + f.qty, 0);
                          return h(
                            'li',
                            { class: got >= sl.qty ? 'ok' : '' },
                            h('span', { text: `${slotName(sl)}: ${got} / ${sl.qty}` }),
                            got < sl.qty && inBag > 0 ? h('small', { class: 'have', text: ` · в сумке ${inBag}` }) : null,
                          );
                        });
                    const canGive = canDonate && !bdone && (b.gold ? s.gold >= b.gold : (b.slots ?? []).some((sl, i) => c.given(b.id, i) < sl.qty && c.fits(sl).length > 0));
                    return h(
                      'div',
                      { class: `community-bundle${bdone ? ' done' : ''}` },
                      h('div', { class: 'community-head' }, h('b', { text: `${bdone ? '✓ ' : ''}${b.title}` }), b.gold ? null : h('small', { text: `${have} / ${need}` })),
                      h('ul', {}, ...rows),
                      h('small', { class: 'community-reward', text: `Награда: ${rewardText(b.reward)}` }),
                      canDonate && !bdone
                        ? h('button', {
                            class: 'btn small',
                            type: 'button',
                            text: b.gold ? `Внести ${b.gold} мон.` : 'Отдать из сумки',
                            disabled: !canGive,
                            onclick: () => {
                              const n = c.donate(b.id);
                              if (n > 0) {
                                void game.audio.playSfx(b.gold ? 'sfx.coins' : 'sfx.ui_click');
                                if (!b.gold) game.toast(`В книгу общины: ${n} шт.`);
                                s.systems.updateQuests();
                                onChanged();
                                render();
                              }
                            },
                          })
                        : null,
                    );
                  })
                : []),
              open ? h('small', { class: 'community-reward place', text: `Когда всё собрано: ${p.reward.text}` }) : null,
            );
          }),
        );
      };
      render();
      return h(
        'div',
        { class: 'panel ornate modal wide community', role: 'dialog', 'aria-label': 'Книга общины' },
        h('h2', { text: 'Книга общины' }),
        h('p', { class: 'report-lead', text: canDonate ? 'Что принесёте — Ольден запишет. Сдавать можно по частям, хоть по одной штуке.' : 'Сдавать вещи можно у пюпитра с книгой у двери ратуши.' }),
        gold,
        body,
        h('div', { class: 'actions' }, h('button', { class: 'btn small', type: 'button', text: 'Закрыть', onclick: close })),
      );
    },
    onClose,
  );
}

/** Мельница: засыпать зерно, забрать муку. */
export function openMill(game: Game, onClose: () => void, onChanged: () => void): () => void {
  const s = game.session!;
  const m = s.systems.mill!;
  const name = (id: string) => game.content.item(id)?.name ?? id;
  return openModal(
    game,
    (close) => {
      const list = h('div', { class: 'shop-list' });
      const info = h('div', { class: 'shop-gold' });
      const render = () => {
        const ready = m.ready();
        const busy = m.state.jobs.filter((j) => j.readyDay > s.calendar.totalDays);
        info.textContent = `Свободно в жерновах: ${m.room()} из ${m.capacity()}${busy.length ? ` · мелется: ${busy.map((j) => `${name(j.output)} ×${j.qty}`).join(', ')} (готово утром)` : ''}`;
        list.replaceChildren(
          ready.length
            ? h(
                'div',
                { class: 'shop-row' },
                h('span'),
                h('div', { class: 'shop-name' }, h('b', { text: 'Мука готова' }), h('small', { text: ready.map((j) => `${name(j.output)} ×${j.qty}`).join(', ') })),
                h('div'),
                h('div'),
                h('button', {
                  class: 'btn small',
                  type: 'button',
                  text: 'Забрать',
                  onclick: () => {
                    const got = m.collect();
                    if (got.length) game.toast(`Забрано: ${got.map((g) => `${name(g.output)} ×${g.qty}`).join(', ')}`);
                    else game.toast('Сумка полна');
                    onChanged();
                    render();
                  },
                }),
              )
            : h('span', { hidden: true }),
          ...m.data.recipes.map((r) => {
            const have = s.inventory.count(r.input);
            const inPrice = s.systems.prices.sellPrice(r.input, 0, s.calendar.totalDays);
            const outPrice = s.systems.prices.sellPrice(r.output, 0, s.calendar.totalDays);
            const item = game.content.item(r.output);
            return h(
              'div',
              { class: 'shop-row' },
              item && game.assets.has(item.icon) ? h('img', { src: game.assets.url(item.icon), alt: '' }) : h('span'),
              h('div', { class: 'shop-name' }, h('b', { text: `${name(r.input)} → ${name(r.output)}` }), h('small', { text: `В сумке: ${have}. Зерно продаётся по ${inPrice}, мука — по ${outPrice} мон. Готово к утру.` })),
              h('div'),
              h('div'),
              h('button', {
                class: 'btn small',
                type: 'button',
                text: 'Засыпать',
                disabled: have <= 0 || m.room() <= 0,
                onclick: () => {
                  const res = m.grind(r.input, have);
                  if (res.ok) {
                    void game.audio.playSfx('sfx.ui_click');
                    game.toast(`На мельницу: ${name(r.input)} ×${res.qty}. Мука будет утром.`);
                  } else game.toast(res.reason === 'full' ? 'Жернова заняты до утра' : 'Нечего засыпать');
                  onChanged();
                  render();
                },
              }),
            );
          }),
        );
      };
      render();
      return h(
        'div',
        { class: 'panel ornate modal wide mill', role: 'dialog', 'aria-label': 'Мельница' },
        h('h2', { text: 'Мельница' }),
        h('p', { class: 'report-lead', text: 'Засыпьте зерно сегодня — утром заберёте муку. Мука стоит в два-три раза дороже зерна.' }),
        info,
        list,
        h('div', { class: 'actions' }, h('button', { class: 'btn small', type: 'button', text: 'Закрыть', onclick: close })),
      );
    },
    onClose,
  );
}
