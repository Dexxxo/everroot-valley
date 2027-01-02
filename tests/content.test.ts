import { describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { parseTiledMap, applyTileCollisions, findZone } from '../src/world/TileMap';
import { CollisionSystem } from '../src/systems/CollisionSystem';
import { CharacterMotor } from '../src/world/CharacterMotor';
import { ROOT, readJson } from './helpers';

// 0.7.30: ферма на земле E1 — тайлсет города (ферма 0–127 + E1, tools/maps/apply_e1_terrain.py farm)
const map = parseTiledMap(readJson('data/maps/farm.tmj'), readJson('data/tilesets/town_tileset.tsj'));

describe('Данные игры', () => {
  it('проходят полную проверку tools/validate-content.mjs', () => {
    const out = execFileSync('node', [resolve(ROOT, 'tools/validate-content.mjs')], { encoding: 'utf8' });
    expect(out).toContain('OK');
  });

  it('все 14 категорий ассетов присутствуют в манифесте', () => {
    const cats = new Set(readJson('data/assets.json').assets.map((a: any) => a.category));
    for (const c of ['menu', 'ui', 'heroes', 'npc', 'portraits', 'emotions', 'cutscenes', 'tiles', 'buildings', 'vegetation', 'tools', 'items', 'lighting', 'weather'])
      expect(cats.has(c)).toBe(true);
  });

  it('стандарт персонажа: кадр 32×48, ноги в (16, 44), одинаковая раскладка у героев и NPC', () => {
    const m = readJson('data/assets.json');
    const layout = m.layouts.find((l: any) => l.id === 'humanoid_32x48');
    expect([layout.frameWidth, layout.frameHeight]).toEqual([32, 48]);
    expect(layout.pivot).toEqual([16, 44]);
    const chars = m.assets.filter((a: any) => a.layout === 'humanoid_32x48');
    expect(chars.length).toBeGreaterThanOrEqual(3);
    for (const a of chars) expect([a.frameWidth, a.frameHeight, a.width, a.height]).toEqual([32, 48, 256, 1632]);
  });
});

describe('Карта фермы', () => {
  it('содержит все обязательные элементы', () => {
    const entities = new Set(map.objects.map((o) => o.entity));
    for (const e of ['entity.house_old', 'entity.mailbox', 'entity.shipping_bin', 'entity.tree_oak', 'entity.tree_blossom', 'entity.rock_small', 'entity.weeds'])
      expect(entities.has(e)).toBe(true);
    const tileNames = new Set<string>();
    for (const l of map.layers) for (const t of l.data) if (t >= 0) tileNames.add(map.tileset.tiles.get(t)!.name);
    for (const n of ['water_deep', 'fence_h', 'e1_grass_0', 'e1_grass_6', 'e1_grass_tuft_a', 'wd_lily_pads']) expect(tileNames.has(n)).toBe(true);
    expect([...tileNames].some((n) => n.startsWith('e1_path_'))).toBe(true);
    expect(tileNames.has('lily_pads') || tileNames.has('dirt')).toBe(false); // старые непрозрачные кувшинки и голая земля не остались (ISS-001/002)
    expect(map.zones.some((z) => z.type === 'exit')).toBe(true);
    expect(map.tileSize).toBe(16);
  });

  it('постоянные уникальные id объектов', () => {
    const ids = map.objects.map((o) => o.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.every((id) => /^farm:([a-z_]+(_\d{3})?|edge_\d+_\d+)$/.test(id))).toBe(true);
  });

  it('точка появления свободна, а от дома можно дойти до выхода (связность)', () => {
    const c = new CollisionSystem(map.width, map.height, map.tileSize);
    applyTileCollisions(map, c);
    const entities = readJson('data/entities.json').entities;
    for (const o of map.objects) {
      const def = entities.find((e: any) => e.id === o.entity);
      if (def.collider) c.addStatic(o.id, { x: o.x + def.collider.x, y: o.y + def.collider.y, w: def.collider.w, h: def.collider.h });
    }
    const spawn = findZone(map, 'spawn.house_door')!;
    const motor = new CharacterMotor(c);
    const sx = spawn.box.x + spawn.box.w / 2;
    const sy = spawn.box.y + spawn.box.h / 2;
    expect(c.isBlocked(motor.colliderAt(sx, sy))).toBe(false);
    // Поиск в ширину по сетке 8 px для коллайдера персонажа.
    const step = 8;
    const key = (x: number, y: number) => `${x},${y}`;
    const start = [Math.round(sx / step) * step, Math.round(sy / step) * step];
    const seen = new Set([key(start[0], start[1])]);
    const queue = [start];
    const exit = findZone(map, 'exit.settlement')!;
    let reached = false;
    while (queue.length && !reached) {
      const [x, y] = queue.shift()!;
      for (const [dx, dy] of [[step, 0], [-step, 0], [0, step], [0, -step]]) {
        const nx = x + dx;
        const ny = y + dy;
        if (seen.has(key(nx, ny))) continue;
        seen.add(key(nx, ny));
        const box = motor.colliderAt(nx, ny);
        if (box.x + box.w >= exit.box.x && ny > exit.box.y && ny < exit.box.y + exit.box.h) reached = true;
        if (!c.isBlocked(box)) queue.push([nx, ny]);
      }
    }
    expect(reached).toBe(true);
  });
});
