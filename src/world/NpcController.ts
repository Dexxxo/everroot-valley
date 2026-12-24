/**
 * Жители на карте игрока (этапы 03, 04.3). Планировщик (NpcScheduler) решает, куда идти
 * и чем заниматься; контроллер ведёт персонажа по-настоящему: общий Character +
 * CharacterMotor + A*, та же анимация ходьбы, что у героя. Двери — NPC уходит за дверь.
 *
 * Поведение на месте (этап 04.3) — маленький автомат с плавными переходами:
 *
 *   walk ──прибыл──▶ settle (короткая стойка) ──▶ work (цикл занятия из расписания)
 *     ▲                                             │
 *     └──────── новое место по расписанию ◀─────────┘
 *   talk: любой режим прерывается разговором — житель бросает дело, поворачивается
 *   к игроку и стоит; после разговора — пауза, поворот обратно и возврат к занятию.
 *
 * Занятие задаётся расписанием, а не кадром анимации: цикл работы только показывает его.
 * Клипы работы могут лежать в дополнительном листе (sheets в npcs.json).
 */
import { Container } from 'pixi.js';
import type { AssetManager } from '../core/AssetManager';
import type { FrameLayout } from '../data/types';
import type { MotorConfig } from './CharacterMotor';
import { Character } from './Character';
import { CharacterView } from './CharacterView';
import { mergeLayouts } from '../systems/AnimationSystem';
import type { CollisionSystem } from '../systems/CollisionSystem';
import { NavigationSystem, PathFollower } from '../systems/NavigationSystem';
import type { NpcDefinitionData, NpcScheduler } from '../systems/NpcScheduler';

export type NpcMode = 'walk' | 'idle' | 'settle' | 'work' | 'talk';

/** Сколько секунд житель стоит, прежде чем взяться за дело (после прихода или разговора). */
export const SETTLE_SECONDS = 0.6;

interface NpcActor {
  id: string;
  character: Character;
  follower: PathFollower | null;
  /** Узел, к которому сейчас ведём. */
  stepNode: string | null;
  repathAt: number;
  /** Разговор: стоит и смотрит на игрока. */
  talking: boolean;
  mode: NpcMode;
  /** Когда можно (вернуться) к занятию. */
  resumeAt: number;
}

/** Раскладка жителя с клипами дополнительных листов. */
export function npcLayout(assets: Pick<AssetManager, 'layoutFor'>, def: NpcDefinitionData): FrameLayout | undefined {
  const base = assets.layoutFor(def.sprite);
  if (!base) return undefined;
  const extras = (def.sheets ?? []).flatMap((asset) => {
    const layout = assets.layoutFor(asset);
    return layout ? [{ asset, layout }] : [];
  });
  return extras.length ? mergeLayouts(base, extras) : base;
}

export class NpcController {
  private actors = new Map<string, NpcActor>();
  private time = 0;

  constructor(
    private readonly assets: AssetManager,
    private readonly scheduler: NpcScheduler,
    private readonly objectLayer: Container,
    private readonly motor: MotorConfig,
  ) {}

  /** Ассеты всех жителей для предзагрузки (базовые и дополнительные листы). */
  assetIds(): string[] {
    return this.scheduler.all().flatMap((d) => [
      d.sprite,
      ...(d.layers ?? []),
      ...(d.sheets ?? []),
      ...Object.values(d.layerSheets ?? {}).flat().filter((id): id is string => !!id),
    ]);
  }

  get list(): { id: string; character: Character }[] {
    return [...this.actors.values()].map((a) => ({ id: a.id, character: a.character }));
  }

  actor(id: string): Character | undefined {
    return this.actors.get(id)?.character;
  }

  /** Что житель делает на экране: идёт, стоит, берётся за дело, работает, разговаривает. */
  mode(id: string): NpcMode | undefined {
    return this.actors.get(id)?.mode;
  }

  /** Привести набор видимых NPC в соответствие с картой. */
  sync(mapId: string, collisions: CollisionSystem): void {
    for (const def of this.scheduler.all()) {
      const s = this.scheduler.state(def.id)!;
      const here = s.map === mapId && !s.hidden;
      const actor = this.actors.get(def.id);
      if (here && !actor) {
        const layout = npcLayout(this.assets, def);
        if (!layout) continue;
        const view = new CharacterView(this.assets, [def.sprite, ...(def.layers ?? [])]);
        if (def.layerSheets) view.setSheetLayers(def.layerSheets);
        const c = new Character(def.id, layout, collisions, { ...this.motor, walkSpeed: def.speed }, view);
        c.motor.teleport(s.x, s.y, s.facing);
        c.face(s.facing);
        this.objectLayer.addChild(view);
        // Появился на карте уже занятым делом (игрок вошёл в мастерскую) — сразу за работой.
        this.actors.set(def.id, { id: def.id, character: c, follower: null, stepNode: null, repathAt: 0, talking: false, mode: 'idle', resumeAt: 0 });
        this.scheduler.setDriven(def.id, true);
      } else if (!here && actor) {
        this.remove(def.id);
      } else if (actor) {
        actor.character.motor.collisions = collisions;
        // Новый день или загрузка переставили жителя в расписании — фигура встаёт туда же,
        // а не продолжает путь из вчерашней точки.
        const m = actor.character.motor;
        if (Math.hypot(m.x - s.x, m.y - s.y) > 48) {
          m.teleport(s.x, s.y, s.facing);
          actor.follower = null;
          actor.stepNode = null;
        }
      }
    }
  }

