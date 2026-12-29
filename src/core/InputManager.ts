/**
 * Ввод: клавиатура + виртуальный джойстик и кнопки на сенсорных экранах.
 * Игровой код опрашивает действия (moveVector, consume('interact')), а не клавиши,
 * поэтому раскладку можно будет переназначать в настройках.
 */
export type InputAction =
  | 'up'
  | 'down'
  | 'left'
  | 'right'
  | 'interact'
  | 'use'
  | 'menu'
  | 'walk'
  | 'build'
  | 'inventory'
  | 'journal'
  | 'map'
  | 'rotate'
  | 'debug'
  | 'debugMode'
  | 'hotbarNext'
  | 'hotbarPrev'
  | `hotbar${number}`;

export const DEFAULT_BINDINGS: Record<string, InputAction> = {
  KeyW: 'up',
  ArrowUp: 'up',
  KeyS: 'down',
  ArrowDown: 'down',
  KeyA: 'left',
  ArrowLeft: 'left',
  KeyD: 'right',
  ArrowRight: 'right',
  KeyE: 'interact',
  Enter: 'interact',
  KeyX: 'interact',
  Space: 'use',
  Escape: 'menu',
  ShiftLeft: 'walk',
  ShiftRight: 'walk',
  KeyB: 'build',
  KeyI: 'inventory',
  Tab: 'inventory',
  KeyJ: 'journal',
  KeyM: 'map',
  KeyR: 'rotate',
  F2: 'debug',
  F9: 'debugMode',
  Digit1: 'hotbar1',
  Digit2: 'hotbar2',
  Digit3: 'hotbar3',
  Digit4: 'hotbar4',
  Digit5: 'hotbar5',
  Digit6: 'hotbar6',
  Digit7: 'hotbar7',
  Digit8: 'hotbar8',
  Digit9: 'hotbar9',
  Digit0: 'hotbar10',
  Minus: 'hotbar11',
  Equal: 'hotbar12',
};

export class InputManager {
  private readonly held = new Set<InputAction>();
  private readonly fresh = new Set<InputAction>();
  private virtual = { x: 0, y: 0 };
  /** 0.7.15: геймпад — свой вектор и свои зажатые действия, чтобы не мешать клавиатуре. */
  private pad = { x: 0, y: 0 };
  private readonly padHeld = new Set<InputAction>();
  bindings: Record<string, InputAction> = { ...DEFAULT_BINDINGS };
  /** Последнее использованное устройство — для подсказок «E» или «кнопка». */
  lastDevice: 'keyboard' | 'touch' | 'gamepad' = 'keyboard';

  private readonly onKeyDown = (e: KeyboardEvent) => {
    if (isTypingTarget(e.target)) return;
    const action = this.bindings[e.code];
    if (!action) return;
    e.preventDefault();
    this.lastDevice = 'keyboard';
    // Автоповтор зажатой клавиши — не новое нажатие (иначе диалог открывался бы снова).
    if (!this.held.has(action) && !e.repeat) this.fresh.add(action);
    this.held.add(action);
  };

  private readonly onKeyUp = (e: KeyboardEvent) => {
    const action = this.bindings[e.code];
    if (action) this.held.delete(action);
  };

  private readonly onBlur = () => {
    this.held.clear();
    this.padHeld.clear();
    this.virtual = { x: 0, y: 0 };
    this.pad = { x: 0, y: 0 };
  };

  constructor(private readonly target: Window = window) {
    target.addEventListener('keydown', this.onKeyDown);
    target.addEventListener('keyup', this.onKeyUp);
    target.addEventListener('blur', this.onBlur);
  }

  isHeld(action: InputAction): boolean {
    return this.held.has(action) || this.padHeld.has(action);
  }

  /** Геймпад: стик/крестовина и кнопки (GamepadController). */
  setPadMove(x: number, y: number): void {
    this.pad = { x, y };
    if (x !== 0 || y !== 0) this.lastDevice = 'gamepad';
  }

  setPadButton(action: InputAction, down: boolean): void {
    if (down) {
      if (!this.padHeld.has(action)) this.fresh.add(action);
      this.padHeld.add(action);
      this.lastDevice = 'gamepad';
    } else this.padHeld.delete(action);
  }

  /** Было ли действие нажато в этом кадре; повторный вызов вернёт false. */
  consume(action: InputAction): boolean {
    if (!this.fresh.has(action)) return false;
    this.fresh.delete(action);
    return true;
  }

  /** Вектор движения длиной не больше 1. */
  moveVector(): { x: number; y: number } {
    let x = (this.held.has('right') ? 1 : 0) - (this.held.has('left') ? 1 : 0) + this.virtual.x + this.pad.x;
    let y = (this.held.has('down') ? 1 : 0) - (this.held.has('up') ? 1 : 0) + this.virtual.y + this.pad.y;
    const len = Math.hypot(x, y);
    if (len > 1) {
      x /= len;
      y /= len;
    }
    return { x, y };
  }

  setVirtualMove(x: number, y: number): void {
    this.virtual = { x, y };
    if (x !== 0 || y !== 0) this.lastDevice = 'touch';
  }

  /** Нажатие экранной кнопки. */
  trigger(action: InputAction): void {
    this.lastDevice = 'touch';
    this.fresh.add(action);
  }

  /** Сбросить одноразовые нажатия в конце кадра. */
  endFrame(): void {
    this.fresh.clear();
  }

  reset(): void {
    this.held.clear();
    this.fresh.clear();
    this.padHeld.clear();
    this.virtual = { x: 0, y: 0 };
    this.pad = { x: 0, y: 0 };
  }

  destroy(): void {
    this.target.removeEventListener('keydown', this.onKeyDown);
    this.target.removeEventListener('keyup', this.onKeyUp);
    this.target.removeEventListener('blur', this.onBlur);
  }
}

function isTypingTarget(target: EventTarget | null): boolean {
  if (!target || !(target as HTMLElement).tagName) return false;
  const el = target as HTMLElement;
  return el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable;
}
