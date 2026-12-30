import { RequestSystem, type RequestState } from '../systems/RequestSystem';
import type { ContentDatabase } from './Content';
import type { GameSession } from './Session';
import { BuildingSystem, type BuildingState } from '../systems/BuildingSystem';
import { StatsSystem, StatusEffectSystem, type StatsState, type StatusEffectsState } from '../systems/CharacterStats';
import { MagicSystem, SpellRegistry, type MagicState } from '../systems/MagicSystem';
import { SkillSystem, UnlockSystem, type SkillsState, type UnlockFacts, type UnlocksState } from '../systems/ProgressionSystem';
import { ReservationSystem } from '../systems/ReservationSystem';
import { QuestTracker, type QuestDataDefinition, type QuestTrackerState } from '../systems/QuestSystem';
import { FarmingSystem, type DayGrowthReport, type FarmingState } from '../systems/FarmingSystem';
import { PriceList, ShippingBin, ShopSystem, type EconomyState, type ShippingRecord } from '../systems/EconomySystem';
import { SEASONS, DAYS_PER_SEASON } from './CalendarSystem';
import { MarketSystem, MillSystem, type MillState } from '../systems/MarketSystem';
import { CommunitySystem, type CommunityState } from '../systems/CommunitySystem';
import type { Quality } from '../systems/InventorySystem';
import { WeatherSystem, type WeatherKind, type WeatherState } from '../systems/WeatherSystem';
import { NpcScheduler, type NpcState } from '../systems/NpcScheduler';
import { SocialSystem, type Meeting, type Presence, type SocialState } from '../systems/SocialSystem';
import { composeExtensions, EventSystem, type EventsState } from '../systems/EventSystem';
import { FriendshipSystem, type FriendshipState } from '../systems/FriendshipSystem';
import { ToolUpgradeSystem } from '../systems/ToolUpgradeSystem';
import { HobbySystem } from '../systems/HobbySystem';
import { SettlementSystem } from '../systems/SettlementSystem';
import { WorldObjectLifecycle, type Reward } from '../systems/WorldObjectLifecycle';
import type { ScriptExtension } from '../systems/CutsceneSystem';
import { evaluateCondition } from '../systems/CutsceneSystem';
import type { LetterDefinition } from './Content';
import { addTo } from '../systems/InventorySystem';
import type { Condition } from '../data/types';
import { PLAYER_ID } from '../systems/RelationshipSystem';

/**
 * Системы этапа 02, привязанные к сессии: характеристики, эффекты, навыки, открытия,
 * магия, строительство и резервации. Каждая сохраняется через свой SaveHook.
 * Резервации и история отмены строительства — временные и не сохраняются.
 */
export class SessionSystems {
  readonly stats: StatsSystem;
  readonly effects: StatusEffectSystem;
  readonly skills: SkillSystem;
  readonly unlocks: UnlockSystem;
  readonly spells: SpellRegistry;
  readonly magic: MagicSystem;
  readonly building: BuildingSystem;
  readonly reservations = new ReservationSystem();
  readonly farming: FarmingSystem;
  readonly prices: PriceList;
  readonly shipping: ShippingBin;
  readonly shops: ShopSystem;
  readonly weather: WeatherSystem;
  readonly npcs: NpcScheduler;
  readonly quests: QuestTracker;
  /** 0.7.12: просьбы жителей на доске объявлений. */
  readonly requests: RequestSystem | null;
  /** 0.7.15: спрос недели, мельница, Книга общины. */
  readonly market: MarketSystem | null;
  readonly mill: MillSystem | null;
  readonly community: CommunitySystem | null;
  /** Социальная симуляция (этап 04.2). */
  readonly social: SocialSystem;
  /** Календарь городских событий (этап 05). */
  readonly events: EventSystem;
  /** Развитие отношений героя с жителями: значимые поступки, дружба, конфликты (этап 06.2). */
  readonly friendship: FriendshipSystem;
  /** Объекты мира: деревья, камни, сорняки и предметы на земле (состояние — в WorldState). */
  readonly lifecycle: WorldObjectLifecycle | null;
  /** Улучшения инструментов: заказ и утренняя доставка. */
  readonly toolUpgrades: ToolUpgradeSystem;
  /** 07.0: участки Эвервуда, поэтапное заселение, закрытые пути. */
  readonly settlement: SettlementSystem | null;
  readonly hobbies: HobbySystem;
  /** Расширение сценариев: события + социальная симуляция. */
  readonly extension: ScriptExtension;
  /** Почта: доставленные и прочитанные письма. */
  mail = { delivered: [] as string[], read: [] as string[] };
  /** Последний завершённый день (сквозной номер) — защита от повторной обработки. */
  day = { lastEnded: 0 };
  /** Сообщения для интерфейса (открытия, повышение уровня). */
  onNotify: (text: string) => void = () => {};

