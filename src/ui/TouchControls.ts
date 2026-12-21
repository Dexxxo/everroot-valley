import type { InputAction, InputManager } from '../core/InputManager';
import { t } from '../core/i18n';
import { h } from './dom';

/**
 * Сенсорное управление: виртуальный джойстик (слева) и кнопки (справа).
 * Мультитач — каждое касание отслеживается по pointerId; отмена касания (pointercancel)
 * корректно сбрасывает джойстик.
 */
export class TouchControls {
  readonly el: HTMLElement;
  private readonly knob: HTMLElement;
  private readonly stick: HTMLElement;
  private stickPointer: number | null = null;
  private readonly radius = 52;

  constructor(
    private readonly input: InputManager,
    buttons: { action: InputAction; label: string; big?: boolean }[] = [
      { action: 'menu', label: t('touch.menu') },
      { action: 'interact', label: t('touch.action'), big: true },
    ],
  ) {
    this.knob = h('div', { class: 'knob' });
    this.stick = h('div', { class: 'joystick', 'aria-hidden': 'true' }, this.knob);
    const btns = buttons.map((b) => this.button(b.action, b.label, b.big));
    this.el = h('div', { class: 'touch-controls' }, this.stick, h('div', { class: 'touch-buttons' }, ...btns));

    this.stick.addEventListener('pointerdown', (e) => {
      if (this.stickPointer !== null) return;
      this.stickPointer = e.pointerId;
      this.stick.setPointerCapture(e.pointerId);
      this.updateStick(e);
    });
    this.stick.addEventListener('pointermove', (e) => {
      if (e.pointerId === this.stickPointer) this.updateStick(e);
    });
    const end = (e: PointerEvent) => {
      if (e.pointerId !== this.stickPointer) return;
      this.stickPointer = null;
      this.knob.style.transform = '';
      this.input.setVirtualMove(0, 0);
    };
    this.stick.addEventListener('pointerup', end);
    this.stick.addEventListener('pointercancel', end);
    this.stick.addEventListener('lostpointercapture', end);
  }

  private updateStick(e: PointerEvent): void {
    const r = this.stick.getBoundingClientRect();
    let dx = e.clientX - (r.left + r.width / 2);
    let dy = e.clientY - (r.top + r.height / 2);
    const len = Math.hypot(dx, dy);
    if (len > this.radius) {
      dx = (dx / len) * this.radius;
      dy = (dy / len) * this.radius;
    }
    this.knob.style.transform = `translate(${dx}px, ${dy}px)`;
    // Небольшая мёртвая зона, дальше — плавная сила наклона.
    const mag = Math.min(1, Math.hypot(dx, dy) / this.radius);
    if (mag < 0.18) this.input.setVirtualMove(0, 0);
    else this.input.setVirtualMove(dx / this.radius, dy / this.radius);
  }

  private button(action: InputAction, label: string, big?: boolean): HTMLElement {
    const btn = h('button', { class: `touch-btn${big ? ' big' : ''}`, type: 'button', text: label, 'data-action': action });
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      btn.classList.add('pressed');
      this.input.trigger(action);
    });
    const up = () => btn.classList.remove('pressed');
    btn.addEventListener('pointerup', up);
    btn.addEventListener('pointercancel', up);
    btn.addEventListener('pointerleave', up);
    return btn;
  }

  destroy(): void {
    this.input.setVirtualMove(0, 0);
    this.el.remove();
  }
}
