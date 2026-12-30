/**
 * 0.7.17: компас задания на экране. Цель на экране — над ней покачивается метка;
 * цель за краем — у края стрелка, повёрнутая к ней, с подписью «Томас · 34».
 *
 * Рисунок — CSS-приближение до файлов ГПТ (ui.compass.arrow / ui.compass.pin, очередь Q49):
 * латунное кольцо, тёмная стрелка с тёплым отливом. Когда файлы будут, подставляются сами.
 */
import { h } from './dom';

export class CompassView {
  readonly el: HTMLElement;
  private readonly arrow: HTMLElement;
  private readonly needle: HTMLElement;
  private readonly label: HTMLElement;
  private readonly pin: HTMLElement;
  private readonly pinLabel: HTMLElement;

  constructor() {
    this.needle = h('i', { class: 'compass-needle' });
    this.label = h('span', { class: 'compass-label' });
    this.arrow = h('div', { class: 'compass-arrow', hidden: true }, h('b', { class: 'compass-ring' }, this.needle), this.label);
    this.pinLabel = h('span', { class: 'compass-label' });
    this.pin = h('div', { class: 'compass-pin', hidden: true }, h('i'), this.pinLabel);
    this.el = h('div', { class: 'compass-layer', 'aria-hidden': 'true' }, this.arrow, this.pin);
  }

  hide(): void {
    this.arrow.hidden = true;
    this.pin.hidden = true;
  }

  /**
   * sx, sy — точка цели в CSS-пикселях экрана; w, hgt — размер экрана; label — подпись.
   * near — герой почти у цели: метку не показываем, чтобы не закрывать объект.
   */
  show(sx: number, sy: number, w: number, hgt: number, label: string, near: boolean, inset: { top: number; right: number; bottom: number; left: number }): void {
    const m = 30;
    const L = inset.left + m;
    const R = w - inset.right - m;
    const T = inset.top + m;
    const B = hgt - inset.bottom - m;
    if (sx > L && sx < R && sy > T && sy < B) {
      this.arrow.hidden = true;
      this.pin.hidden = near;
      this.pin.style.transform = `translate(${Math.round(sx)}px, ${Math.round(sy)}px)`;
      this.pinLabel.textContent = label;
      return;
    }
    this.pin.hidden = true;
    this.arrow.hidden = false;
    // Луч из центра свободной области к цели — до её края.
    const cx = (L + R) / 2;
    const cy = (T + B) / 2;
    const ang = Math.atan2(sy - cy, sx - cx);
    const kx = Math.cos(ang) ? (Math.cos(ang) > 0 ? R - cx : L - cx) / Math.cos(ang) : Infinity;
    const ky = Math.sin(ang) ? (Math.sin(ang) > 0 ? B - cy : T - cy) / Math.sin(ang) : Infinity;
    const k = Math.min(kx, ky);
    const ex = cx + Math.cos(ang) * k;
    const ey = cy + Math.sin(ang) * k;
    this.arrow.style.transform = `translate(${Math.round(ex)}px, ${Math.round(ey)}px)`;
    this.needle.style.transform = `rotate(${ang + Math.PI / 2}rad)`;
    this.label.textContent = label;
    // Подпись — внутрь экрана, чтобы не уходила за край.
    this.arrow.dataset.side = ex <= L + 1 ? 'left' : ex >= R - 1 ? 'right' : ey <= T + 1 ? 'top' : 'bottom';
  }
}