  constructor(
    private readonly session: GameSession,
    private readonly content: ContentDatabase,
  ) {
    this.stats = new StatsSystem(content.character.stats);
    this.effects = new StatusEffectSystem(content.statusEffects);
    this.skills = new SkillSystem(content.skills.skills, content.skills.xpThresholds);
    this.unlocks = new UnlockSystem(content.unlocks);
    this.spells = new SpellRegistry(content.spells.spells, content.spells.schools);
    this.building = new BuildingSystem(content.furniture);
    const lookup = (id: string) => content.item(id);
    this.farming = new FarmingSystem(content.farming);
    this.prices = new PriceList(content.economy, lookup);
    this.shipping = new ShippingBin(lookup, this.prices, content.economy.shippingSlots);
    this.shops = new ShopSystem(content.economy.shops, lookup);
    // 0.7.13: улучшения пути, ярус I (PATHS_AND_GROWTH.md §4).
    this.shops.priceMultiplier = (shopId, itemId) => {
      const it = content.item(itemId);
      let m = 1;
      if (this.perk('earth', 'seed_eye') && shopId === 'shop.seeds' && it?.category === 'seed') m *= 0.9;
      // Книга общины: «Лавка Томаса» — поставщики снова возят семена.
      if (session.world.getFlag('shop.seeds.extended') && shopId === 'shop.seeds') m *= 0.9;
      // 0.7.15: скидка дня у Томаса — повод зайти в лавку.
      if (shopId === 'shop.seeds' && itemId === this.seedDeal()) m *= 0.75;
      return m;
    };
    this.toolUpgrades = new ToolUpgradeSystem(content.economy.toolUpgrades, session.world);
    this.toolUpgrades.priceMultiplier = () => (this.perk('craft', 'own_measure') ? 0.85 : 1);
    this.settlement = content.everwood
      ? new SettlementSystem(content.everwood, session.world, {
          // Пакет готов, только если житель уже есть в данных и интерьер зарегистрирован;
          // ассеты стадий проверяет tools/validate-content.mjs (сборка без них не проходит).
          packageReady: (a) => content.npcs.some((n) => n.id === a.npc) && !!content.index.maps[a.interiorMap],
          mapReady: (map) => !!content.index.maps[map],
          flag: (k) => session.world.getFlag(k),
        })
      : null;
    this.shops.hasFlag = (f) => Boolean(session.world.getFlag(f));
    this.shops.season = () => session.calendar.season;
    this.weather = new WeatherSystem(content.weather);
    this.npcs = new NpcScheduler(content.npcs);
    this.quests = new QuestTracker(content.quests);
    this.requests = content.requests
      ? new RequestSystem(content.requests, {
          today: () => session.calendar.totalDays,
          season: () => session.calendar.season,
          flag: (k) => session.world.getFlag(k),
          setFlag: (k, v) => session.world.setFlag(k, v as never),
          seed: () => this.weather.seed,
          itemCount: (id) => session.inventory.count(id),
          takeItem: (id, qty) => session.inventory.remove(id, qty),
          itemName: (id) => content.item(id)?.name ?? id,
          npcName: (id) => content.social?.residents.find((r) => r.id === id)?.name ?? id,
          forgetQuest: (id) => {
            this.quests.forget(id);
            session.world.setFlag(`quest.done.${id}`, false);
            session.world.setFlag(`quest.started.${id}`, false);
          },
          startQuest: (id) => {
            if (this.quests.start(id, session.calendar.totalDays)) session.world.setFlag(`quest.started.${id}`, true);
          },
          dropQuest: (id) => {
            this.quests.drop(id);
            session.world.setFlag(`quest.started.${id}`, false);
          },
          befriend: (npc, points) => {
            session.relationships.adjust(npc, PLAYER_ID, 'affection', points, session.calendar.totalDays);
            session.relationships.adjust(npc, PLAYER_ID, 'trust', Math.ceil(points / 3), session.calendar.totalDays);
          },
          notify: (t) => this.onNotify(t),
        })
      : null;
    // 0.7.15: живая экономика.
    const cropsOf = (season: string) => content.farming.crops.filter((c) => c.seasons.includes(season as never)).map((c) => c.harvestItem);
    this.market = content.market
      ? new MarketSystem(content.market, {
          seed: () => this.weather.seed,
          today: () => session.calendar.totalDays,
          seasonOf: (day) => SEASONS[Math.floor((Math.max(1, day) - 1) / DAYS_PER_SEASON) % SEASONS.length],
          seasonCrops: cropsOf,
          itemName: (id) => content.item(id)?.name ?? id,
        })
      : null;
    this.prices.dynamic = (day) => {
      const out = this.market ? this.market.modifiers(day || session.calendar.totalDays) : [];
      // Субботняя ярмарка у починенного фонтана: весь урожай +10%.
      const d = day || session.calendar.totalDays;
      if (session.world.getFlag('town.fountain.fixed') && (d - 1) % 7 === 5) out.push({ category: 'crop', multiplier: 1.1, reason: 'ярмарка у фонтана', untilDay: d });
      return out;
    };
    const md = content.market?.mill;
    this.mill = md
      ? new MillSystem(md, {
          today: () => session.calendar.totalDays,
          flag: (k) => session.world.getFlag(k),
          count: (id) => session.inventory.count(id),
          take: (id, n) => session.inventory.remove(id, n),
          give: (id, n) => session.inventory.add(id, n),
        })
      : null;
    this.community = content.community
      ? new CommunitySystem(content.community, {
          flag: (k) => session.world.getFlag(k),
          setFlag: (k, v) => session.world.setFlag(k, v as never),
          gold: () => session.gold,
          spendGold: (n) => (session.gold -= n),
          addGold: (n) => (session.gold += n),
          give: (id, n) => session.inventory.add(id, n),
          bag: () => {
            const out: { itemId: string; quality: Quality; qty: number; tags: string[] }[] = [];
            for (const sl of session.inventory.slots) {
              if (!sl) continue;
              const q = (sl.quality ?? 0) as Quality;
              const e = out.find((x) => x.itemId === sl.itemId && x.quality === q);
              if (e) e.qty += sl.quantity;
              else out.push({ itemId: sl.itemId, quality: q, qty: sl.quantity, tags: content.item(sl.itemId)?.tags ?? [] });
            }
            return out;
          },
          take: (id, n, q) => session.inventory.remove(id, n, q),
          notify: (t) => this.onNotify(t),
          onPlaceDone: (place) => {
            session.memory.remember({ owner: 'npc.village_head', type: 'shared_work', summary: `${session.profile.name} — восстановлено: ${place.title}.`, importance: 0.8, valence: 0.8, tags: ['community', place.id], day: session.calendar.totalDays });
            session.reputation.adjust('evervud', 3);
          },
        })
      : null;
    this.npcs.conditionCheck = (c) => {
      try {
        return evaluateCondition(c as never, session.scriptContext());
      } catch {
        return false;
      }
    };
    this.social = new SocialSystem(content.social, {
      relationships: session.relationships,
      memory: session.memory,
      reputation: session.reputation,
      skills: this.skills,
      item: (id) => content.item(id),
      calendar: () => ({ totalDays: session.calendar.totalDays, season: session.calendar.season, day: session.calendar.day, weekday: session.calendar.weekday, weather: this.weatherToday }),
      seed: () => this.weather.seed,
      flag: (k) => session.world.getFlag(k),
      setFlag: (k, v) => session.world.setFlag(k, v as never),
      scriptContext: () => session.scriptContext(),
      meetings: () => this.meetingsForTick(),
      present: (npc) => this.presenceAt(npc),
      playerAt: () => ({ map: session.mapId, x: session.position.x, y: session.position.y }),
      scheduled: (npc, minute) => {
        const p = this.presenceAt(npc, minute);
        return p && { ...p, activity: this.npcs.goalAt(npc, minute).activity };
      },
      actual: (npc) => {
        const st = this.npcs.state(npc);
        return st && { node: st.node, activity: st.activity, map: st.map, x: st.x, y: st.y, hidden: st.hidden, moving: st.route.length > 0 };
      },
      festivalsToday: () => (this.events ? this.events.config.festivals.filter((f) => this.events.isToday(f.id)).map((f) => f.id) : []),
    });
    this.events = new EventSystem(content.events, {
      scheduler: this.npcs,
      calendar: () => ({ totalDays: session.calendar.totalDays, season: session.calendar.season, day: session.calendar.day, year: session.calendar.year }),
      minute: () => session.clock.displayMinute,
      seed: () => this.weather.seed,
      flag: (k) => session.world.getFlag(k),
      setFlag: (k, v) => session.world.setFlag(k, v as never),
      item: (id) => content.item(id),
      giveItem: (id, qty, quality) => session.inventory.add(id, qty, quality as never) === 0,
      addGold: (n) => (session.gold += n),
      setMood: (npc, mood, days) => this.social.setMood(npc, mood as never, days),
      birthdays: () =>
        content.social.residents
          .filter((r) => r.birthday)
          .map((r) => ({ npc: r.id, name: r.name, season: r.birthday.season, day: r.birthday.day, known: !r.metFlag || Boolean(session.world.getFlag(r.metFlag)) })),
      scriptContext: () => session.scriptContext(),
    });
    this.friendship = new FriendshipSystem(content.social.friendship ?? { events: [], offerRetryDays: 7, repair: { minDaysAfterConflict: 2, minDaysBetweenRequests: 7, acceptedApologyDelta: {}, acceptedDecision: 'reconcile_small', decay: { afterQuietDays: 3, everyDays: 3, amount: 1 } }, profiles: {} }, {
      relationships: session.relationships,
      memory: session.memory,
      today: () => session.calendar.totalDays,
      decide: (npc, kind) => this.social.decide(npc, PLAYER_ID, kind),
      residents: () => this.social.residents,
      flag: (k) => session.world.getFlag(k),
      setFlag: (k, v) => session.world.setFlag(k, v as never),
    });
    this.hobbies = new HobbySystem(content.hobbies ?? [], {
      flag: (k) => session.world.getFlag(k),
      setFlag: (k, v) => session.world.setFlag(k, v),
      notify: (t) => this.onNotify(t),
    });
    // 0.7.1: «через день после…» — эффект { setDay: флаг } и условие { daysSince: { flag, gte } }.
    const days: ScriptExtension = {
      condition: (c) => {
        if (!('daysSince' in c)) return undefined;
        const q = c.daysSince as { flag: string; gte: number };
        const v = session.world.getFlag(q.flag);
        return typeof v === 'number' && session.calendar.totalDays - v >= q.gte;
      },
      effect: (e) => {
        if (!('setDay' in e)) return false;
        session.world.setFlag(e.setDay as string, session.calendar.totalDays);
        return true;
      },
    };
    this.extension = composeExtensions(this.events, this.social, this.friendship, this.hobbies, days);
    // Награды камней и сорняков — из данных инструментов (yield, bonusYield), один источник.
    const rewards = (defId: string): Reward[] => {
      const out: Reward[] = [];
      for (const it of content.items) {
        const u = it.use;
        if (!u?.yield?.[defId]) continue;
        out.push({ item: u.yield[defId][0], qty: u.yield[defId][1] });
        const b = u.bonusYield?.[defId];
        if (b) out.push({ item: b[0], qty: b[1], chance: b[2] });
        // 0.7.13: Ремесло I «Чистый скол» — камень даёт +1 с шансом 25%.
        if (defId.startsWith('entity.rock') && this.perk('craft', 'clean_chip')) out.push({ item: u.yield[defId][0], qty: 1, chance: 0.25 });
        break; // улучшенные инструменты повторяют те же награды — считаем один раз
      }
      return out;
    };
    this.lifecycle = content.farming.worldObjects ? new WorldObjectLifecycle(content.farming.worldObjects, session.world, { rewards, seed: () => this.weather.seed }) : null;
    this.npcs.scheduleOverride = (id) => this.events.scheduleFor(id);

    // Универсальные обработчики эффектов заклинаний.
    this.spells.registerHandler('apply_status', (e) => void this.effects.apply(String(e.status), `spell`));
    this.spells.registerHandler('restore_stat', (e, ctx) =>
      this.stats.restore(e.stat as 'health' | 'energy' | 'mana', Number(e.amount ?? 0) * ctx.magicPower),
    );
    this.spells.registerHandler('skill_xp', (e) => void this.skills.addXp(String(e.skill), Number(e.amount ?? 0)));
    this.spells.registerHandler('set_flag', (e) => session.world.setFlag(String(e.flag), (e.value as never) ?? true));

    this.magic = new MagicSystem(this.spells, {
      stats: this.stats,
      hasUnlock: (id) => this.unlocks.has(id),
      schoolLevel: (skill) => this.skills.level(skill),
      checkCondition: (c) => evaluateCondition(c as unknown as Condition, session.scriptContext()),
      magicPower: () => this.effects.value('magicPower', 1),
    });

    this.skills.onLevelUp((skill, level) => {
      const name = content.skills.skills.find((s) => s.id === skill)?.name ?? skill;
      this.onNotify(`${name}: уровень ${level}`);
      this.evaluateUnlocks();
    });
    this.unlocks.onUnlock((def) => def.notify && this.onNotify(def.notify));

    const hook = <T>(key: string, save: () => T, load: (d: T) => void, reset: () => void) =>
      session.registerHook({ key, save, load: (d) => load(d as T), reset });
    hook<StatsState>('stats', () => this.stats.serialize(), (d) => this.stats.deserialize(d), () => this.stats.reset());
    hook<StatusEffectsState>('effects', () => this.effects.serialize(), (d) => this.effects.deserialize(d), () => this.effects.reset());
    hook<SkillsState>('skills', () => this.skills.serialize(), (d) => this.skills.deserialize(d), () => this.skills.reset());
    hook<UnlocksState>('unlocks', () => this.unlocks.serialize(), (d) => this.unlocks.deserialize(d), () => this.unlocks.reset());
    hook<MagicState>('magic', () => this.magic.serialize(), (d) => this.magic.deserialize(d), () => this.magic.reset());
    hook<BuildingState>('building', () => this.building.serialize(), (d) => this.building.deserialize(d), () => this.building.reset());
    hook<QuestTrackerState>(
      'quests',
      () => this.quests.serialize(),
      (d) => this.quests.deserialize(d),
      () => this.quests.reset(content.index.newGame.quests ?? []),
    );
    hook<FarmingState>('farming', () => this.farming.serialize(), (d) => this.farming.deserialize(d), () => this.farming.reset());
    hook<EconomyState>('economy', () => this.shipping.serialize(), (d) => this.shipping.deserialize(d), () => this.shipping.reset());
    if (this.mill) {
      const m = this.mill;
      hook<MillState>('mill', () => m.serialize(), (d) => m.deserialize(d), () => m.reset());
    }
    if (this.community) {
      const c = this.community;
      hook<CommunityState>('community', () => c.serialize(), (d) => c.deserialize(d), () => c.reset());
    }
    if (this.requests) {
      const r = this.requests;
      hook<RequestState>('requests', () => r.serialize(), (d) => r.deserialize(d), () => r.reset());
    }
    hook<WeatherState>('weather', () => this.weather.serialize(), (d) => this.weather.deserialize(d), () => this.weather.reset());
    hook<NpcState[]>('npcs', () => this.npcs.serialize(), (d) => this.npcs.deserialize(d), () => this.npcs.startDay(session.clock.displayMinute));
    hook<{ delivered: string[]; read: string[] }>(
      'mail',
      () => ({ delivered: [...this.mail.delivered], read: [...this.mail.read] }),
      (d) => (this.mail = { delivered: [...(d.delivered ?? [])], read: [...(d.read ?? [])] }),
      () => (this.mail = { delivered: [], read: [] }),
    );
    hook<SocialState>(
      'social',
      () => this.social.serialize(),
      (d) => {
        this.social.deserialize(d);
        this.social.seedRelations();
        this.social.migrateKnowledge();
      },
      () => {
        this.social.reset();
        this.social.seedRelations();
      },
    );
    hook<FriendshipState>('friendship', () => this.friendship.serialize(), (d) => this.friendship.deserialize(d), () => this.friendship.reset());
    hook<EventsState>('events', () => this.events.serialize(), (d) => this.events.deserialize(d), () => this.events.reset());
    hook<{ lastEnded: number }>('day', () => ({ ...this.day }), (d) => (this.day = { lastEnded: d.lastEnded ?? 0 }), () => (this.day = { lastEnded: 0 }));
  }

