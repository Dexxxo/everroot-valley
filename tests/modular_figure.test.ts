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
  return { assets: { layoutFor: () => ({ pivot: [16, 44] }), frameAt } as unknown as AssetManager, frameAt };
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
});
