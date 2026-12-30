/**
 * 0.7.17: компас задания (просьба автора 30.12: «стрелочка, куда топать по заданию,
 * а для ресурсов — где их найти и чем добывать»).
 *
 * Цель берётся из той же строки «Сейчас: …» (CurrentGoal), к ней — «где» (GoalWhere):
 * житель, предмет на карте, зона осмотра, карта, ресурс или дело на грядках. Если цель на
 * другой карте, компас ведёт к ближайшему выходу по пути туда (поиск по графу карт).
 * Модуль без Pixi и DOM: всё считается из данных, проверяется тестами.
 */

export type GoalWhere =
  | { npc: string }
  | { entity: string | string[]; map?: string; label?: string }
  | { zone: string; map?: string; label?: string }
  | { map: string; x?: number; y?: number; label?: string }
  | { find: string }
  | { farm: 'till' | 'plant' | 'water' | 'harvest' };

/** Выход с карты: зона-выход или дверь (сущность с переходом). */
export interface MapEdge {
  from: string;
  to: string;
  x: number;
  y: number;
}

export interface MapIndexEntry {
  id: string;
  name: string;
  width: number;
  height: number;
  tile: number;
  objects: { id: string; entity: string; x: number; y: number }[];
  zones: { id: string; type: string; x: number; y: number }[];
  edges: MapEdge[];
}

/** Сырые карты Tiled → указатель для компаса (объекты, зоны, выходы). */
export function indexMap(json: TiledLike, transitions: Record<string, string>): MapIndexEntry {
  const prop = (ps: TiledProp[] | undefined, n: string) => ps?.find((p) => p.name === n)?.value;
  const id = String(prop(json.properties, 'id'));
  const entry: MapIndexEntry = { id, name: String(prop(json.properties, 'name') ?? id), width: json.width, height: json.height, tile: json.tilewidth, objects: [], zones: [], edges: [] };
  for (const l of json.layers) {
    if (l.type !== 'objectgroup') continue;
    const lname = l.name.toLowerCase();
    for (const o of l.objects ?? []) {
      if (['entities', 'objects', 'vegetation'].includes(lname)) {
        const entity = String(prop(o.properties, 'entity') ?? o.type);
        entry.objects.push({ id: o.name, entity, x: o.x, y: o.y });
        const to = transitions[entity];
        if (to) entry.edges.push({ from: id, to, x: o.x, y: o.y });
      } else if (lname === 'zones') {
        const cx = o.x + (o.width ?? 0) / 2;
        const cy = o.y + (o.height ?? 0) / 2;
        entry.zones.push({ id: o.name, type: o.type, x: cx, y: cy });
        const target = prop(o.properties, 'target');
        if (o.type === 'exit' && target) entry.edges.push({ from: id, to: String(target), x: cx, y: cy });
      }
    }
  }
  return entry;
}

interface TiledProp {
  name: string;
  value: unknown;
}
export interface TiledLike {
  width: number;
  height: number;
  tilewidth: number;
  properties?: TiledProp[];
  layers: { type: string; name: string; objects?: { name: string; type: string; x: number; y: number; width?: number; height?: number; properties?: TiledProp[] }[] }[];
}

/** Следующий выход на пути с карты from к карте to (кратчайший по числу переходов). */
export function nextHop(maps: Map<string, MapIndexEntry>, from: string, to: string): MapEdge | null {
  if (from === to) return null;
  const prev = new Map<string, MapEdge>();
  const queue = [from];
  const seen = new Set([from]);
  while (queue.length) {
    const m = queue.shift()!;
    for (const e of maps.get(m)?.edges ?? []) {
      if (seen.has(e.to)) continue;
      seen.add(e.to);
      prev.set(e.to, e);
      if (e.to === to) {
        let step = e;
        while (step.from !== from) step = prev.get(step.from)!;
        return step;
      }
      queue.push(e.to);
    }
  }
  return null;
}

/** Где на самом деле цель: карта и точка, подпись и пояснение «как». */
export interface ResolvedTarget {
  map: string;
  x: number;
  y: number;
  label: string;
  /** Пояснение под строкой цели: «Томас за прилавком», «Древесина: ветки — топором…». */
  note?: string;
}

