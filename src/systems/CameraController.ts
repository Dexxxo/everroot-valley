/**
 * Камера: плавно следует за целью, не выходит за границы карты и всегда стоит
 * на целых пикселях мира — пиксель-арт не дрожит и не размывается.
 */
export class CameraController {
  /** Левый верхний угол видимой области в пикселях мира (дробный, для плавности). */
  x = 0;
  y = 0;
  viewWidth = 480;
  viewHeight = 270;
  /** Чем больше, тем быстрее камера догоняет цель (1/с). 0 — мгновенно. */
  smoothing = 10;

  constructor(
    public mapWidth: number,
    public mapHeight: number,
  ) {}

  setViewSize(width: number, height: number): void {
    this.viewWidth = width;
    this.viewHeight = height;
    this.clamp();
  }

  setMapSize(width: number, height: number): void {
    this.mapWidth = width;
    this.mapHeight = height;
    this.clamp();
  }

  /** Мгновенно поставить центр камеры в точку. */
  centerOn(cx: number, cy: number): void {
    this.x = cx - this.viewWidth / 2;
    this.y = cy - this.viewHeight / 2;
    this.clamp();
  }

  /** Плавно следовать за точкой. dt — секунды. */
  follow(cx: number, cy: number, dt: number): void {
    const tx = cx - this.viewWidth / 2;
    const ty = cy - this.viewHeight / 2;
    if (this.smoothing <= 0) {
      this.x = tx;
      this.y = ty;
    } else {
      const k = 1 - Math.exp(-this.smoothing * dt);
      this.x += (tx - this.x) * k;
      this.y += (ty - this.y) * k;
      if (Math.abs(tx - this.x) < 0.05) this.x = tx;
      if (Math.abs(ty - this.y) < 0.05) this.y = ty;
    }
    this.clamp();
  }

  /** Целочисленная позиция для отрисовки. */
  get renderX(): number {
    return Math.round(this.x);
  }

  get renderY(): number {
    return Math.round(this.y);
  }

  private clamp(): void {
    // Если карта меньше экрана — центрируем её.
    if (this.mapWidth <= this.viewWidth) this.x = (this.mapWidth - this.viewWidth) / 2;
    else this.x = Math.max(0, Math.min(this.mapWidth - this.viewWidth, this.x));
    if (this.mapHeight <= this.viewHeight) this.y = (this.mapHeight - this.viewHeight) / 2;
    else this.y = Math.max(0, Math.min(this.mapHeight - this.viewHeight, this.y));
  }
}

/**
 * Целочисленный масштаб пикселей: короткая сторона экрана должна вмещать примерно
 * `targetShortSide` пикселей мира (270 ≈ 17 тайлов — как в Stardew Valley при 1080p ×4).
 * Размеры передаются в физических пикселях устройства.
 */
export function computeIntegerScale(deviceWidth: number, deviceHeight: number, targetShortSide = 270, override?: number, targetLongSide = 0): number {
  if (override && override >= 1) return Math.floor(override);
  const shortSide = Math.min(deviceWidth, deviceHeight);
  const longSide = Math.max(deviceWidth, deviceHeight);
  // 0.7.14: на вытянутом телефоне короткой стороны мало — иначе по длинной видно всю карту.
  const byLong = targetLongSide > 0 ? Math.round(longSide / targetLongSide) : 0;
  return Math.max(1, Math.round(shortSide / targetShortSide), byLong);
}