  // ---------- Встречи жителей (этап 06.1) ----------

  /** Встречи закрытого дня: считаются в endDay до смены календаря. */
  private dayMeetings: { day: number; list: Meeting[] } | null = null;

  /** Где житель по расписанию в эту минуту (текущий день календаря). */
  presenceAt(npc: string, minute?: number): Presence | undefined {
    const def = this.npcs.definition(npc);
    if (!def) return undefined;
    if (minute === undefined) {
      const st = this.npcs.state(npc);
      if (!st) return undefined;
      return {
        map: st.map,
        x: st.x,
        y: st.y,
        hidden: st.hidden,
        node: st.node,
      };
    }
    const node = this.npcs.goalAt(npc, minute).node;
    const n = def.nodes[node];
    return n ? { map: n.map, x: n.x, y: n.y, hidden: !!n.hidden, node } : undefined;
  }

  /**
   * Кто с кем встретился за день: каждые полчаса с 6:00 до 22:00 смотрим цели расписания.
   * Встреча — одна карта и не дальше 160 px, либо общий скрытый дом (одна точка).
   */
  computeMeetings(): Meeting[] {
    const ids = this.social.residents.map((r) => r.id).filter((id) => this.npcs.definition(id));
    const out: Meeting[] = [];
    for (let i = 0; i < ids.length; i++)
      for (let j = i + 1; j < ids.length; j++) {
        for (let m = 360; m <= 1320; m += 30) {
          const a = this.presenceAt(ids[i], m);
          const b = this.presenceAt(ids[j], m);
          if (!a || !b || a.map !== b.map) continue;
          const together = a.hidden || b.hidden ? a.hidden && b.hidden && a.x === b.x && a.y === b.y : Math.hypot(a.x - b.x, a.y - b.y) <= 160;
          if (!together) continue;
          out.push({
            a: ids[i],
            b: ids[j],
            minute: m,
            map: a.map,
            x: (a.x + b.x) / 2,
            y: (a.y + b.y) / 2,
          });
        }
      }
    return out;
  }

