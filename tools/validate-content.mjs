#!/usr/bin/env node
/**
 * Проверка игровых данных перед сборкой: уникальность id, ссылки между файлами,
 * наличие ассетов в манифесте, корректность сценариев. Запускается в npm run build.
 *
 *   npm run validate
 */
import { readFileSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const data = (p) => JSON.parse(readFileSync(resolve(root, 'public/data', p), 'utf8'));
const errors = [];
const warn = [];
const err = (m) => errors.push(m);

const manifest = data('assets.json');
const assetIds = new Set();
for (const a of manifest.assets) {
  if (assetIds.has(a.id)) err(`Повторный id ассета: ${a.id}`);
  assetIds.add(a.id);
  if (a.layout && !manifest.layouts.some((l) => l.id === a.layout)) err(`${a.id}: неизвестная раскладка ${a.layout}`);
  if (a.frames > 1 && Math.floor(a.width / a.frameWidth) * Math.floor(a.height / a.frameHeight) < a.frames)
    err(`${a.id}: ${a.frames} кадров не помещаются в ${a.width}×${a.height} при кадре ${a.frameWidth}×${a.frameHeight}`);
  if (!existsSync(resolve(root, 'public', a.path))) warn.push(a.id);
}
for (const l of manifest.layouts) {
  for (const [name, clip] of Object.entries(l.animations)) {
    for (const row of Object.values(clip.rows)) if (row >= l.rows) err(`Раскладка ${l.id}: клип ${name} ссылается на строку ${row} ≥ ${l.rows}`);
    for (const col of clip.frames) if (col >= l.columns) err(`Раскладка ${l.id}: клип ${name} — столбец ${col} ≥ ${l.columns}`);
    for (const ev of clip.events ?? []) if (ev.frame >= clip.frames.length) err(`Раскладка ${l.id}: событие ${ev.name} вне клипа ${name}`);
  }
}
const needAsset = (id, where) => {
  if (!assetIds.has(id)) err(`${where}: ассет ${id} не описан в assets.json`);
};

const index = data('content.json');
const entities = data('entities.json').entities;
const entityIds = new Set();
for (const e of entities) {
  if (entityIds.has(e.id)) err(`Повторный id сущности: ${e.id}`);
  entityIds.add(e.id);
  needAsset(e.sprite, e.id);
}

const heroes = data('heroes.json');
for (const hd of heroes.heroes) {
  needAsset(hd.baseSprite, hd.id);
  needAsset(hd.emoteSheet, hd.id);
  for (const o of hd.outfits) {
    o.spriteLayers.forEach((l) => needAsset(l, `${hd.id}/${o.id}`));
    Object.values(o.portraits).forEach((p) => needAsset(p, `${hd.id}/${o.id}`));
  }
}
for (const c of data('cast.json').cast) for (const set of Object.values(c.portraits)) Object.values(set).forEach((p) => needAsset(p, c.id));
for (const i of data('items.json').items) needAsset(i.icon, i.id);
const menu = data('menu.json');
menu.layers.forEach((l) => needAsset(l.asset, 'menu.json'));
if (menu.particles) needAsset(menu.particles.asset, 'menu.json');

// Сценарии
const scriptIds = new Set();
const castIds = new Set(['player', ...data('cast.json').cast.map((c) => c.id)]);

// 0.7.9: модульные портреты. Полная проверка схемы — tests/portraits.test.ts (PortraitRig.check).
const pngSize = (rel) => {
  const b = readFileSync(resolve(root, 'public', rel));
  return [b.readUInt32BE(16), b.readUInt32BE(20)];
};
const rigIds = new Set();
for (const path of index.stage9?.portraits ?? []) {
  const rig = data(path);
  rigIds.add(rig.id);
  if (rig.schema !== 'everroot.portrait.v1') err(`${path}: схема ${rig.schema}`);
  if (!castIds.has(rig.character)) err(`${path}: житель ${rig.character} не найден в cast.json`);
  const used = new Set(Object.values(rig.atlases ?? {}).map((a) => a.asset));
  for (const p of Object.values(rig.poses ?? {})) for (const l of p.layers) for (const v of Object.values(l.variants ?? {})) if (v.asset) used.add(v.asset);
  for (const id of used) {
    const a = manifest.assets.find((x) => x.id === id);
    if (!a) {
      err(`${path}: модуль ${id} не найден в assets.json`);
      continue;
    }
    if (existsSync(resolve(root, 'public', a.path))) {
      const [w, h] = pngSize(a.path);
      if (w !== a.width || h !== a.height) err(`${id}: файл ${w}×${h}, в манифесте ${a.width}×${a.height} — сборка портрета съедет`);
    }
  }
}
for (const c of data('cast.json').cast) if (c.modular && !rigIds.has(c.modular)) err(`cast.json: ${c.id} — модульный портрет ${c.modular} не найден`);
const audio = new Set(data('audio.json').tracks.map((t) => t.id));
const heroKeys = ['male', 'female'];
// 0.7.8: режиссура — жесты из gestures.json, участники из cast.json.
const gestures = index.stage8?.gestures ? data(index.stage8.gestures) : { tags: {}, universal: {}, characters: {} };
const gestureKnown = (ch, g) => {
  const id = g === 'sig' ? gestures.characters[ch]?.style?.sig : (gestures.tags[g] ?? g);
  return !!id && (!!gestures.universal[id] || !!gestures.characters[ch]?.gestures?.[id]);
};
for (const [ch, def] of Object.entries(gestures.characters ?? {})) {
  for (const [gid, g] of Object.entries(def.gestures ?? {}))
    (g.fallback ?? []).forEach((f) => gestureKnown(ch, f) || err(`gestures.json: ${gid} — запасной жест ${f} не найден`));
  for (const k of ['sig', 'listen']) if (def.style?.[k] && !gestureKnown(ch, def.style[k])) err(`gestures.json: ${ch} — ${k} ${def.style[k]} не найден`);
}
const checkStep = (st, where) => {
  if ((st.op === 'act' || st.op === 'look' || st.op === 'pose') && !castIds.has(st.character)) err(`${where}: участник ${st.character} не найден в cast.json`);
  if (st.op === 'act' && !gestureKnown(st.character, st.gesture)) err(`${where}: жест ${st.gesture} не описан в gestures.json для ${st.character}`);
  if (st.op === 'act' && st.then && !gestureKnown(st.character, st.then)) err(`${where}: жест then ${st.then} не описан`);
  if (st.op === 'look' && st.at && !castIds.has(st.at)) err(`${where}: взгляд на неизвестного ${st.at}`);
  if (st.op === 'prop' && !/^prop\.[a-z0-9_.]+$/.test(st.id)) err(`${where}: id предмета сцены должен начинаться с prop.`);
  if (st.op === 'parallel') st.steps.forEach((x, j) => checkStep(x, `${where}.${j}`));
};
for (const file of index.scripts) {
  for (const s of data(file).scripts) {
    if (scriptIds.has(s.id)) err(`Повторный id сценария: ${s.id}`);
    scriptIds.add(s.id);
    const labels = new Set(s.steps.filter((x) => x.op === 'label').map((x) => x.name));
    s.steps.forEach((st, i) => {
      const where = `${s.id} шаг ${i}`;
      if (st.op === 'background' || st.op === 'illustration') {
        const ids = st.asset.includes('{player.heroKey}') ? heroKeys.map((k) => st.asset.replace('{player.heroKey}', k)) : [st.asset];
        ids.forEach((id) => needAsset(id, where));
      }
      if ((st.op === 'music' && st.asset) || st.op === 'sfx') if (!audio.has(st.asset)) err(`${where}: звук ${st.asset} не описан в audio.json`);
      if ((st.op === 'show' || st.op === 'say' || st.op === 'emotion' || st.op === 'hide') && !castIds.has(st.character))
        err(`${where}: персонаж ${st.character} не найден в cast.json`);
      checkStep(st, where);
      if (st.op === 'goto' && !labels.has(st.label)) err(`${where}: нет метки ${st.label}`);
      if (st.op === 'if' && (!labels.has(st.goto) || (st.else && !labels.has(st.else)))) err(`${where}: нет метки перехода`);
      if (st.op === 'choice') st.options.forEach((o) => o.goto && !labels.has(o.goto) && err(`${where}: нет метки ${o.goto}`));
    });
    if (s.gallery) needAsset(s.gallery.thumbnail, s.id);
  }
}
for (const e of entities) if (e.interaction?.script && !scriptIds.has(e.interaction.script)) err(`${e.id}: сценарий ${e.interaction.script} не найден`);
for (const e of entities) if (e.interaction?.transition && !index.maps[e.interaction.transition.map]) err(`${e.id}: переход на незарегистрированную карту ${e.interaction.transition.map}`);
if (!scriptIds.has(index.newGame.introScript)) err('content.json: нет вступительного сценария');

// Карты
const furnIdsEarly = new Set(data('furniture.json').furniture.map((f) => f.id));
const instanceIds = new Set();
for (const [mapId, path] of Object.entries(index.maps)) {
  const map = data(path);
  const idProp = map.properties?.find((p) => p.name === 'id')?.value;
  if (idProp !== mapId) err(`${path}: свойство id (${idProp}) не совпадает с ключом ${mapId}`);
  for (const layer of map.layers) {
    if (layer.type === 'objectgroup' && ['objects', 'entities', 'vegetation'].includes(layer.name.toLowerCase())) {
      for (const o of layer.objects) {
        if (instanceIds.has(o.name)) err(`${mapId}: повторный id объекта ${o.name}`);
        instanceIds.add(o.name);
        const ent = o.properties?.find((p) => p.name === 'entity')?.value ?? o.type;
        if (!entityIds.has(ent)) err(`${mapId}: объект ${o.name} ссылается на неизвестную сущность ${ent}`);
      }
    }
    if (layer.type === 'objectgroup' && layer.name.toLowerCase() === 'furniture') {
      for (const o of layer.objects) {
        const f = o.properties?.find((p) => p.name === 'furniture')?.value;
        if (!furnIdsEarly.has(f)) err(`${mapId}: мебель ${o.name} — неизвестный тип ${f}`);
      }
    }
    if (layer.type === 'objectgroup' && layer.name.toLowerCase() === 'zones') {
      for (const z of layer.objects) {
        const tgt = z.properties?.find((p) => p.name === 'target')?.value;
        if (z.type === 'exit' && tgt && !index.maps[tgt] && !z.properties?.some((p) => p.name === 'script')) err(`${mapId}: выход ${z.name} ведёт на незарегистрированную карту без сценария`);
        const script = z.properties?.find((p) => p.name === 'script')?.value;
        if (script && !scriptIds.has(script)) err(`${mapId}: зона ${z.name} ссылается на неизвестный сценарий ${script}`);
      }
    }
  }
  const zones = map.layers.find((l) => l.name.toLowerCase() === 'zones')?.objects ?? [];
  if (mapId === index.newGame.map && !zones.some((z) => z.name === index.newGame.spawn)) err(`${mapId}: нет точки ${index.newGame.spawn}`);
}

// Этап 02: мебель, эффекты, заклинания, предметы
const furniture = data('furniture.json');
const furnIds = new Set();
for (const f of furniture.furniture) {
  furnIds.add(f.id);
  if (!f.fixed && !data('items.json').items.some((i) => i.id === f.itemId)) err(`${f.id}: нет предмета ${f.itemId}`);
  for (const [dir, o] of Object.entries(f.orientations)) {
    needAsset(o.sprite, `${f.id}/${dir}`);
    for (const s of o.slots ?? []) if (!manifest.layouts[0].animations[s.animation]) err(`${f.id}/${dir}: анимация ${s.animation} не описана в раскладке`);
  }
}
// 07.0 F: новая мебель — сразу в четырёх направлениях. Старые предметы получают недостающие
// направления только вместе с рисунком ChatGPT (поворот растра не подделывается).
const LEGACY_FURNITURE = new Set(['furniture.bed_simple', 'furniture.table_small', 'furniture.chest_wood', 'furniture.lamp_floor', 'furniture.door_wood', 'furniture.sofa_two']);
const waitingDirections = [];
for (const f of furniture.furniture) {
  const missing = ['down', 'up', 'left', 'right'].filter((d) => !f.orientations[d]);
  if (!missing.length || f.fixed) continue; // встроенная (очаг) — одна ориентация у стены
  if (LEGACY_FURNITURE.has(f.id)) waitingDirections.push(`${f.id.replace('furniture.', '')}: ${missing.join(', ')}`);
  else err(`${f.id}: новой мебели нужны все 4 направления (нет: ${missing.join(', ')})`);
}
if (waitingDirections.length) console.log(`Мебель ждёт рисунков направлений (${waitingDirections.reduce((n, w) => n + w.split(',').length, 0)}): ${waitingDirections.join('; ')}`);
for (const d of furniture.decor) needAsset(d.sprite, d.id);
for (const st of [...furniture.floors, ...furniture.wallpapers]) needAsset(st.asset, st.id);
const effectIds = new Set(data('status_effects.json').effects.map((e) => e.id));
for (const e of data('status_effects.json').effects) needAsset(e.icon[0], e.id);
for (const i of data('items.json').items) {
  if (i.use?.effect && !effectIds.has(i.use.effect)) err(`${i.id}: неизвестный эффект ${i.use.effect}`);
  if (i.use?.overlay) needAsset(i.use.overlay, i.id);
  if (i.furniture && !furnIds.has(i.furniture)) err(`${i.id}: неизвестная мебель ${i.furniture}`);
}
const spells = data('spells.json');
for (const sp of spells.spells) {
  if (!spells.schools.some((sc) => sc.id === sp.school)) err(`${sp.id}: неизвестная школа ${sp.school}`);
  needAsset(sp.vfx, sp.id);
  if (!audio.has(sp.sfx)) err(`${sp.id}: звук ${sp.sfx} не описан`);
  if (!data('unlocks.json').unlocks.some((u) => u.id === sp.unlock)) err(`${sp.id}: нет открытия ${sp.unlock}`);
  for (const e of sp.effects) if (e.handler === 'apply_status' && !effectIds.has(e.status)) err(`${sp.id}: неизвестный эффект ${e.status}`);
}
for (const [id] of index.newGame.inventory ?? []) if (!data('items.json').items.some((i) => i.id === id)) err(`newGame.inventory: нет предмета ${id}`);
for (const sf of data('surfaces.json').surfaces) {
  if (sf.footstep && !audio.has(sf.footstep)) err(`surfaces: нет звука ${sf.footstep}`);
  if (sf.particle) needAsset(sf.particle, `surface ${sf.id}`);
}

// ---------- Этап 03: огород, экономика, жители, задания, почта ----------
const itemsById = new Map(data('items.json').items.map((i) => [i.id, i]));
const needItem = (id, where) => itemsById.has(id) || err(`${where}: нет предмета ${id}`);
const farming = data(index.stage3.farming);
for (const c of farming.crops) {
  needItem(c.seedItem, c.id);
  needItem(c.harvestItem, c.id);
  needAsset(c.sprite, c.id);
  const frames = manifest.assets.find((a) => a.id === c.sprite)?.frames ?? 0;
  for (const st of c.stages) if (st.frame >= frames) err(`${c.id}: кадр стадии ${st.id} (${st.frame}) вне ленты ${c.sprite} (${frames})`);
  if (c.ripeFrame >= frames) err(`${c.id}: кадр зрелости вне ленты`);
  if (itemsById.get(c.seedItem)?.use?.type !== 'seed') err(`${c.seedItem}: у семян нет use.type = seed`);
}
for (const f of farming.fertilizers) needItem(f.item, f.id);
// Этап 06.5: культуры, напоминания о сезоне.
for (const c of farming.crops) {
  for (const x of c.seasons) if (!['spring', 'summer', 'autumn', 'winter'].includes(x)) err(`${c.id}: неизвестный сезон ${x}`);
  const a = manifest.assets.find((z) => z.id === c.sprite);
  if (a && (c.ripeFrame >= a.frames || (c.witheredFrame ?? 0) >= a.frames)) err(`${c.id}: кадр вне ленты ${c.sprite}`);
}
for (const m of farming.seasonReminders?.messages ?? []) if (!m.title || !m.text) err(`seasonReminders/${m.season}: нет текста`);
const economy = data(index.stage3.economy);
const unlockIds = new Set(data('unlocks.json').unlocks.map((u) => u.id));
const npcs = data(index.stage3.npcs).npcs;
for (const shop of economy.shops) {
  for (const st of shop.stock) {
    needItem(st.item, shop.id);
    if (st.requires && !unlockIds.has(st.requires)) err(`${shop.id}: нет открытия ${st.requires}`);
    // Этап 06.5: сезоны продажи семян входят в сезоны культуры.
    for (const x of st.seasons ?? []) if (!['spring', 'summer', 'autumn', 'winter'].includes(x)) err(`${shop.id}/${st.item}: неизвестный сезон ${x}`);
    const crop = farming.crops.find((c) => c.seedItem === st.item);
    if (crop && st.seasons) for (const x of st.seasons) if (!crop.seasons.includes(x)) err(`${shop.id}/${st.item}: продаётся в ${x}, а ${crop.id} там не растёт`);
    if (crop && !st.seasons) err(`${shop.id}/${st.item}: семенам нужен список сезонов`);
  }
  if (shop.keeper && !npcs.some((n) => n.id === shop.keeper)) err(`${shop.id}: нет NPC ${shop.keeper}`);
}
// 07.0: участки, пути и пакеты прибытия Эвервуда.
if (index.stage7?.lightGroups) {
  const lg = data(index.stage7.lightGroups);
  const npcIds = new Set(data('npcs.json').npcs.map((n) => n.id));
  const mapObjects = (mapId) => {
    const rel = index.maps[mapId];
    if (!rel) return null;
    const m = JSON.parse(readFileSync(resolve(root, 'public/data', rel), 'utf8'));
    return new Set(m.layers.filter((l) => l.type === 'objectgroup').flatMap((l) => l.objects.map((o) => o.name)));
  };
  for (const g of lg.groups) {
    const objs = mapObjects(g.map);
    if (!objs) err(`свет ${g.id}: нет карты ${g.map}`);
    else if (!objs.has(g.anchor)) err(`свет ${g.id}: на карте нет якоря ${g.anchor}`);
    if (!['street', 'home', 'shop', 'work'].includes(g.rule.kind)) err(`свет ${g.id}: неизвестное правило ${g.rule.kind}`);
    for (const n of [...(g.rule.npcs ?? []), ...(g.rule.npc ? [g.rule.npc] : [])]) if (!npcIds.has(n)) err(`свет ${g.id}: житель ${n} не найден`);
    for (const src of g.sources) if (src.asset) needAsset(src.asset, `свет ${g.id}`);
  }
  for (const [ent, f] of Object.entries(lg.facades ?? {})) {
    if (!entityIds.has(ent)) err(`фасад: объект ${ent} не найден`);
    needAsset(f.unlit, `фасад ${ent}`);
    for (const p of f.patches) {
      needAsset(p.asset, `фасад ${ent}`);
      if (!lg.groups.some((g) => g.id === p.group)) err(`фасад ${ent}: нет группы света ${p.group}`);
    }
  }
  for (const [ent, d] of Object.entries(lg.entityLights ?? {})) {
    if (!entityIds.has(ent)) err(`свет: объект ${ent} не найден`);
    for (const src of d.sources) if (src.asset) needAsset(src.asset, `свет ${ent}`);
  }
}
if (index.stage7?.hobbies) {
  const STATES = ['UNKNOWN', 'DISCOVERED', 'INVITED', 'TRIED', 'AVAILABLE'];
  const residents = new Set(data('social.json').residents.map((r) => r.id));
  const seenH = new Set();
  for (const hb of data(index.stage7.hobbies).hobbies) {
    if (seenH.has(hb.id)) err(`${hb.id}: повтор id увлечения`);
    seenH.add(hb.id);
    if (!residents.has(hb.mentor)) err(`${hb.id}: наставник ${hb.mentor} не найден в social.json`);
    if (typeof hb.mechanicReady !== 'boolean') err(`${hb.id}: нужен mechanicReady true/false`);
    for (const k of Object.keys(hb.journal ?? {})) if (!STATES.includes(k)) err(`${hb.id}: неизвестное состояние в дневнике ${k}`);
  }
}
if (index.stage7?.everwood) {
  const ew = data(index.stage7.everwood);
  const setMap = JSON.parse(readFileSync(resolve(root, 'public/data', index.maps['map.settlement']), 'utf8'));
  const names = new Set(setMap.layers.filter((l) => l.type === 'objectgroup').flatMap((l) => l.objects.map((o) => o.name)));
  const STAGES = ['RESERVED', 'VACANT_HERITAGE', 'ANNOUNCED', 'SURVEYED', 'UNDER_CONSTRUCTION', 'READY', 'OCCUPIED'];
  for (const p of ew.plots) {
    if (!STAGES.includes(p.stage)) err(`${p.id}: неизвестная стадия ${p.stage}`);
    if (p.entity && !names.has(p.entity)) err(`${p.id}: на карте нет ${p.entity}`);
    for (const n of p.household ?? []) if (!npcs.some((x) => x.id === n)) err(`${p.id}: нет жителя ${n}`);
    if (p.stage === 'OCCUPIED' && !(p.household ?? []).length) err(`${p.id}: заселённый участок без жителей`);
  }
  for (const r of ew.routes) {
    const mapFile = index.maps[r.map];
    const routeNames = mapFile ? new Set(JSON.parse(readFileSync(resolve(root, 'public/data', mapFile), 'utf8')).layers.filter((l) => l.type === 'objectgroup').flatMap((l) => l.objects.map((o) => o.name))) : new Set();
    if (!routeNames.has(r.barrier)) err(`${r.id}: на карте ${r.map} нет преграды ${r.barrier}`);
    if (r.destination) {
      const destFile = index.maps[r.destination.map];
      if (destFile) {
        const dz = new Set(JSON.parse(readFileSync(resolve(root, 'public/data', destFile), 'utf8')).layers.filter((l) => l.type === 'objectgroup').flatMap((l) => l.objects.map((o) => o.name)));
        if (!dz.has(r.destination.spawn)) err(`${r.id}: на карте назначения нет ${r.destination.spawn}`);
        if (!routeNames.has(r.destination.returnSpawn)) err(`${r.id}: нет обратной точки ${r.destination.returnSpawn}`);
      }
    }
    if ((r.state === 'OPEN' || r.state === 'READY_TO_OPEN') && (!r.destination || !index.maps[r.destination.map])) err(`${r.id}: открыть можно только при готовой карте назначения`);
  }
  for (const a of ew.arrivals) {
    if (!npcs.some((x) => x.id === a.npc)) err(`${a.id}: нет жителя ${a.npc} — переезд без готового пакета запрещён`);
    if (!ew.plots.some((p) => p.id === a.plot)) err(`${a.id}: нет участка ${a.plot}`);
    if (!index.maps[a.interiorMap]) err(`${a.id}: нет интерьера ${a.interiorMap}`);
    for (const st of ['ANNOUNCED', 'SURVEYED', 'UNDER_CONSTRUCTION', 'READY', 'OCCUPIED']) if (!a.stageAssets?.[st]) err(`${a.id}: нет вида участка для стадии ${st}`);
    for (const id of Object.values(a.stageAssets ?? {})) needAsset(id, a.id);
  }
}
// Этап 06.8: улучшения инструментов.
const upIds = new Set();
for (const u of economy.toolUpgrades ?? []) {
  if (upIds.has(u.id)) err(`${u.id}: повтор id улучшения`);
  upIds.add(u.id);
  needItem(u.from, u.id);
  needItem(u.to, u.id);
  for (const [m, q] of u.materials ?? []) {
    needItem(m, u.id);
    if (!Number.isInteger(q) || q <= 0) err(`${u.id}: неверное количество ${m}`);
  }
  if (!economy.shops.some((sh) => sh.id === u.shop)) err(`${u.id}: нет лавки ${u.shop}`);
  if (!Number.isInteger(u.price) || u.price <= 0 || !Number.isInteger(u.days) || u.days < 1) err(`${u.id}: цена и срок — целые положительные`);
}
if ((economy.toolUpgrades ?? []).length && !economy.toolDeliveryLetter?.text?.includes('{tool}')) err('toolDeliveryLetter: нужен текст с {tool}');
const mapIds = new Set(Object.keys(index.maps));
for (const n of npcs) {
  needAsset(n.sprite, n.id);
  if (!scriptIds.has(n.dialogue)) err(`${n.id}: нет сценария ${n.dialogue}`);
  for (const [k, node] of Object.entries(n.nodes)) if (!mapIds.has(node.map)) err(`${n.id}: узел ${k} на неизвестной карте ${node.map}`);
  // Этап 04.3: дополнительные листы и занятия.
  const layoutOf = (id) => manifest.layouts.find((l) => l.id === manifest.assets.find((a) => a.id === id)?.layout);
  const clips = new Set(Object.keys(layoutOf(n.sprite)?.animations ?? {}));
  for (const sh of n.sheets ?? []) {
    needAsset(sh, n.id);
    const l = layoutOf(sh);
    if (!l) err(`${n.id}: у листа ${sh} нет раскладки`);
    else {
      const base = layoutOf(n.sprite);
      if (base && (l.frameWidth !== base.frameWidth || l.frameHeight !== base.frameHeight || l.pivot.join() !== base.pivot.join())) err(`${n.id}: лист ${sh} не совпадает с базовым по кадру или точке ног`);
      Object.keys(l.animations).forEach((c) => clips.add(c));
    }
  }
  // Модульная фигура: слои и их рабочие варианты — в кадр базы.
  const sameFrame = (id, what) => {
    needAsset(id, n.id);
    const l = layoutOf(id), base = layoutOf(n.sprite);
    if (!l) err(`${n.id}: у ${what} ${id} нет раскладки`);
    else if (base && (l.frameWidth !== base.frameWidth || l.frameHeight !== base.frameHeight || l.pivot.join() !== base.pivot.join())) err(`${n.id}: ${what} ${id} не совпадает с базой по кадру или точке ног`);
  };
  for (const id of n.layers ?? []) sameFrame(id, 'слой');
  for (const [sh, list] of Object.entries(n.layerSheets ?? {})) {
    if (!(n.sheets ?? []).includes(sh)) err(`${n.id}: layerSheets для листа ${sh}, которого нет в sheets`);
    if (list.length !== (n.layers ?? []).length) err(`${n.id}: layerSheets.${sh} — по одному ассету (или null) на каждый слой`);
    for (const id of list) if (id) sameFrame(id, 'слой рабочего листа');
  }
  // 0.7.8: слои под телом и их варианты.
  for (const id of n.under ?? []) sameFrame(id, 'слой под телом');
  for (const [sh, list] of Object.entries(n.underSheets ?? {})) {
    if (!(n.sheets ?? []).includes(sh)) err(`${n.id}: underSheets для листа ${sh}, которого нет в sheets`);
    if (list.length !== (n.under ?? []).length) err(`${n.id}: underSheets.${sh} — по ассету (или null) на каждый слой under`);
    for (const id of list) if (id) sameFrame(id, 'слой под телом рабочего листа');
  }
  const festSchedules = (index.stage5 ? data(index.stage5.events).festivals : []).map((f) => f.npcs?.[n.id]?.schedule ?? []);
  const usedActivities = new Set([n.schedule, ...(n.variants ?? []).map((v) => v.schedule), ...festSchedules].flat().map((e) => e.activity).filter(Boolean));
  for (const [act, def] of Object.entries(n.activities ?? {})) {
    if (!clips.has(def.clip)) err(`${n.id}: занятие ${act} использует неизвестный клип ${def.clip}`);
    if (!usedActivities.has(act)) err(`${n.id}: занятие ${act} не встречается в расписании`);
  }
}
const questIds = new Set(data('quests.json').quests.map((q) => q.id));
for (const q of data('quests.json').quests) {
  for (const nx of q.next ?? []) if (!questIds.has(nx)) err(`${q.id}: следующее задание ${nx} не найдено`);
  for (const [id] of q.rewards?.items ?? []) needItem(id, q.id);
}
for (const id of index.newGame.quests ?? []) if (!questIds.has(id)) err(`newGame.quests: нет задания ${id}`);
for (const l of data(index.stage3.mail).letters) if (!l.text || !l.title) err(`${l.id}: письмо без текста`);

// ---------- Этап 04.2: социальная симуляция ----------
const social = data(index.stage4.social);
const residentIds = new Set(social.residents.map((r) => r.id));
const decisionIds = new Set(social.decisions.map((d) => d.id));
for (const r of social.residents) {
  if (!castIds.has(r.cast)) err(`${r.id}: нет записи cast ${r.cast}`);
  for (const list of Object.values(r.gifts)) for (const g of list) if (!g.startsWith('tag:') && !g.startsWith('category:')) needItem(g, `${r.id} подарки`);
}
for (const rel of social.relations) for (const id of [rel.a, rel.b]) if (!residentIds.has(id)) err(`relations: неизвестный житель ${id}`);
// Этап 06.1: бытовые реплики, отклик на подарок, способ встречи.
const LINE_KEYS = { activity: null, node: null, season: ['spring', 'summer', 'autumn', 'winter'], weather: JSON.parse(readFileSync(new URL('../public/data/weather.json', import.meta.url), 'utf8')).weather.map((w) => w.id), period: ['morning', 'afternoon', 'evening', 'night'], mood: null };
const lineIds = new Set();
const lineNotes = [];
const npcsData = data('npcs.json');
const eventNpcBlocks = (data('events.json').festivals ?? []).flatMap((e) => Object.entries(e.npcs ?? {}));
for (const r of social.residents) {
  const npcDef = npcsData.npcs.find((n) => n.id === r.id);
  const acts = new Set((npcDef ? [npcDef.schedule, ...(npcDef.variants ?? []).map((v) => v.schedule)].flat() : []).map((e) => e.activity).filter(Boolean));
  acts.add('walk');
  for (const [id, b] of eventNpcBlocks) if (id === r.id) for (const e of b.schedule ?? []) if (e.activity) acts.add(e.activity);
  const evNodes = new Set(eventNpcBlocks.filter(([id]) => id === r.id).flatMap(([, b]) => Object.keys(b.nodes ?? {})));
  for (const l of r.smallTalk ?? []) {
    if (lineIds.has(l.id)) err(`${r.id}: повтор реплики ${l.id}`);
    lineIds.add(l.id);
    if (!l.text || !l.when) err(`${r.id}/${l.id}: реплике нужны text и when`);
    for (const [k, v] of Object.entries(l.when)) {
      if (!(k in LINE_KEYS)) err(`${l.id}: неизвестное условие ${k}`);
      for (const x of [v].flat()) {
        if (LINE_KEYS[k] && !LINE_KEYS[k].includes(x)) err(`${l.id}: ${k}=${x} не бывает`);
        if (k === 'mood' && !social.moods.some((m) => m.id === x)) err(`${l.id}: нет настроения ${x}`);
        if (k === 'activity' && !acts.has(x)) lineNotes.push(`${l.id}: у ${r.id} нет занятия ${x} в расписании`);
        if (k === 'node' && npcDef && !npcDef.nodes[x] && !evNodes.has(x)) lineNotes.push(`${l.id}: у ${r.id} нет узла ${x}`);
      }
    }
  }
  if ((r.smallTalk ?? []).length && !(r.smallTalk ?? []).some((l) => !Object.keys(l.when).length)) err(`${r.id}: нет запасной реплики (пустое when)`);
  for (const t of ['love', 'like', 'neutral', 'dislike', 'hate']) if (r.giftFeedback && !r.giftFeedback[t]?.text) err(`${r.id}: нет отклика на подарок ${t}`);
}
// Этап 06.2: профили отношений и значимые поступки.
const fr = social.friendship;
if (fr) {
  const evIds = new Set(fr.events.map((e) => e.id));
  for (const r of social.residents) {
    const pr = fr.profiles[r.id];
    if (!pr) { err(`${r.id}: нет профиля отношений (friendship.profiles)`); continue; }
    for (const g of ['friend', 'close']) for (const k of ['minTrust', 'minRespect', 'minAffection', 'maxResentment', 'minDaysSinceMet', 'minMeaningfulDays', 'minDistinctPositiveCategories']) if (typeof pr[g]?.[k] !== 'number') err(`${r.id}: ${g}.${k} не задан`);
    for (const k of ['disagreement', 'repairCompleted', 'needsTime', 'apologyAccepted']) if (!pr.cues?.[k]) err(`${r.id}: нет реплики ${k}`);
  }
  for (const id of Object.keys(fr.profiles)) if (!residentIds.has(id)) err(`friendship: профиль неизвестного жителя ${id}`);
  for (const l of fr.legacy ?? []) if (!evIds.has(l.deed) || !residentIds.has(l.owner)) err(`friendship.legacy: ${l.owner}/${l.deed}`);
  const deeds = [];
  const scan = (o, where) => {
    if (Array.isArray(o)) o.forEach((x) => scan(x, where));
    else if (o && typeof o === 'object') {
      if (o.deed) deeds.push([o.deed, where]);
      for (const v of Object.values(o)) scan(v, where);
    }
  };
  for (const b of index.scripts.map((p) => data(p))) for (const sc of b.scripts) scan(sc, sc.id);
  scan(data('events.json'), 'events.json');
  scan(social.autonomous, 'social.autonomous');
  for (const [d, where] of deeds) {
    if (!evIds.has(d.type)) err(`${where}: неизвестный значимый поступок ${d.type}`);
    for (const n of [d.npc].flat()) if (!residentIds.has(n)) err(`${where}: поступок для неизвестного жителя ${n}`);
    if (!d.event) err(`${where}: у поступка ${d.type} нет id события`);
  }
}
// Этап 06.3: встречи жителей по расписаниям.
const tl = social.townLife;
if (tl) {
  const festIds = new Set((data('events.json').festivals ?? []).map((f) => f.id));
  const autoIds = new Set(social.autonomous.map((a) => a.id));
  if (!decisionIds.has(tl.decision)) err(`townLife: нет вида решения ${tl.decision}`);
  const seenT = new Set();
  for (const t of tl.templates) {
    if (seenT.has(t.id)) err(`townLife: повтор шаблона ${t.id}`);
    seenT.add(t.id);
    if (t.actors.length !== 2) err(`${t.id}: нужно ровно два участника`);
    for (const a of t.actors) {
      if (!residentIds.has(a.npc)) err(`${t.id}: неизвестный житель ${a.npc}`);
      const def = npcsData.npcs.find((n) => n.id === a.npc);
      const evNodes = new Set(eventNpcBlocks.filter(([id]) => id === a.npc).flatMap(([, b]) => Object.keys(b.nodes ?? {})));
      for (const n of a.nodes) if (def && !def.nodes[n] && !evNodes.has(n)) err(`${t.id}: у ${a.npc} нет узла ${n}`);
    }
    if (t.festival && !festIds.has(t.festival)) err(`${t.id}: неизвестный праздник ${t.festival}`);
    if (t.extendsExisting && !autoIds.has(t.extendsExisting)) err(`${t.id}: нет события ${t.extendsExisting}`);
    for (const l of t.lines) if (!t.actors.some((a) => a.npc === l.speaker)) err(`${t.id}: реплика не участника ${l.speaker}`);
    for (const e of t.effects) for (const v of Object.values(e.delta)) if (Math.abs(v) > tl.policy.maxDeltaPerDirectionPerEvent) err(`${t.id}: сдвиг больше ${tl.policy.maxDeltaPerDirectionPerEvent}`);
    if (hhmm(t.window.start) + t.window.durationMinutes > hhmm(t.window.end)) err(`${t.id}: окно короче встречи`);
  }
}
function hhmm(x) { const [h, m] = x.split(':').map(Number); return h * 60 + m; }
if (lineNotes.length) console.log(`Реплики без подходящего места/занятия (не выберутся): ${lineNotes.join('; ')}`);
for (const ev of social.autonomous) {
  for (const id of ev.pair) if (!residentIds.has(id)) err(`${ev.id}: неизвестный житель ${id}`);
  if (ev.channel && !['meet', 'household', 'letter', 'solo', 'offstage'].includes(ev.channel)) err(`${ev.id}: неизвестный способ встречи ${ev.channel}`);
  if (ev.meetAt && !mapIds.has(ev.meetAt.map)) err(`${ev.id}: неизвестная карта встречи ${ev.meetAt.map}`);
  if (ev.mutual && !decisionIds.has(ev.mutual)) err(`${ev.id}: нет вида решения ${ev.mutual}`);
}
for (const arc of social.arcs)
  for (const ch of arc.chapters) {
    if (!scriptIds.has(ch.script)) err(`${ch.id}: нет сценария ${ch.script}`);
    if (!mapIds.has(ch.trigger.map)) err(`${ch.id}: неизвестная карта ${ch.trigger.map}`);
  }
// Решения в сценариях ссылаются на существующие виды решений.
for (const b of index.scripts.map((p) => data(p)))
  for (const sc of b.scripts)
    JSON.stringify(sc).replace(/"decide":\{[^}]*"kind":"([^"]+)"/g, (_m, k) => {
      if (!decisionIds.has(k)) err(`${sc.id}: неизвестный вид решения ${k}`);
      return '';
    });

