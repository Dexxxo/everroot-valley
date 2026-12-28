import { describe, expect, it } from 'vitest';
import { Texture } from 'pixi.js';
import { CharacterView } from '../src/world/CharacterView';
import type { AssetManager } from '../src/core/AssetManager';

// Модульная фигура жителя: база + слои, рабочий лист берёт свои варианты слоёв.
function fakeAssets() {
  const tex = new Map<string, Texture>();
  const frameAt = (id: string, c: number, r: number) => {
    const key = `${id}:${c}:${r}`;
    if (!tex.has(key)) tex.set(key, new Texture());
    return tex.get(key)!;
  };
  const baked: string[][] = [];
  const assets = {
    layoutFor: () => ({ pivot: [16, 44] }),
    frameAt,
    isLoaded: () => true,
    bakeStack: (ids: string[]) => (baked.push(ids), `bake:${ids.join('+')}`),
  } as unknown as AssetManager;
  return { assets, frameAt, baked };
}

describe('модульная фигура', () => {
  it('обычный клип: каждый слой из своего листа', () => {
    const { assets, frameAt } = fakeAssets();
    const v = new CharacterView(assets, ['npc.x.body', 'npc.x.outfit', 'npc.x.hair']);
    v.setFrame(2, 4);
    const tx = v.children.map((s) => (s as unknown as { texture: Texture }).texture);
    expect(tx).toEqual([frameAt('npc.x.body', 2, 4), frameAt('npc.x.outfit', 2, 4), frameAt('npc.x.hair', 2, 4)]);
  });

  it('рабочий лист: база из листа, слои — из их вариантов, null скрывает', () => {
    const { assets, frameAt } = fakeAssets();
    const v = new CharacterView(assets, ['npc.x.body', 'npc.x.outfit', 'npc.x.hair']);
    v.setSheetLayers({ 'npc.x.work': ['npc.x.outfit.work', null] });
    v.setFrame(1, 0, 'npc.x.work');
    const tx = v.children.map((s) => (s as unknown as { texture: Texture }).texture);
    expect(tx).toEqual([frameAt('npc.x.work', 1, 0), frameAt('npc.x.outfit.work', 1, 0), Texture.EMPTY]);
  });

  it('без вариантов слоёв рабочий лист ведёт себя как раньше', () => {
    const { assets, frameAt } = fakeAssets();
    const v = new CharacterView(assets, ['npc.x.base', 'npc.x.hat']);
    v.setFrame(0, 0, 'npc.x.work');
    const tx = v.children.map((s) => (s as unknown as { texture: Texture }).texture);
    expect(tx).toEqual([frameAt('npc.x.work', 0, 0), Texture.EMPTY]);
  });

  it('слои под телом рисуются ниже тела; в рабочем листе — свои варианты', () => {
    const { assets, frameAt } = fakeAssets();
    const v = new CharacterView(assets, ['npc.x.body', 'npc.x.hair'], { under: ['npc.x.hair.back'], underSheets: { 'npc.x.work': ['npc.x.hair.back.work'] } });
    v.setSheetLayers({ 'npc.x.work': ['npc.x.hair.work'] });
    v.setFrame(3, 5);
    let tx = v.children.map((s) => (s as unknown as { texture: Texture }).texture);
    expect(tx).toEqual([frameAt('npc.x.hair.back', 3, 5), frameAt('npc.x.body', 3, 5), frameAt('npc.x.hair', 3, 5)]);
    v.setFrame(1, 2, 'npc.x.work');
    tx = v.children.map((s) => (s as unknown as { texture: Texture }).texture);
    expect(tx).toEqual([frameAt('npc.x.hair.back.work', 1, 2), frameAt('npc.x.work', 1, 2), frameAt('npc.x.hair.work', 1, 2)]);
  });

  it('запекание: одна текстура вместо стопки, в том же порядке; рабочий лист запекается отдельно', () => {
    const { assets, frameAt, baked } = fakeAssets();
    const v = new CharacterView(assets, ['npc.x.body', 'npc.x.outfit', 'npc.x.hair'], { under: ['npc.x.hair.back'] });
    v.setSheetLayers({ 'npc.x.work': ['npc.x.outfit.work', 'npc.x.hair.work'] });
    v.bakeNow();
    expect(v.isBaked).toBe(true);
    expect(v.children).toHaveLength(1);
    expect(baked).toContainEqual(['npc.x.hair.back', 'npc.x.body', 'npc.x.outfit', 'npc.x.hair']);
    expect(baked).toContainEqual(['npc.x.work', 'npc.x.outfit.work', 'npc.x.hair.work']);
    v.setFrame(2, 1);
    expect((v.children[0] as unknown as { texture: Texture }).texture).toBe(frameAt('bake:npc.x.hair.back+npc.x.body+npc.x.outfit+npc.x.hair', 2, 1));
    // Инструмент в руках — поверх, отдельно от запечённого листа.
    v.setOverlay('tool.hoe.overlay');
    expect(v.children).toHaveLength(2);
  });
});
