/**
 * Жители на карте игрока (этап 03). Планировщик (NpcScheduler) решает, куда идти;
 * контроллер ведёт персонажа по-настоящему: общий Character + CharacterMotor + A*,
 * та же анимация ходьбы, что у героя. Двери — NPC уходит за дверь и исчезает.
 */
import { Container } from 'pixi.js';
import type { AssetManager } from '../core/AssetManager';
import type { MotorConfig } from './CharacterMotor';
import { Character } from './Character';
import { CharacterView } from './CharacterView';
import type { CollisionSystem } from '../systems/CollisionSystem';
import { NavigationSystem, PathFollower } from '../systems/NavigationSystem';
import type { NpcScheduler } from '../systems/NpcScheduler';

interface NpcActor {
  id: string;
  character: Character;
  follower: PathFollower | null;
  /** Узел, к которому сейчас ведём. */
  stepNode: string | null;
  repathAt: number;
  /** Разговор: стоит и смотрит на игрока. */
  talking: boolean;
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

  /** Ассеты всех жителей для предзагрузки. */
  assetIds(): string[] {
    return this.scheduler.all().map((d) => d.sprite);
  }

  get list(): { id: string; character: Character }[] {
    return [...this.actors.values()].map((a) => ({ id: a.id, character: a.character }));
  }

  actor(id: string): Character | undefined {
    return this.actors.get(id)?.character;
  }

  /** Привести набор видимых NPC в соответствие с картой. */
  sync(mapId: string, collisions: CollisionSystem): void {
    for (const def of this.scheduler.all()) {
      const s = this.scheduler.state(def.id)!;
      const here = s.map === mapId && !s.hidden;
      const actor = this.actors.get(def.id);
      if (here && !actor) {
        const layout = this.assets.layoutFor(def.sprite);
        if (!layout) continue;
        const view = new CharacterView(this.assets, [def.sprite]);
        const c = new Character(def.id, layout, collisions, { ...this.motor, walkSpeed: def.speed }, view);
        c.motor.teleport(s.x, s.y, s.facing);
        c.face(s.facing);
        this.objectLayer.addChild(view);
        this.actors.set(def.id, { id: def.id, character: c, follower: null, stepNode: null, repathAt: 0, talking: false });
        this.scheduler.setDriven(def.id, true);
      } else if (!here && actor) {
        this.remove(def.id);
      } else if (actor) {
        actor.character.motor.collisions = collisions;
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

  setTalking(id: string, on: boolean, faceTo?: { x: number; y: number }): void {
    const a = this.actors.get(id);
    if (!a) return;
    a.talking = on;
    if (on && faceTo) {
      const m = a.character.motor;
      const dx = faceTo.x - m.x;
      const dy = faceTo.y - m.y;
      a.character.face(Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 'left' : 'right') : dy < 0 ? 'up' : 'down');
    }
  }

  fixedUpdate(dt: number, nav: NavigationSystem, mapId: string, collisions: CollisionSystem): void {
    this.time += dt;
    for (const a of [...this.actors.values()]) {
      const c = a.character;
      const step = this.scheduler.nextStep(a.id);
      c.intent = { x: 0, y: 0 };
      if (!a.talking && step && step.kind === 'walk' && step.target.map === mapId) {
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
        }
      } else if (!a.talking && !step) {
        const s = this.scheduler.state(a.id)!;
        if (s.facing !== c.facing) c.face(s.facing);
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

  render(alpha: number): void {
    for (const a of this.actors.values()) a.character.render(alpha);
  }
}
