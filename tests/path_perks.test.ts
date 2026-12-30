import { beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ContentDatabase } from '../src/core/Content';
import { GameSession } from '../src/core/Session';
import { ROOT } from './helpers';

let content: ContentDatabase;
const profile = { name: 'Тест', farmName: 'Ручей', hero: 'hero.female', favoriteActivity: 'farming' } as never;

beforeAll(async () => {
  globalThis.fetch = (async (url: string) => {
    const rel = String(url).replace(/^.*?data\//, '');
    return { ok: true, status: 200, json: async () => JSON.parse(readFileSync(resolve(ROOT, 'public/data', rel), 'utf8')) };
  }) as never;
  content = new ContentDatabase('/');
  await content.load();
});

describe('0.7.13: улучшения путей, ярус I', () => {
  it('каждый .done-сценарий гостя предлагает выбор из двух улучшений', () => {
    for (const p of ['thomas', 'selin', 'faris', 'olden']) {
      const sc = content.scripts.get(`dialogue.guest.${p}.done`)! as unknown as { steps: { op?: string }[] };
      const ch = sc.steps.find((s) => s.op === 'choice' && JSON.stringify(s).includes('perk1')) as unknown as { options: { effects?: { set: string }[] }[] };
      expect(ch.options).toHaveLength(2);
      for (const o of ch.options) expect(o.effects?.[0].set).toMatch(/^path\.\w+\.perk1$/);
    }
  });

  it('энергия инструментов −15% только с выбранным улучшением', () => {
    const s = GameSession.newGame(content, profile);
    const sys = s.systems;
    expect(sys.toolEnergy('hoe')).toBe(1);
    s.world.setFlag('path.earth.perk1', 'rows');
    expect(sys.toolEnergy('hoe')).toBe(0.85);
    expect(sys.toolEnergy('water')).toBe(0.85);
    expect(sys.toolEnergy('axe')).toBe(1);
    s.world.setFlag('path.forest.perk1', 'quiet_step');
    expect(sys.toolEnergy('axe')).toBe(0.85);
    s.world.setFlag('path.craft.perk1', 'clean_chip');
    expect(sys.toolEnergy('pickaxe')).toBe(0.85);
  });

  it('«Глаз на семена» снижает цену семян у Томаса, но не саженцев', () => {
    const s = GameSession.newGame(content, profile);
    const sys = s.systems;
    // Скидка дня (0.7.15) случайна по семени мира — здесь проверяем только улучшение.
    sys.seedDeal = () => null;
    const all = () => sys.shops.stock('shop.seeds', () => true);
    const before = new Map(all().map((e) => [e.item, e.price]));
    s.world.setFlag('path.earth.perk1', 'seed_eye');
    for (const e of all()) {
      const cat = content.item(e.item)?.category;
      if (cat === 'seed') expect(e.price).toBe(Math.max(1, Math.round(before.get(e.item)! * 0.9)));
      else expect(e.price).toBe(before.get(e.item));
    }
  });

  it('«Своя мерка» снижает цену заказов у мастера', () => {
    const s = GameSession.newGame(content, profile);
    const d = s.systems.toolUpgrades.all()[0];
    expect(s.systems.toolUpgrades.price(d)).toBe(d.price);
    s.world.setFlag('path.craft.perk1', 'own_measure');
    expect(s.systems.toolUpgrades.price(d)).toBe(Math.round(d.price * 0.85));
  });

  it('просьбы Селин для красок требуют «Цвета долины»', () => {
    const r = content.requests!.templates.filter((t: { id: string }) => t.id.startsWith('selin_paint_'));
    expect(r.length).toBe(4);
    for (const t of r) expect(t.needFlag).toBe('path.forest.colors');
  });
});