  private meetingsForTick(): Meeting[] {
    const today = this.session.calendar.totalDays;
    if (this.dayMeetings && this.dayMeetings.day === today - 1) return this.dayMeetings.list;
    return this.computeMeetings();
  }

  /** Совместимость с интерфейсом этапа 02. */
  get activeQuests(): string[] {
    return this.quests.active;
  }

  /** 0.7.15: семена со скидкой −25% у Томаса сегодня (одни из семян сезона, по семени мира и дню). */
  seedDeal(day = this.session.calendar.totalDays): string | null {
    const season = this.session.calendar.season;
    const shop = this.content.economy.shops.find((x) => x.id === 'shop.seeds');
    const pool = (shop?.stock ?? [])
      .filter((e) => (!e.seasons || e.seasons.includes(season)) && !e.requires && !e.requiresFlag && this.content.item(e.item)?.category === 'seed')
      .map((e) => e.item)
      .sort();
    if (!pool.length) return null;
    let h = (this.weather.seed ^ Math.imul(day + 101, 2654435761)) >>> 0;
    h = Math.imul(h ^ (h >>> 15), 2246822519) >>> 0;
    return pool[(h >>> 0) % pool.length];
  }

  /** 0.7.13: выбранное улучшение пути, ярус I: `path.<путь>.perk1` = id улучшения. */
  perk(path: string, id: string): boolean {
    return this.session.world.getFlag(`path.${path}.perk1`) === id;
  }

