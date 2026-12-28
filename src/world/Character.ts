import type { FacingDirection, FrameLayout } from '../data/types';
import { AnimationController } from '../systems/AnimationSystem';
import type { CollisionSystem } from '../systems/CollisionSystem';
import { CharacterMotor, type MotorConfig } from './CharacterMotor';
import { CharacterStateMachine, type CharacterState } from './CharacterStateMachine';
import type { CharacterView } from './CharacterView';

/**
 * Персонаж мира: мотор + контроллер анимаций + машина состояний + (необязательно) вид.
 * Один класс для игрока и будущих NPC: отличается только источник намерений
 * (ввод игрока или ИИ/расписание).
 */
export interface ActionOptions {
  clip: string;
  facing?: FacingDirection;
  state?: CharacterState;
  /** Вызывается на событиях клипа (tool_impact, water_release, spell_release...). */
  onEvent?: (event: string) => void;
}

export class Character {
  readonly motor: CharacterMotor;
  readonly anim: AnimationController;
  readonly state = new CharacterStateMachine();
  /** Желаемое направление движения на этот шаг (длина ≤ 1). */
  intent = { x: 0, y: 0 };
  /** Последний шаг: было ли реальное перемещение. */
  lastMoved = false;
  private action: { resolve: () => void; onEvent?: (e: string) => void } | null = null;
  /** Поза, удерживаемая без движения (сидение, сон). */
  private pose: string | null = null;

  constructor(
    readonly id: string,
    layout: FrameLayout,
    collisions: CollisionSystem | null,
    motorConfig: MotorConfig,
    public view: CharacterView | null = null,
  ) {
    this.motor = new CharacterMotor(collisions, motorConfig);
    this.anim = new AnimationController(layout);
    this.anim.play('idle', 'down');
    this.anim.onEvent((event) => {
      const a = this.action;
      if (!a) return;
      if (event !== 'action_complete') a.onEvent?.(event);
      else this.completeAction();
    });
  }

  get facing(): FacingDirection {
    return this.motor.facing;
  }

  face(dir: FacingDirection): void {
    this.motor.facing = dir;
    this.anim.setDirection(dir);
  }

  /** Шаг симуляции. */
  fixedUpdate(dt: number): void {
    const rules = this.state.rules;
    const wantsMove = Math.hypot(this.intent.x, this.intent.y) > 0.01;

    if (wantsMove && rules.cancelOnMove && this.state.state !== 'autoMoving') {
      this.clearPose();
      this.state.finish();
    }

    if (wantsMove && this.state.rules.canMove) {
      const auto = this.state.state === 'autoMoving';
      if (!auto) this.state.enter('moving');
      const r = this.motor.step(this.intent, dt);
      this.lastMoved = r.moving;
      if (r.distance > 0.02) {
        const clip = this.motor.isRunning && this.anim.has('run') ? 'run' : 'walk';
        this.anim.play(clip, this.motor.facing, { keepPhase: true });
        this.anim.advanceDistance(r.distance);
      } else {
        // Упёрлись в препятствие: не «идём на месте», а стоим лицом к нему.
        this.anim.play('idle', this.motor.facing);
      }
    } else {
      this.motor.hold();
      this.lastMoved = false;
      if (this.state.state === 'moving') this.state.finish();
      if (!this.action && !this.pose) this.anim.play('idle', this.motor.facing);
    }
    this.anim.update(dt);
    // Страховка: одноразовый клип без события action_complete.
    if (this.action && this.anim.finished) this.completeAction();
  }

  /** Выполнить действие с анимацией; Promise завершается на action_complete. */
  playAction(opts: ActionOptions): Promise<boolean> {
    const state = opts.state ?? 'interacting';
    if (!this.state.rules.canAct || !this.state.canEnter(state)) return Promise.resolve(false);
    if (!this.anim.has(opts.clip)) return Promise.resolve(false);
    if (opts.facing) this.face(opts.facing);
    this.clearPose();
    this.state.enter(state);
    return new Promise<boolean>((resolve) => {
      this.action = { resolve: () => resolve(true), onEvent: opts.onEvent };
      this.anim.play(opts.clip, this.motor.facing, { restart: true });
    });
  }

  get busy(): boolean {
    return this.action !== null;
  }

  /** Удерживать позу (сидение, сон) до ручного движения или отмены. */
  holdPose(clip: string, state: CharacterState, facing: FacingDirection, onExit?: () => void): boolean {
    if (!this.state.canEnter(state)) return false;
    this.face(facing);
    this.pose = clip;
    this.state.enter(state, () => {
      this.pose = null;
      onExit?.();
    });
    this.anim.play(this.anim.has(clip) ? clip : 'idle', facing, { restart: true });
    return true;
  }

  clearPose(): void {
    this.pose = null;
  }

  get posing(): string | null {
    return this.pose;
  }

  /** Отрисовка с интерполяцией между шагами симуляции. */
  render(alpha: number): void {
    if (!this.view) return;
    const p = this.motor.interpolated(alpha);
    this.view.position.set(Math.round(p.x), Math.round(p.y));
    this.view.zIndex = p.y;
    const f = this.anim.frame;
    this.view.setFrame(f.column, f.row, this.anim.sheet);
    // Зеркало только там, где раскладка разрешает (строка «вбок» у животных).
    this.view.scale.x = f.mirror ? -1 : 1;
  }

  private completeAction(): void {
    const a = this.action;
    if (!a) return;
    this.action = null;
    if (['interacting', 'usingTool', 'casting'].includes(this.state.state)) this.state.finish();
    this.anim.play('idle', this.motor.facing);
    a.resolve();
  }
}
