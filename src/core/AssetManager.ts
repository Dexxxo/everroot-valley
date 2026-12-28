import { ImageSource, Rectangle, Texture } from 'pixi.js';
import type { AssetEntry, AssetManifest, FrameLayout } from '../data/types';
import { paintPlaceholder, type Painter } from './PlaceholderFactory';

/**
 * Загрузка графики по манифесту (public/data/assets.json).
 *
 * Код обращается к ассетам только по постоянному id, никогда по пути файла.
 * Если файла нет или он не загрузился — подставляется техническая заглушка,
 * а id попадает в список отсутствующих (виден в отладочной панели по F2).
 * Чтобы заменить заглушку, достаточно положить файл по пути из манифеста:
 * код и данные менять не нужно.
 */
export type AssetStatus = 'final' | 'placeholder';

interface LoadedAsset {
  entry: AssetEntry;
  status: AssetStatus;
  texture: Texture;
  /** Источник для DOM (<img>, CSS): blob-URL файла или data-URL заглушки (создаётся лениво). */
  url?: string;
  canvas?: HTMLCanvasElement;
  frames?: Texture[];
}

export class AssetManager {
  private readonly entries = new Map<string, AssetEntry>();
  private readonly layouts = new Map<string, FrameLayout>();
  private readonly loaded = new Map<string, LoadedAsset>();
  private readonly pending = new Map<string, Promise<LoadedAsset>>();
  private readonly painters = new Map<string, Painter>();
  private readonly listeners = new Set<() => void>();

  constructor(private readonly baseUrl: string) {}

  async init(manifestPath = 'data/assets.json'): Promise<void> {
    const res = await fetch(this.baseUrl + manifestPath);
    if (!res.ok) throw new Error(`Не удалось загрузить манифест ассетов: ${res.status}`);
    this.applyManifest((await res.json()) as AssetManifest);
  }

  applyManifest(manifest: AssetManifest): void {
    for (const layout of manifest.layouts) this.layouts.set(layout.id, layout);
    for (const entry of manifest.assets) {
      if (this.entries.has(entry.id)) throw new Error(`Повторный id ассета: ${entry.id}`);
      this.entries.set(entry.id, entry);
    }
  }

  entry(id: string): AssetEntry {
    const e = this.entries.get(id);
    if (!e) throw new Error(`Ассет не описан в манифесте: ${id}`);
    return e;
  }

  has(id: string): boolean {
    return this.entries.has(id);
  }

  layout(id: string): FrameLayout {
    const l = this.layouts.get(id);
    if (!l) throw new Error(`Неизвестная раскладка кадров: ${id}`);
    return l;
  }

  layoutFor(assetId: string): FrameLayout | undefined {
    const e = this.entry(assetId);
    return e.layout ? this.layouts.get(e.layout) : undefined;
  }

  /** Своя отрисовка заглушки (например, тайлсет по цветам из данных карты). */
  setPlaceholderPainter(id: string, painter: Painter): void {
    this.painters.set(id, painter);
  }