  /** Множитель энергии инструмента от улучшений пути (−15%). */
  toolEnergy(tool: 'hoe' | 'water' | 'axe' | 'pickaxe'): number {
    if ((tool === 'hoe' || tool === 'water') && this.perk('earth', 'rows')) return 0.85;
    if (tool === 'axe' && this.perk('forest', 'quiet_step')) return 0.85;
    if (tool === 'pickaxe' && this.perk('craft', 'clean_chip')) return 0.85;
    return 1;
  }

  /** Погода сейчас: с 0.7.12 она может смениться днём (WeatherSystem.day). */
  get weatherToday(): WeatherKind {
    const c = this.session.calendar;
    return this.weather.at(c.totalDays, c.season, this.session.clock.displayMinute);
  }

  private weatherSeen = '';
  /**
   * Смена погоды днём (вызывается по часам). Если пошёл дождь или гроза — грядки под небом
   * политы сразу, как в Stardew. Возвращает новую погоду, если она сменилась.
   */
  weatherTick(): WeatherKind | null {
    const key = `${this.session.calendar.totalDays}|${this.weatherToday}`;
    const prevDay = this.weatherSeen.split('|')[0];
    if (key === this.weatherSeen) return null;
    const changedToday = prevDay === String(this.session.calendar.totalDays);
    this.weatherSeen = key;
    const kind = this.weatherToday;
    if (this.weather.definition(kind)?.watersCrops) this.farming.rainWater();
    return changedToday ? kind : null;
  }