export interface CompassWorld {
  maps: Map<string, MapIndexEntry>;
  playerMap: string;
  player: { x: number; y: number };
  minute: number;
  npc(id: string): { name: string; map: string; x: number; y: number; hidden: boolean; activity?: string; nextOut?: number } | undefined;
  /** Живые сущности на текущей карте (срубленное и разбитое уже убрано). */
  liveEntities(): { entity: string; x: number; y: number }[];
  /** Источники предмета: какие сущности его дают и чем. */
  sources(itemId: string): { entity: string; tool?: string; chance?: number }[];
  item(id: string): { name: string; tags?: string[]; crop?: boolean; forage?: boolean } | undefined;
  entityName(id: string): string;
  /** Грядки текущей карты для дел на ферме. */
  farmCells(): { x: number; y: number; tilled: boolean; crop: boolean; watered: boolean; ripe: boolean }[];
  /** Где на ферме удобно копать (центр поля), если клеток ещё нет. */
  fieldSpot?: { map: string; x: number; y: number };
}

const fmtTime = (m: number) => `${Math.floor(m / 60) % 24}:${String(m % 60).padStart(2, '0')}`;

const nearest = <T extends { x: number; y: number }>(list: T[], p: { x: number; y: number }): T | undefined =>
  list.reduce<T | undefined>((best, e) => (!best || Math.hypot(e.x - p.x, e.y - p.y) < Math.hypot(best.x - p.x, best.y - p.y) ? e : best), undefined);

export function resolveWhere(where: GoalWhere, w: CompassWorld): ResolvedTarget | null {
  if ('npc' in where) {
    const n = w.npc(where.npc);
    if (!n) return null;
    const place = w.maps.get(n.map)?.name ?? '';
    const note = n.hidden
      ? `${n.name} сейчас дома${n.nextOut !== undefined ? `, выйдет около ${fmtTime(n.nextOut)}` : ''}`
      : `${n.name}${n.activity ? ` — ${n.activity}` : ''}${n.map !== w.playerMap && place ? ` (${place})` : ''}`;
    return { map: n.map, x: n.x, y: n.y, label: n.name, note };
  }
  if ('entity' in where) {
    const ids = Array.isArray(where.entity) ? where.entity : [where.entity];
    // Сначала живые на текущей карте (ближайший), потом — первый на нужной карте.
    if (!where.map || where.map === w.playerMap) {
      const here = nearest(
        w.liveEntities().filter((e) => ids.includes(e.entity)),
        w.player,
      );
      if (here) return { map: w.playerMap, x: here.x, y: here.y, label: where.label ?? w.entityName(here.entity) };
    }
    for (const m of w.maps.values()) {
      if (where.map && m.id !== where.map) continue;
      if (m.id === w.playerMap && !where.map) continue;
      const o = m.objects.find((x) => ids.includes(x.entity));
      if (o) return { map: m.id, x: o.x, y: o.y, label: where.label ?? w.entityName(o.entity), note: m.id !== w.playerMap ? m.name : undefined };
    }
    return null;
  }
  if ('zone' in where) {
    for (const m of w.maps.values()) {
      if (where.map && m.id !== where.map) continue;
      const z = m.zones.find((x) => x.id === where.zone);
      if (z) return { map: m.id, x: z.x, y: z.y, label: where.label ?? 'сюда' };
    }
    return null;
  }
  if ('map' in where) {
    const m = w.maps.get(where.map);
    if (!m) return null;
    return { map: m.id, x: where.x ?? (m.width * m.tile) / 2, y: where.y ?? (m.height * m.tile) / 2, label: where.label ?? m.name };
  }
  if ('farm' in where) {
    const cells = w.farmCells();
    const pick =
      where.farm === 'water'
        ? cells.filter((c) => c.crop && !c.watered && !c.ripe)
        : where.farm === 'harvest'
          ? cells.filter((c) => c.ripe)
          : where.farm === 'plant'
            ? cells.filter((c) => c.tilled && !c.crop)
            : [];
    const c = nearest(pick, w.player);
    if (c) return { map: w.playerMap, x: c.x, y: c.y, label: 'грядка' };
    const spot = w.fieldSpot;
    return spot ? { map: spot.map, x: spot.x, y: spot.y, label: 'поле у дома' } : null;
  }
  // Ресурс: где добывается и чем; стрелка — к ближайшему источнику на этой карте.
  const it = w.item(where.find);
  const src = w.sources(where.find);
  const name = it?.name ?? where.find;
  if (!src.length) {
    const how = it?.crop ? 'растёт на грядке: семена у Томаса в лавке' : it?.forage ? 'попадается в лесу и на ферме, смотри под ноги' : 'спроси жителей, где его найти';
    return { map: w.playerMap, x: NaN, y: NaN, label: name, note: `${name}: ${how}` };
  }
  const parts = new Map<string, string[]>();
  for (const s of src) {
    const key = s.tool ?? 'руками';
    const list = parts.get(key) ?? [];
    const nm = w.entityName(s.entity).toLowerCase() + (s.chance !== undefined && s.chance < 1 ? ` (иногда)` : '');
    if (!list.includes(nm)) list.push(nm);
    parts.set(key, list);
  }
  const how = [...parts].map(([tool, list]) => `${list.join(', ')} — ${tool}`).join('; ');
  const ids = src.map((s) => s.entity);
  const here = nearest(
    w.liveEntities().filter((e) => ids.includes(e.entity)),
    w.player,
  );
  if (here) return { map: w.playerMap, x: here.x, y: here.y, label: w.entityName(here.entity), note: `${name}: ${how}` };
  const where2 = [...w.maps.values()].filter((m) => m.id !== w.playerMap && m.objects.some((o) => ids.includes(o.entity)));
  const first = where2[0];
  const o = first?.objects.find((x) => ids.includes(x.entity));
  if (first && o) return { map: first.id, x: o.x, y: o.y, label: first.name, note: `${name}: ${how}. Здесь не осталось — ${where2.map((m) => m.name).join(', ')}` };
  return { map: w.playerMap, x: NaN, y: NaN, label: name, note: `${name}: ${how}. Новые появятся со временем` };
}