  onChange(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  /** Загрузить набор ассетов. onProgress получает долю 0..1. */
  async load(ids: string[], onProgress?: (p: number) => void): Promise<void> {
    const unique = [...new Set(ids)];
    let done = 0;
    await Promise.all(
      unique.map(async (id) => {
        await this.loadOne(id);
        onProgress?.(++done / unique.length);
      }),
    );
    this.listeners.forEach((fn) => fn());
  }

  /** Все ассеты категории (или с префиксом id). */
  idsWhere(predicate: (e: AssetEntry) => boolean): string[] {
    return [...this.entries.values()].filter(predicate).map((e) => e.id);
  }

  texture(id: string): Texture {
    return this.require(id).texture;
  }

  /** Кадры ленты/листа слева направо, сверху вниз. */
  frames(id: string): Texture[] {
    const asset = this.require(id);
    if (asset.frames) return asset.frames;
    const e = asset.entry;
    const src = asset.texture.source;
    // Заглушки крупных иллюстраций могут быть уменьшены — масштабируем рамки кадров.
    const sx = src.width / e.width;
    const sy = src.height / e.height;
    const cols = Math.max(1, Math.floor(e.width / e.frameWidth));
    const frames: Texture[] = [];
    for (let i = 0; i < e.frames; i++) {
      const x = (i % cols) * e.frameWidth;
      const y = Math.floor(i / cols) * e.frameHeight;
      frames.push(new Texture({ source: src, frame: new Rectangle(x * sx, y * sy, e.frameWidth * sx, e.frameHeight * sy) }));
    }
    asset.frames = frames;
    return frames;
  }

  /** Кадр листа по строке и столбцу (для раскладок вроде humanoid_16x32). */
  frameAt(id: string, column: number, row: number): Texture {
    const e = this.entry(id);
    const cols = Math.max(1, Math.floor(e.width / e.frameWidth));
    return this.frames(id)[row * cols + column] ?? Texture.EMPTY;
  }

  /** URL для DOM-интерфейса (портреты, фоны сцен, рамки панелей). */
  url(id: string): string {
    const asset = this.require(id);
    if (!asset.url && asset.canvas) asset.url = asset.canvas.toDataURL('image/png');
    return asset.url ?? '';
  }

  status(id: string): AssetStatus | undefined {
    return this.loaded.get(id)?.status;
  }

  isFinal(id: string): boolean {
    return this.status(id) === 'final';
  }

  /** Отсутствующие ассеты среди загруженных — для отладочной панели. */
  missing(): AssetEntry[] {
    return [...this.loaded.values()].filter((a) => a.status === 'placeholder').map((a) => a.entry);
  }

  get loadedCount(): number {
    return this.loaded.size;
  }

  private require(id: string): LoadedAsset {
    const asset = this.loaded.get(id);
    if (asset) return asset;
    // Ассет не был загружен заранее — синхронно создаём заглушку, чтобы игра не падала.
    console.warn(`[AssetManager] ассет ${id} запрошен до загрузки — используется заглушка`);
    return this.makePlaceholder(this.entry(id));
  }

  private loadOne(id: string): Promise<LoadedAsset> {
    const ready = this.loaded.get(id);
    if (ready) return Promise.resolve(ready);
    let p = this.pending.get(id);
    if (!p) {
      p = this.fetchAsset(this.entry(id)).finally(() => this.pending.delete(id));
      this.pending.set(id, p);
    }
    return p;
  }

  /**
   * Крупные рисованные картинки (портреты, кадры сцен) показываются только в DOM (<img>, CSS).
   * Для них не распаковываем ImageBitmap и не создаём текстуру: браузер сам декодирует картинку,
   * пока она на экране. Это ≈ 6 МБ памяти на каждый портрет 1024×1536.
   */
  static isDomOnly(entry: AssetEntry): boolean {
    return entry.filter === 'linear' && entry.width >= 512 && ['portraits', 'emotions', 'cutscenes'].includes(entry.category);
  }

  isLoaded(id: string): boolean {
    return this.loaded.has(id);
  }

  /**
   * Освободить память: текстура уничтожается, blob-URL отзывается. Следующий load загрузит заново.
   * Вызывать только для ассетов, которые больше нигде не показаны (VNPresenter — после сцены).
   */
  release(ids: string[]): number {
    let n = 0;
    for (const id of ids) {
      const a = this.loaded.get(id);
      if (!a) continue;
      if (a.url?.startsWith('blob:')) URL.revokeObjectURL(a.url);
      a.frames?.forEach((f) => f.destroy(false));
      if (a.texture !== Texture.EMPTY) a.texture.destroy(true);
      this.loaded.delete(id);
      n++;
    }
    return n;
  }

  /**
   * Запечь стопку слоёв одного размера в одну текстуру (MODULAR_ART_MASTER_PLAN.md §0.7).
   * Возвращает id нового ассета («bake:…»), с той же раскладкой и кадрами, что у первого слоя.
   * Одинаковые стопки запекаются один раз.
   */
  bakeStack(ids: string[]): string {
    const key = `bake:${ids.join('+')}`;
    if (this.loaded.has(key)) return key;
    const base = this.entry(ids[0]);
    const canvas = document.createElement('canvas');
    canvas.width = base.width;
    canvas.height = base.height;
    const g = canvas.getContext('2d')!;
    g.imageSmoothingEnabled = false;
    for (const id of ids) {
      const src = this.require(id).texture.source;
      const res = (src as { resource?: CanvasImageSource }).resource;
      if (res) g.drawImage(res, 0, 0, base.width, base.height);
    }
    const entry: AssetEntry = { ...base, id: key, path: '', purpose: `Запечённая стопка: ${ids.join(', ')}`, placeholder: undefined };
    if (!this.entries.has(key)) this.entries.set(key, entry);
    const source = new ImageSource({ resource: canvas, scaleMode: 'nearest' });
    const anyStub = ids.some((id) => this.status(id) === 'placeholder');
    this.loaded.set(key, { entry, status: anyStub ? 'placeholder' : 'final', texture: new Texture({ source }), canvas });
    return key;
  }

  /** Сколько загружено и оценка распакованной памяти текстур (МБ) — для замеров. */
  memoryStats(): { loaded: number; textureMB: number; domOnly: number } {
    let bytes = 0;
    let dom = 0;
    for (const a of this.loaded.values()) {
      if (a.texture === Texture.EMPTY) dom++;
      else bytes += a.entry.width * a.entry.height * 4;
    }
    return { loaded: this.loaded.size, textureMB: Math.round((bytes / 2 ** 20) * 10) / 10, domOnly: dom };
  }

  private async fetchAsset(entry: AssetEntry): Promise<LoadedAsset> {
    try {
      const res = await fetch(this.baseUrl + entry.path);
      const type = res.headers.get('content-type') ?? '';
      if (!res.ok || !type.startsWith('image/')) throw new Error(`нет файла (${res.status})`);
      const blob = await res.blob();
      if (AssetManager.isDomOnly(entry)) {
        const asset: LoadedAsset = { entry, status: 'final', texture: Texture.EMPTY, url: URL.createObjectURL(blob) };
        this.loaded.set(entry.id, asset);
        return asset;
      }
      const bitmap = await createImageBitmap(blob);
      if (bitmap.width !== entry.width || bitmap.height !== entry.height) {
        console.warn(
          `[AssetManager] ${entry.id}: размер ${bitmap.width}×${bitmap.height}, в манифесте ${entry.width}×${entry.height}`,
        );
      }
      const source = new ImageSource({ resource: bitmap, scaleMode: entry.filter === 'nearest' ? 'nearest' : 'linear' });
      const asset: LoadedAsset = { entry, status: 'final', texture: new Texture({ source }), url: URL.createObjectURL(blob) };
      this.loaded.set(entry.id, asset);
      return asset;
    } catch {
      return this.makePlaceholder(entry);
    }
  }

  private makePlaceholder(entry: AssetEntry): LoadedAsset {
    const layout = entry.layout ? this.layouts.get(entry.layout) : undefined;
    const canvas = paintPlaceholder(entry, layout, this.painters.get(entry.id));
    const source = new ImageSource({ resource: canvas, scaleMode: entry.filter === 'nearest' ? 'nearest' : 'linear' });
    const asset: LoadedAsset = { entry, status: 'placeholder', texture: new Texture({ source }), canvas };
    this.loaded.set(entry.id, asset);
    return asset;
  }
}