  /** Проверка условия на языке открытий (задания, письма, товары). */
  check = (c: unknown): boolean => this.unlocks.check(c as never, this.facts());

  /** Увеличить счётчик-флаг мира (прогресс заданий). */
  bump(flag: string, by = 1): void {
    const w = this.session.world;
    w.setFlag(flag, Number(w.getFlag(flag) ?? 0) + by);
  }

  /** Выдать награду задания: всё или ничего (иначе ждём места в сумке). */
  private giveReward(def: QuestDataDefinition): boolean {
    const r = def.rewards;
    if (!r) return true;
    const inv = this.session.inventory;
    const probe = inv.slots.map((x) => (x ? { ...x } : null));
    for (const [id, qty] of r.items ?? []) if (addTo(probe, inv.lookup, id, qty) > 0) return false;
    for (const [id, qty] of r.items ?? []) inv.add(id, qty);
    if (r.gold) this.session.gold += r.gold;
    for (const x of r.xp ?? []) if (this.skills.has(x.skill)) this.skills.addXp(x.skill, x.amount);
    for (const f of r.flags ?? []) this.session.world.setFlag(f, true);
    return true;
  }

  /** Задания и письма: проверить прогресс, выдать награды, открыть новые. */
  updateQuests(): void {
    const res = this.quests.update({ flag: (k) => this.session.world.getFlag(k), check: this.check, today: this.session.calendar.totalDays, reward: (d) => this.giveReward(d) });
    for (const d of res.started) {
      this.session.world.setFlag(`quest.started.${d.id}`, true);
      this.onNotify(`Новое задание: ${d.title}`);
    }
    for (const d of res.completed) {
      this.session.world.setFlag(`quest.done.${d.id}`, true);
      this.onNotify(`Задание выполнено: ${d.title}`);
    }
    if (res.completed.length) this.evaluateUnlocks();
  }

