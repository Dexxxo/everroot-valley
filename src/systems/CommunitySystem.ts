/**
 * 0.7.15: Книга общины — большая цель сезона, как общественный центр в Stardew Valley.
 *
 * Книга лежит на пюпитре у двери ратуши. В ней — места долины, которые ждут починки
 * (фонтан, мельница, лавка Томаса, мост). У каждого места несколько наборов: принести
 * предметы (иногда нужного качества) или внести монеты. Сданный предмет остаётся в книге
 * навсегда — по частям, хоть по одной штуке. Закрыт набор — награда. Закрыты все наборы
 * места — место оживает (флаг мира), Ольден пишет об этом, деревня замечает.
 */
import type { Quality } from './InventorySystem';

export interface CommunitySlot {
  /** Конкретный предмет… */
  item?: string;
  /** …или любой предмет с этим тегом. */
  tag?: string;
  /** Подпись для набора по тегу: «любые ягоды». */
  label?: string;
  qty: number;
  /** Минимальное качество (0 — любое). */
  quality?: Quality;
}

export interface CommunityReward {
  gold?: number;
  items?: [string, number][];
  flags?: string[];
  text: string;
}

export interface CommunityBundle {
  id: string;
  title: string;
  slots?: CommunitySlot[];
  /** Денежный взнос вместо предметов. */
  gold?: number;
  reward: CommunityReward;
}

export interface CommunityPlace {
  id: string;
  title: string;
  description: string;
  /** Флаг, без которого место ещё не открыто в книге (например, тропа к мельнице). */
  requires?: string;
  /** Подпись, пока место закрыто. */
  locked?: string;
  bundles: CommunityBundle[];
  reward: CommunityReward;
}

export interface CommunityData {
  version: number;
  openFlag: string;
  places: CommunityPlace[];
}

export interface CommunityState {
  /** bundleId → номер ячейки → сколько уже сдано. */
  given: Record<string, number[]>;
  /** Закрытые наборы и места. */
  done: string[];
}

export interface CommunityDeps {
  flag: (k: string) => unknown;
  setFlag: (k: string, v: unknown) => void;
  gold: () => number;
  spendGold: (n: number) => void;
  addGold: (n: number) => void;
  give: (id: string, qty: number) => number;
  /** Что лежит в сумке: id, качество, количество, теги предмета. */
  bag: () => { itemId: string; quality: Quality; qty: number; tags: string[] }[];
  take: (id: string, qty: number, quality: Quality) => boolean;
  notify: (text: string) => void;
  onPlaceDone?: (place: CommunityPlace) => void;
}

export class CommunitySystem {
  state: CommunityState = { given: {}, done: [] };
  private readonly bundles = new Map<string, { place: CommunityPlace; bundle: CommunityBundle }>();

  constructor(
    readonly data: CommunityData,
    private readonly deps: CommunityDeps,
  ) {
    for (const place of data.places) for (const bundle of place.bundles) this.bundles.set(bundle.id, { place, bundle });
  }

  get open(): boolean {
    return Boolean(this.deps.flag(this.data.openFlag));
  }

  placeOpen(p: CommunityPlace): boolean {
    return !p.requires || Boolean(this.deps.flag(p.requires));
  }

  isDone(id: string): boolean {
    return this.state.done.includes(id);
  }

  given(bundleId: string, slot: number): number {
    return this.state.given[bundleId]?.[slot] ?? 0;
  }

  /** Сколько предметов из сумки подходит в ячейку (с учётом качества). */
  fits(slot: CommunitySlot): { itemId: string; quality: Quality; qty: number }[] {
    const min = slot.quality ?? 0;
    return this.deps
      .bag()
      .filter((b) => (slot.item ? b.itemId === slot.item : slot.tag ? b.tags.includes(slot.tag) : false) && b.quality >= min)
      // Сначала отдаём худшее подходящее качество — лучшее остаётся игроку.
      .sort((a, b) => a.quality - b.quality);
  }

  /** Прогресс набора: [сдано, нужно]. */
  progress(bundleId: string): [number, number] {
    const e = this.bundles.get(bundleId);
    if (!e) return [0, 0];
    const b = e.bundle;
    if (b.gold) return this.isDone(b.id) ? [1, 1] : [0, 1];
    const slots = b.slots ?? [];
    return [slots.reduce((n, s, i) => n + Math.min(s.qty, this.given(b.id, i)), 0), slots.reduce((n, s) => n + s.qty, 0)];
  }

  /** Сдать в набор всё подходящее из сумки. Возвращает, сколько штук принято. */
  donate(bundleId: string): number {
    const e = this.bundles.get(bundleId);
    if (!e || !this.open || !this.placeOpen(e.place) || this.isDone(bundleId)) return 0;
    const b = e.bundle;
    if (b.gold) {
      if (this.deps.gold() < b.gold) return 0;
      this.deps.spendGold(b.gold);
      this.finishBundle(e.place, b);
      return 1;
    }
    let took = 0;
    const row = (this.state.given[b.id] ??= (b.slots ?? []).map(() => 0));
    (b.slots ?? []).forEach((slot, i) => {
      let need = slot.qty - (row[i] ?? 0);
      for (const f of this.fits(slot)) {
        if (need <= 0) break;
        const n = Math.min(need, f.qty);
        if (n > 0 && this.deps.take(f.itemId, n, f.quality)) {
          row[i] = (row[i] ?? 0) + n;
          need -= n;
          took += n;
        }
      }
    });
    if (took > 0 && this.progress(b.id)[0] >= this.progress(b.id)[1]) this.finishBundle(e.place, b);
    return took;
  }

  private grant(r: CommunityReward): void {
    if (r.gold) this.deps.addGold(r.gold);
    for (const [id, qty] of r.items ?? []) this.deps.give(id, qty);
    for (const f of r.flags ?? []) this.deps.setFlag(f, true);
  }

  private finishBundle(place: CommunityPlace, b: CommunityBundle): void {
    if (this.isDone(b.id)) return;
    this.state.done.push(b.id);
    this.grant(b.reward);
    this.deps.notify(`Книга общины: набор «${b.title}» собран. ${b.reward.text}`);
    if (place.bundles.every((x) => this.isDone(x.id)) && !this.isDone(place.id)) {
      this.state.done.push(place.id);
      this.grant(place.reward);
      this.deps.setFlag(`community.${place.id}.done`, true);
      this.deps.notify(`${place.title}: ${place.reward.text}`);
      this.deps.onPlaceDone?.(place);
    }
  }

  /** Сколько мест восстановлено. */
  placesDone(): number {
    return this.data.places.filter((p) => this.isDone(p.id)).length;
  }

  serialize(): CommunityState {
    return JSON.parse(JSON.stringify(this.state));
  }

  deserialize(s: Partial<CommunityState> | undefined): void {
    this.state = { given: JSON.parse(JSON.stringify(s?.given ?? {})), done: [...(s?.done ?? [])] };
  }

  reset(): void {
    this.state = { given: {}, done: [] };
  }
}
