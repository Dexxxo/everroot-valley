/**
 * 0.7.15: управление с геймпада (Xbox, PlayStation, Switch Pro и любые со «стандартной» раскладкой).
 *
 * В мире:  левый стик / крестовина — ходить, A — действие («E»), X — инструмент («Пробел»),
 *          B — сумка, Y — стройка, LB/RB — предмет на панели, Start — меню, Back/Select — дневник,
 *          клик левым стиком (L3) — карта, LT зажат — идти шагом, RT — повернуть в стройке.
 * В окнах и сценах: стик / крестовина — переход между кнопками, A — нажать (или «далее» в сцене),
 *          B — назад (как Escape), LB/RB — вкладки.
 *
 * Окна сделаны из DOM, поэтому в режиме окон контроллер двигает фокус по кнопкам и шлёт
 * те же события клавиатуры, на которые окна уже отвечают — новые окна работают без доработки.
 */
import type { InputAction, InputManager } from './InputManager';

const BTN = { A: 0, B: 1, X: 2, Y: 3, LB: 4, RB: 5, LT: 6, RT: 7, BACK: 8, START: 9, L3: 10, R3: 11, UP: 12, DOWN: 13, LEFT: 14, RIGHT: 15 } as const;

const WORLD: [number, InputAction][] = [
  [BTN.A, 'interact'],
  [BTN.X, 'use'],
  [BTN.B, 'inventory'],
  [BTN.Y, 'build'],
  [BTN.LB, 'hotbarPrev'],
  [BTN.RB, 'hotbarNext'],
  [BTN.START, 'menu'],
  [BTN.BACK, 'journal'],
  [BTN.L3, 'map'],
  [BTN.LT, 'walk'],
  [BTN.RT, 'rotate'],
];

const DEAD = 0.28;
const FOCUSABLE = 'button:not([disabled]):not([hidden]), input:not([disabled]), select:not([disabled]), [tabindex="0"]';
/** Окна поверх мира: если что-то из этого на экране — геймпад управляет окном. */
const OVERLAY = '.modal-layer, .vn, .menu-screen, .create-panel';

export class GamepadController {
  private prev: boolean[] = [];
  /** Кнопки, нажатые в окне: в мире их не считаем, пока не отпустят (иначе B закрывает и тут же открывает сумку). */
  private swallowed = new Set<number>();
  private raf = 0;
  private navCooldown = 0;
  private last = 0;
  /** Есть ли подключённый геймпад (для подсказок кнопок). */
  connected = false;