  private remove(id: string): void {
    const a = this.actors.get(id);
    if (!a) return;
    a.character.view?.destroy({ children: true });
    this.actors.delete(id);
    this.scheduler.setDriven(id, false);
  }

  clear(): void {
    for (const id of [...this.actors.keys()]) this.remove(id);
  }

  /** Разговор прерывает любое занятие; после него житель возвращается к делу. */
  setTalking(id: string, on: boolean, faceTo?: { x: number; y: number }): void {
    const a = this.actors.get(id);
    if (!a) return;
    a.talking = on;
    const c = a.character;
    if (on) {
      a.mode = 'talk';
      c.intent = { x: 0, y: 0 };
      this.stopWork(c);
      if (faceTo) {
        const dx = faceTo.x - c.motor.x;
        const dy = faceTo.y - c.motor.y;
        c.face(Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 'left' : 'right') : dy < 0 ? 'up' : 'down');
      }
    } else {
      a.mode = 'settle';
      a.resumeAt = this.time + SETTLE_SECONDS;
    }
  }

  /** Жест (протянуть руку, принять подарок) — одноразовый клип interact, если он есть. */
  gesture(id: string): Promise<boolean> {
    const c = this.actors.get(id)?.character;
    if (!c || !c.anim.has('interact')) return Promise.resolve(false);
    return c.playAction({ clip: 'interact' });
  }

  /** Бросить занятие и сразу встать в стойку: во время диалога мир не обновляется, кадр должен смениться сейчас. */
  private stopWork(c: Character): void {
    if (c.state.state === 'working') c.state.finish();
    c.clearPose();
    if (!c.busy) c.anim.play('idle', c.facing);
  }

  fixedUpdate(dt: number, nav: NavigationSystem, mapId: string, collisions: CollisionSystem): void {
    this.time += dt;
    for (const a of [...this.actors.values()]) {
      const c = a.character;
      // Житель уже не на этой карте (новый день, дверь) — его фигура не пишет позицию в расписание.
      const own = this.scheduler.state(a.id);
      if (!own || own.map !== mapId || own.hidden) continue;
      const step = this.scheduler.nextStep(a.id);
      c.intent = { x: 0, y: 0 };
      if (!a.talking && step && step.kind === 'walk' && step.target.map === mapId) {
        if (a.mode !== 'walk') {
          this.stopWork(c);
          a.mode = 'walk';
        }
        if (a.stepNode !== step.node || (!a.follower && this.time >= a.repathAt)) {
          a.stepNode = step.node;
          const path = nav.findPath({ x: c.motor.x, y: c.motor.y }, { x: step.target.x, y: step.target.y });
          a.follower = path ? new PathFollower(path, 2) : null;
          if (!path) {
            // Пути нет (загородили мебелью и т. п.): пройти по прямой, игнорируя препятствия.
            a.repathAt = this.time + 1;
            c.motor.collisions = null;
            a.follower = new PathFollower([{ x: step.target.x, y: step.target.y }], 2);
          }
        }
        const dir = a.follower?.intent({ x: c.motor.x, y: c.motor.y }, dt, c.motor.speed);
        if (dir) c.intent = dir;
        else {
          a.follower = null;
          a.stepNode = null;
          c.motor.collisions = collisions;
          this.scheduler.arrive(a.id);
          if (!this.scheduler.nextStep(a.id)) {
            a.mode = 'settle';
            a.resumeAt = this.time + SETTLE_SECONDS;
          }
        }
      } else if (!a.talking && !step) {
        this.updateInPlace(a);
      }
      c.fixedUpdate(dt);
      this.scheduler.setPosition(a.id, c.motor.x, c.motor.y, c.facing);
    }
    // Дверь пройдена или NPC ушёл с карты.
    for (const id of [...this.actors.keys()]) {
      const s = this.scheduler.state(id)!;
      if (s.map !== mapId || s.hidden) this.remove(id);
    }
  }

  /** Житель на месте: повернуться как положено в узле и взяться за занятие расписания. */
  private updateInPlace(a: NpcActor): void {
    const c = a.character;
    const s = this.scheduler.state(a.id)!;
    if (a.mode === 'walk') {
      a.mode = 'settle';
      a.resumeAt = this.time + SETTLE_SECONDS;
    }
    if (c.busy) return; // доигрывается жест
    const node = this.scheduler.definition(a.id)?.nodes[s.node];
    const facing = node?.facing ?? s.facing;
    const activity = this.scheduler.activityDef(a.id);
    const clip = activity && c.anim.has(activity.clip) ? activity.clip : null;
    if (a.mode === 'settle' || a.mode === 'idle') {
      if (c.facing !== facing) c.face(facing);
      if (clip && this.time >= a.resumeAt) {
        if (c.holdPose(clip, 'working', facing)) a.mode = 'work';
      } else if (!clip) a.mode = 'idle';
    } else if (a.mode === 'work') {
      // Занятие сменилось (или закончилось) без перехода — вернуть стойку.
      if (!clip || c.posing !== clip) {
        this.stopWork(c);
        a.mode = 'settle';
        a.resumeAt = this.time + SETTLE_SECONDS;
      }
    }
  }

  render(alpha: number): void {
    for (const a of this.actors.values()) a.character.render(alpha);
  }
}
