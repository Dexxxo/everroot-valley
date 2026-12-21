import type { ContentDatabase } from './Content';
import type { GameSession } from './Session';
import { BuildingSystem, type BuildingState } from '../systems/BuildingSystem';
import { StatsSystem, StatusEffectSystem, type StatsState, type StatusEffectsState } from '../systems/CharacterStats';
import { MagicSystem, SpellRegistry, type MagicState } from '../systems/MagicSystem';
import { SkillSystem, UnlockSystem, type SkillsState, type UnlockFacts, type UnlocksState } from '../systems/ProgressionSystem';
import { ReservationSystem } from '../systems/ReservationSystem';
import { evaluateQuest } from '../systems/QuestSystem';
import { evaluateCondition } from '../systems/CutsceneSystem';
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
  activeQuests: string[] = [];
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
    hook<{ active: string[] }>(
      'quests',
      () => ({ active: [...this.activeQuests] }),
      (d) => (this.activeQuests = [...(d.active ?? [])]),
      () => (this.activeQuests = [...(content.index.newGame.quests ?? [])]),
    );
  }

  facts(): UnlockFacts {
    const s = this.session;
    return {
      flag: (k) => s.world.getFlag(k),
      totalDays: s.calendar.totalDays,
      season: s.calendar.season,
      skillLevel: (id) => (this.skills.has(id) ? this.skills.level(id) : 0),
      questCompleted: (id) => {
        const q = this.content.quests.find((x) => x.id === id);
        return !!q && evaluateQuest(q, (k) => s.world.getFlag(k)).done;
      },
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