for (const r of social.residents) {
  const seen = new Set();
  for (const x of r.reactions ?? []) {
    if (seen.has(x.id)) err(`${r.id}: повтор реакции ${x.id}`);
    seen.add(x.id);
    if (!x.text || !x.when) err(`${r.id}/${x.id}: реакции нужны text и when`);
  }
}
// Этап 05: календарь событий.
{
  const ev = data(index.stage5.events);
  const entityIds = new Set(data('entities.json').entities.map((e) => e.id));
  const npcDefs = new Map(data('npcs.json').npcs.map((n) => [n.id, n]));
  const letterIds = new Set(data('mail.json').letters.map((l) => l.id));
  const seen = new Set();
  for (const f of ev.festivals) {
    if (seen.has(f.id)) err(`событие ${f.id}: повтор id`);
    seen.add(f.id);
    if (!mapIds.has(f.map)) err(`${f.id}: неизвестная карта ${f.map}`);
    if (!['spring', 'summer', 'autumn', 'winter'].includes(f.date.season) || f.date.day < 1 || f.date.day > 28) err(`${f.id}: неверная дата`);
    if (f.invitation?.letter && !letterIds.has(f.invitation.letter)) err(`${f.id}: письмо ${f.invitation.letter} не найдено`);
    for (const d of f.decorations ?? []) {
      if (!entityIds.has(d.entity)) err(`${f.id}: декор ${d.entity} не найден`);
      if (d.anchor === undefined && (typeof d.x !== 'number' || typeof d.y !== 'number')) err(`${f.id}: у декора ${d.entity} нет ни x/y, ни anchor`);
      if (d.phase && !['day', 'prep'].includes(d.phase)) err(`${f.id}: неизвестная фаза декора ${d.phase}`);
      if (d.phase === 'prep' && !(f.prepDays > 0)) err(`${f.id}: декор подготовки без prepDays`);
      if (f.prepDays > (f.invitation?.daysBefore ?? 0)) err(`${f.id}: prepDays больше срока приглашения — событие ещё не назначено`);
    }
    for (const sc of f.scenes ?? []) if (!scriptIds.has(sc.script)) err(`${f.id}: сценарий ${sc.script} не найден`);
    if (f.contest) {
      if (!scriptIds.has(f.contest.script)) err(`${f.id}: сценарий конкурса ${f.contest.script} не найден`);
      for (const list of Object.values(f.contest.rewards)) for (const e of list) if (e.giveItem) needItem(e.giveItem.item, `${f.id} награда`);
    }
    for (const [npc, block] of Object.entries(f.npcs ?? {})) {
      const def = npcDefs.get(npc);
      if (!def) { err(`${f.id}: житель ${npc} не найден`); continue; }
      const nodes = { ...def.nodes, ...(block.nodes ?? {}) };
      for (const [a, b] of block.links ?? []) if (!nodes[a] || !nodes[b]) err(`${f.id}/${npc}: связь с неизвестным узлом ${a}–${b}`);
      for (const e of block.schedule) if (!nodes[e.node]) err(`${f.id}/${npc}: в расписании неизвестный узел ${e.node}`);
    }
  }
  for (const e of ev.encounters) {
    if (!mapIds.has(e.map)) err(`${e.id}: неизвестная карта ${e.map}`);
    if (!scriptIds.has(e.script)) err(`${e.id}: сценарий ${e.script} не найден`);
  }
}
// Локализация: ключи сезонов и дней недели
const ru = data('locale/ru.json');
for (const k of ['season.spring', 'season.summer', 'season.autumn', 'season.winter', ...Array.from({ length: 7 }, (_, i) => `weekday.short.${i}`)])
  if (!ru[k]) err(`locale/ru.json: нет ключа ${k}`);

if (errors.length) {
  console.error(`Проверка данных: ${errors.length} ошибок`);
  errors.forEach((e) => console.error('  ✗ ' + e));
  process.exit(1);
}
console.log(
  `Проверка данных: OK (ассетов ${assetIds.size}, из них файлов нет: ${warn.length} — используются заглушки; сущностей ${entityIds.size}, сценариев ${scriptIds.size}, объектов на картах ${instanceIds.size})`,
);