  /**
   * Сезонное письмо Томаса (этап 06.5): id `letter.season.<сезон>.y<год>` — одно на сезон и
   * год, без копий в каждый день. Текст из farming.json → seasonReminders.
   */
  private seasonalLetter(id: string): LetterDefinition | undefined {
    const m = /^letter\.season\.(\w+)\.y(\d+)$/.exec(id);
    const rem = this.farming.config.seasonReminders;
    const msg = m && rem?.messages.find((x) => x.season === m[1]);
    return msg ? { id, from: rem!.from, title: msg.title, text: msg.text } : undefined;
  }

  /** Письмо о доставке улучшенного инструмента: `letter.tool.<улучшение>`. */
  private toolLetter(id: string): LetterDefinition | undefined {
    const m = /^letter\.tool\.(.+)$/.exec(id);
    const d = m && this.toolUpgrades.get(m[1]);
    const tpl = this.content.economy.toolDeliveryLetter;
    const name = d && this.content.item(d.to)?.name;
    return d && tpl && name ? { id, from: tpl.from, title: tpl.title.replace('{tool}', name), text: tpl.text.replace('{tool}', name) } : undefined;
  }

  private letter(id: string): LetterDefinition | undefined {
    return this.content.letters.find((x) => x.id === id) ?? this.seasonalLetter(id) ?? this.toolLetter(id);
  }

  /** Сумка и сундуки игрока. */
  containers(): (import('../systems/InventorySystem').InventorySlot | null)[][] {
    return [this.session.inventory.slots, ...this.building.allStorages()];
  }

  /** Утренняя доставка улучшенных инструментов (часть почты нового дня). */
  private deliverTools(): LetterDefinition[] {
    const out: LetterDefinition[] = [];
    for (const d of this.toolUpgrades.deliver(this.session.calendar.totalDays, this.containers(), this.session.inventory.slots)) {
      const cap = this.content.item(d.to)?.use?.capacity;
      if (cap) this.farming.can = { capacity: Math.max(this.farming.can.capacity, cap), water: this.farming.can.water };
      this.session.world.setFlag(`tools.upgraded.${d.id}`, true);
      const id = `letter.tool.${d.id}`;
      const l = this.toolLetter(id);
      if (l && !this.mail.delivered.includes(id)) {
        this.mail.delivered.push(id);
        out.push(l);
      }
    }
    return out;
  }

  /** Доставить письма, условия которых выполнены. Возвращает новые. */
  deliverMail(): LetterDefinition[] {
    const out: LetterDefinition[] = [];
    for (const l of this.content.letters) {
      if (this.mail.delivered.includes(l.id)) continue;
      if (l.availableWhen && !this.check(l.availableWhen)) continue;
      this.mail.delivered.push(l.id);
      out.push(l);
    }
    // Напоминание о смене сезона: с дня 24 текущего сезона. Старый сейв получает только
    // актуальное письмо, просроченные прошлых сезонов не рассылаются.
    const rem = this.farming.config.seasonReminders;
    const cal = this.session.calendar;
    if (rem && cal.day >= rem.dayOfSeason) {
      const id = `letter.season.${cal.season}.y${cal.year}`;
      const l = this.seasonalLetter(id);
      if (l && !this.mail.delivered.includes(id)) {
        this.mail.delivered.push(id);
        out.push(l);
      }
    }
    return out;
  }

  unreadMail(): LetterDefinition[] {
    return this.mail.delivered.filter((id) => !this.mail.read.includes(id)).map((id) => this.letter(id)).filter((l): l is LetterDefinition => !!l);
  }

