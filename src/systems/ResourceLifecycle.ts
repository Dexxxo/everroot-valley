/** Persistent resource state. No renderer, clock or inventory dependency. */
export type ResourceKind = 'oak' | 'pine' | 'rockSmall' | 'rockLarge' | 'weed' | 'twig' | 'stump';
export type ResourcePart = 'root' | 'log' | 'stump';
export interface ResourcePoint { x: number; y: number }
export interface ResourceDrop extends ResourcePoint { id: string; item: string; quantity: number }
export interface ResourceState {
  version: 1;
  kind: ResourceKind;
  hp: number;
  logHp: number;
  stumpHp: number;
  log?: ResourcePoint & { vertical: boolean };
  drops: ResourceDrop[];
}
const KINDS: Record<string, ResourceKind> = {
  'entity.tree_oak': 'oak', 'entity.tree_pine': 'pine',
  'entity.rock_small': 'rockSmall', 'entity.rock_large': 'rockLarge',
  'entity.weeds': 'weed', 'entity.twig': 'twig', 'entity.stump': 'stump',
};
export const RESOURCE_HP: Record<ResourceKind, number> = {
  oak: 5, pine: 4, rockSmall: 2, rockLarge: 4, weed: 1, twig: 1, stump: 1,
};
export function resourceKind(defId: string): ResourceKind | undefined { return KINDS[defId]; }
export function isTree(kind: ResourceKind): boolean { return kind === 'oak' || kind === 'pine'; }
export function resourceTool(kind: ResourceKind): string {
  return kind === 'weed' ? 'item.tool.scythe' : kind.startsWith('rock') ? 'item.tool.pickaxe' : 'item.tool.axe';
}
export function initialResource(kind: ResourceKind): ResourceState {
  return { version: 1, kind, hp: RESOURCE_HP[kind], logHp: 0, stumpHp: 0, drops: [] };
}
export function restoreResource(kind: ResourceKind, raw: unknown): ResourceState {
  const s = raw as ResourceState | undefined;
  if (!s || s.version !== 1 || s.kind !== kind || !Number.isInteger(s.hp) || s.hp < 0 ||
      s.hp > RESOURCE_HP[kind] || !Number.isInteger(s.logHp) || s.logHp < 0 || s.logHp > 2 ||
      !Number.isInteger(s.stumpHp) || s.stumpHp < 0 || s.stumpHp > 3 || !Array.isArray(s.drops) ||
      (s.logHp > 0 && (!s.log || !Number.isFinite(s.log.x) || !Number.isFinite(s.log.y)))) return initialResource(kind);
  return { ...s, log: s.log && { ...s.log }, drops: s.drops.filter(d => d && typeof d.id === 'string' &&
    typeof d.item === 'string' && Number.isInteger(d.quantity) && d.quantity > 0 &&
    Number.isFinite(d.x) && Number.isFinite(d.y)).map(d => ({ ...d })) };
}
export function cleared(s: ResourceState): boolean { return s.hp === 0 && s.logHp === 0 && s.stumpHp === 0; }
export function activeParts(s: ResourceState): ResourcePart[] {
  if (s.hp > 0) return ['root'];
  const parts: ResourcePart[] = [];
  if (s.logHp > 0) parts.push('log');
  if (s.stumpHp > 0) parts.push('stump');
  return parts;
}
interface HitOptions {
  origin: ResourcePoint;
  log?: ResourceState['log'];
  /** Stable seeded roll for quartz, supplied by the world. */
  bonusRoll: number;
}
export interface ResourceHit { state: ResourceState; felled: boolean; destroyedPart: boolean; newlyCleared: boolean }
/** Each accepted impact changes exactly one part; outputs are recorded only on its final hit. */
export function hitResource(s: ResourceState, part: ResourcePart, toolId: string, opt: HitOptions): ResourceHit | null {
  if (toolId !== resourceTool(s.kind) || !activeParts(s).includes(part)) return null;
  const next: ResourceState = { ...s, drops: [...s.drops] };
  const drop = (item: string, quantity: number, point = opt.origin) => {
    next.drops.push({ id: part + ':' + item, item, quantity, x: point.x, y: point.y });
  };
  let felled = false;
  let destroyedPart = false;
  if (part === 'root') {
    if (isTree(s.kind) && s.hp === 1 && !opt.log) return null;
    next.hp--;
    if (next.hp === 0) {
      destroyedPart = true;
      if (isTree(s.kind)) {
        next.log = { ...opt.log! };
        next.logHp = 2;
        next.stumpHp = 3;
        felled = true;
      } else if (s.kind === 'rockSmall' || s.kind === 'rockLarge') {
        const large = s.kind === 'rockLarge';
        drop('item.stone', large ? 8 : 2);
        if (opt.bonusRoll < (large ? 0.6 : 0.25)) drop('item.quartz', large ? 2 : 1);
      } else if (s.kind === 'weed') drop('item.fiber', 1);
      else drop('item.wood', s.kind === 'twig' ? 2 : 6);
    }
  } else if (part === 'log') {
    if (--next.logHp === 0) {
      destroyedPart = true;
      drop('item.wood', s.kind === 'oak' ? 10 : 8, s.log!);
    }
  } else if (--next.stumpHp === 0) {
    destroyedPart = true;
    drop('item.wood', s.kind === 'oak' ? 3 : 2);
  }
  return { state: next, felled, destroyedPart, newlyCleared: cleared(next) && !cleared(s) };
}
/** Inventory returns the unaccepted quantity. Never discard overflow. */
export function collectResourceDrop(s: ResourceState, id: string, add: (item: string, quantity: number) => number): ResourceState {
  const d = s.drops.find(drop => drop.id === id);
  if (!d) return s;
  const left = Math.max(0, Math.min(d.quantity, add(d.item, d.quantity)));
  if (left === d.quantity) return s;
  return { ...s, drops: s.drops.flatMap(drop => drop.id !== id ? [drop] : left > 0 ? [{ ...drop, quantity: left }] : []) };
}
export function rockFrame(s: ResourceState): number {
  const base = s.kind === 'rockLarge' ? 4 : 0;
  return base + (s.hp === 0 ? 3 : s.hp === RESOURCE_HP[s.kind] ? 0 : s.hp === 1 ? 2 : 1);
}
export function treePartFrame(s: ResourceState, part: 'log' | 'stump', winter: boolean): number {
  const pine = s.kind === 'pine';
  if (part === 'stump') return winter ? pine ? 13 : 12 : pine ? 4 : 0;
  return winter ? s.log?.vertical ? 15 : 14 : (pine ? 5 : 1) + (s.log?.vertical ? 1 : 0);
}