/** Что показывает компас на текущей карте. */
export interface CompassPoint {
  x: number;
  y: number;
  /** Цель прямо здесь (иначе — выход к ней). */
  direct: boolean;
  label: string;
  note?: string;
  /** Расстояние в клетках (по прямой). */
  tiles: number;
}

export function compassPoint(where: GoalWhere | null | undefined, w: CompassWorld): CompassPoint | null {
  if (!where) return null;
  const t = resolveWhere(where, w);
  if (!t) return null;
  const tile = w.maps.get(w.playerMap)?.tile ?? 16;
  if (!Number.isFinite(t.x)) return { x: NaN, y: NaN, direct: false, label: t.label, note: t.note, tiles: 0 };
  if (t.map === w.playerMap) return { x: t.x, y: t.y, direct: true, label: t.label, note: t.note, tiles: Math.round(Math.hypot(t.x - w.player.x, t.y - w.player.y) / tile) };
  const hop = nextHop(w.maps, w.playerMap, t.map);
  if (!hop) return { x: NaN, y: NaN, direct: false, label: t.label, note: t.note, tiles: 0 };
  const via = w.maps.get(hop.to)?.name ?? '';
  return { x: hop.x, y: hop.y, direct: false, label: `${t.label}${via && hop.to !== t.map ? ` · через ${via}` : ''}`, note: t.note ?? w.maps.get(t.map)?.name, tiles: Math.round(Math.hypot(hop.x - w.player.x, hop.y - w.player.y) / tile) };
}

/** «Где» для цели задания: из данных, иначе выводится из условия или того, кто дал задание. */
export function objectiveWhere(
  quest: { giver?: string; deliver?: { npc: string }; objectives: { id: string; where?: GoalWhere; check?: unknown }[] },
  objectiveId: string,
): GoalWhere | null {
  const i = quest.objectives.findIndex((o) => o.id === objectiveId);
  const o = quest.objectives[i];
  if (!o) return null;
  if (o.where) return o.where;
  const item = findItem(o.check);
  if (item) return { find: item };
  const npc = quest.deliver?.npc ?? quest.giver;
  if (npc && i === quest.objectives.length - 1) return { npc };
  return null;
}

function findItem(c: unknown): string | null {
  if (!c || typeof c !== 'object') return null;
  const o = c as Record<string, unknown>;
  const it = o.item as { id?: string } | undefined;
  if (it?.id) return it.id;
  for (const k of ['any', 'all']) if (Array.isArray(o[k])) for (const x of o[k] as unknown[]) {
    const r = findItem(x);
    if (r) return r;
  }
  return null;
}