  readMail(id: string): void {
    if (this.mail.read.includes(id)) return;
    this.mail.read.push(id);
    const l = this.letter(id);
    if (l?.setsFlag) this.session.world.setFlag(l.setsFlag, true);
    this.evaluateUnlocks();
    this.updateQuests();
  }

  /**
   * Единый процесс завершения дня (этап 03, раздел 25). Порядок:
   * продажи → рост → календарь и сезон → погода → высыхание → утренний дождь →
   * восстановление → задания, открытия, почта, жители. Повторный вызов за тот же
   * день возвращает null и ничего не меняет (рост, деньги, награды, календарь).
   */
  async endDay(reason: 'sleep' | 'exhausted'): Promise<DayReport | null> {
    const s = this.session;
    const ended = s.calendar.totalDays;
    if (this.day.lastEnded >= ended) return null;
    this.day.lastEnded = ended;
    const fromSeason = s.calendar.season;
    // Продажи.
    const sales = this.shipping.settle(ended);
    if (sales && sales.total > 0) {
      s.gold += sales.total;
      s.world.setFlag('economy.sold_any', true);
      this.bump('economy.sold_count', sales.items.reduce((n, l) => n + l.quantity, 0));
    }
    // Встречи жителей за этот день — до смены календаря (расписание, погода, праздник дня).
    this.dayMeetings = { day: ended, list: this.computeMeetings() };
    // Живые встречи 06.3: состоявшиеся подтверждаются, недоигранные отменяются (без перемотки).
    await this.social.townFinish(s.clock.displayMinute);
    // Рост с учётом полива.
    const growth = this.farming.growDay();
    // Календарь и сезон.
    s.calendar.advanceDay();
    s.clock.startNewDay();
    const seasonChanged = s.calendar.season !== fromSeason;
    const withered = seasonChanged ? this.farming.applySeason(s.calendar.season) : 0;
    // Погода нового дня, высыхание, утренний дождь.
    const weather = this.weatherToday;
    this.farming.dryAll();
    const rained = this.weather.definition(weather)?.watersCrops ? this.farming.rainWater() : 0;
    this.weatherSeen = `${s.calendar.totalDays}|${weather}`;
    // Восстановление сил (усталость — только половина энергии).
    this.stats.fill('health');
    this.stats.fill('mana');
    if (reason === 'sleep') this.stats.fill('energy');
    else this.stats.set('energy', Math.max(this.stats.get('energy'), this.stats.max('energy') / 2));
    this.reservations.releaseActor('player');
    // Жители живут своей жизнью: встречи, ссоры, примирения, новые дружбы — без игрока.
    const social = await this.social.dailyTick();
    // Городские события: приглашения, итоги вчерашнего праздника, дни рождения.
    const events = await this.events.dailyTick();
    // Отношения героя: учесть поступки, о которых жители узнали за день; мягкое затухание обиды.
    this.friendship.dailyTick();
    // Жители просыпаются дома.
    this.npcs.startDay(s.clock.displayMinute);
    // План встреч нового дня — по его расписанию, погоде и праздникам.
    this.social.planTown();
    // Задания, открытия, почта.
    this.evaluateUnlocks();
    const routeChanges = this.settlement?.morning(this.session.calendar.totalDays) ?? [];
    events.push(...(this.settlement?.openedNotes(routeChanges) ?? []));
    const letters = [...this.deliverTools(), ...this.deliverMail()];
    this.requests?.morning();
    this.updateQuests();
    return { endedDay: ended, sales, growth, seasonChanged, withered, weather, rained, letters, social, events };
  }
  facts(): UnlockFacts {
    const s = this.session;
    return {
      flag: (k) => s.world.getFlag(k),
      totalDays: s.calendar.totalDays,
      season: s.calendar.season,
      skillLevel: (id) => (this.skills.has(id) ? this.skills.level(id) : 0),
      questCompleted: (id) => this.quests.isCompleted(id),
      relationship: (from, to, stat) => s.relationships.peek(from, to === 'player' ? PLAYER_ID : to)?.stats[stat as 'trust'] ?? 0,
      reputation: (c) => s.reputation.get(c),
      itemCount: (id) => s.inventory.count(id),
    };
  }

  evaluateUnlocks(): void {
    this.unlocks.evaluate(this.facts());
  }

  hasUnlock = (id: string): boolean => this.unlocks.has(id);
}

export interface DayReport {
  endedDay: number;
  sales: ShippingRecord | null;
  growth: DayGrowthReport;
  seasonChanged: boolean;
  withered: number;
  weather: WeatherKind;
  rained: number;
  letters: LetterDefinition[];
  /** Автономные события жителей за ночь. */
  social: string[];
  events: string[];
}