  constructor(private readonly input: InputManager) {
    window.addEventListener('gamepadconnected', () => {
      this.connected = true;
      document.body.classList.add('gamepad');
    });
    window.addEventListener('gamepaddisconnected', () => {
      this.connected = navigator.getGamepads?.().some((g) => !!g) ?? false;
      document.body.classList.toggle('gamepad', this.connected);
    });
    const loop = (t: number) => {
      this.poll(t);
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  }

  destroy(): void {
    cancelAnimationFrame(this.raf);
  }

  private pad(): Gamepad | null {
    for (const g of navigator.getGamepads?.() ?? []) if (g && g.connected) return g;
    return null;
  }

  private poll(t: number): void {
    const dt = this.last ? Math.min(0.1, (t - this.last) / 1000) : 0;
    this.last = t;
    const g = this.pad();
    if (!g) {
      if (this.prev.length) {
        this.prev = [];
        this.input.setPadMove(0, 0);
        for (const [, a] of WORLD) this.input.setPadButton(a, false);
      }
      return;
    }
    const pressed = g.buttons.map((b) => b.pressed || b.value > 0.5);
    const down = (i: number) => !!pressed[i];
    const edge = (i: number) => down(i) && !this.prev[i];
    let ax = g.axes[0] ?? 0;
    let ay = g.axes[1] ?? 0;
    if (Math.hypot(ax, ay) < DEAD) ax = ay = 0;
    const dx = (down(BTN.RIGHT) ? 1 : 0) - (down(BTN.LEFT) ? 1 : 0) || ax;
    const dy = (down(BTN.DOWN) ? 1 : 0) - (down(BTN.UP) ? 1 : 0) || ay;

    for (const i of [...this.swallowed]) if (!down(i)) this.swallowed.delete(i);
    if (document.querySelector(OVERLAY)) {
      // Окно: в мире ничего не держим.
      pressed.forEach((p, i) => p && this.swallowed.add(i));
      this.input.setPadMove(0, 0);
      for (const [, a] of WORLD) this.input.setPadButton(a, false);
      this.input.lastDevice = 'gamepad';
      this.navCooldown -= dt;
      if ((Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) && this.navCooldown <= 0) {
        this.moveFocus(Math.abs(dx) > Math.abs(dy) ? Math.sign(dx) : 0, Math.abs(dy) >= Math.abs(dx) ? Math.sign(dy) : 0);
        this.navCooldown = this.navCooldown < -0.05 ? 0.28 : 0.14;
      } else if (Math.abs(dx) <= 0.5 && Math.abs(dy) <= 0.5) this.navCooldown = -1;
      if (edge(BTN.A)) this.press();
      if (edge(BTN.B) || edge(BTN.START)) key('Escape');
      if (edge(BTN.LB) || edge(BTN.RB)) this.switchTab(edge(BTN.RB) ? 1 : -1);
      if (edge(BTN.Y)) key('Space');
    } else {
      this.input.setPadMove(dx, dy);
      for (const [b, a] of WORLD) this.input.setPadButton(a, down(b) && !this.swallowed.has(b));
    }
    this.prev = pressed;
  }

  /** Самое верхнее окно на экране. */
  private top(): HTMLElement | null {
    const all = [...document.querySelectorAll<HTMLElement>(OVERLAY)];
    return all[all.length - 1] ?? null;
  }

  private candidates(): HTMLElement[] {
    const root = this.top();
    if (!root) return [];
    // В сцене с выбором — только варианты ответа.
    const choices = root.querySelector('.vn-choices');
    const scope = choices && choices.childElementCount ? choices : root;
    return [...scope.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => {
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden';
    });
  }

  /** Перейти к ближайшей кнопке в направлении (dx, dy). */
  private moveFocus(dx: number, dy: number): void {
    const list = this.candidates();
    if (!list.length) return;
    const cur = document.activeElement as HTMLElement | null;
    if (!cur || !list.includes(cur)) {
      focus(list[0]);
      return;
    }
    const a = cur.getBoundingClientRect();
    const ac = { x: a.left + a.width / 2, y: a.top + a.height / 2 };
    let best: HTMLElement | null = null;
    let bestScore = Infinity;
    for (const el of list) {
      if (el === cur) continue;
      const r = el.getBoundingClientRect();
      const c = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      const vx = c.x - ac.x;
      const vy = c.y - ac.y;
      const along = vx * dx + vy * dy;
      if (along <= 4) continue;
      // Кнопки в том же ряду (или столбце) — всегда раньше остальных: «вправо» идёт по строке.
      const overlap = dx !== 0 ? Math.min(a.bottom, r.bottom) - Math.max(a.top, r.top) : Math.min(a.right, r.right) - Math.max(a.left, r.left);
      const across = Math.abs(vx * dy - vy * dx);
      const score = (overlap > 0 ? 0 : 100000) + along + across * 4;
      if (score < bestScore) {
        bestScore = score;
        best = el;
      }
    }
    if (best) focus(best);
    else if (dy !== 0) {
      // Конец списка — прокрутить окно, если есть куда.
      const scroller = cur.closest('.community-list, .shop-list, .res-card, .journal-body, .modal');
      scroller?.scrollBy({ top: dy * 120, behavior: 'smooth' });
    }
  }

  private press(): void {
    const cur = document.activeElement as HTMLElement | null;
    const list = this.candidates();
    if (cur && list.includes(cur)) {
      if (cur instanceof HTMLSelectElement) {
        // Выпадающий список: A перебирает варианты по кругу.
        cur.selectedIndex = (cur.selectedIndex + 1) % cur.options.length;
        cur.dispatchEvent(new Event('change', { bubbles: true }));
      } else if (cur instanceof HTMLInputElement && cur.type !== 'checkbox' && cur.type !== 'range') cur.focus();
      else cur.click();
      return;
    }
    // В сцене без выбора A — «далее».
    if (document.querySelector('.vn')) key('Space');
    else if (list[0]) focus(list[0]);
  }

  private switchTab(dir: number): void {
    const tabs = [...(this.top()?.querySelectorAll<HTMLElement>('.tabs button, [role="tab"]') ?? [])];
    if (!tabs.length) return;
    const i = tabs.findIndex((t) => t.classList.contains('active') || t.getAttribute('aria-selected') === 'true');
    const next = tabs[(Math.max(0, i) + dir + tabs.length) % tabs.length];
    next.click();
    focus(next);
  }
}

function focus(el: HTMLElement): void {
  el.focus({ preventScroll: false });
  el.scrollIntoView?.({ block: 'nearest' });
}

function key(code: string): void {
  const k = code === 'Space' ? ' ' : code;
  // Как настоящая клавиша: событие идёт от элемента, чтобы окна могли остановить его до мира.
  const target = (document.activeElement as HTMLElement | null) ?? document.body;
  target.dispatchEvent(new KeyboardEvent('keydown', { code, key: k, bubbles: true, cancelable: true }));
  target.dispatchEvent(new KeyboardEvent('keyup', { code, key: k, bubbles: true, cancelable: true }));
}
