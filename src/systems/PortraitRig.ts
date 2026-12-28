/**
 * Модульные диалоговые портреты (схема everroot.portrait.v1).
 *
 * Портрет собирается из утверждённых модулей на исходном холсте (1024×1536) без масштаба,
 * поворота и отражения частей: каждый модуль рисуется 1:1 в свою целочисленную позицию.
 * Модуль — PNG-файл или кадр атласа. Какие модули видны, решает состояние:
 * поза, наряд, причёска, эмоция, аксессуары, предмет в руках.
 *
 * Разрешены только заявленные сочетания. Несовместимое или ненарисованное
 * сочетание заменяется допустимым (запасная поза, нейтральная эмоция, наряд по умолчанию),
 * и каждая замена возвращается как пробел для реестра.
 */

export type Rect = [x: number, y: number, w: number, h: number];

/** Как слой выбирает свой модуль. */
export type LayerKey = 'always' | 'outfit' | 'hair' | 'emotion' | 'accessory' | 'prop';

export interface ModuleRef {
  /** id ассета (PNG целиком). */
  asset?: string;
  /** Или кадр атласа: id атласа из atlases + имя кадра. */
  atlas?: string;
  frame?: string;
  /** Позиция левого верхнего угла на холсте, целые пиксели. */
  at: [number, number];
  /** Совместимость: модуль допустим только с этими нарядами / причёсками. */
  with?: { outfits?: string[]; hairs?: string[] };
}

export interface LayerDef {
  /** Имя слоя (body, hair_back, outfit_front, head, face, hand_front, prop…). */
  slot: string;
  by: LayerKey;
  /** Ключ (наряд, причёска, аксессуар, предмет) → модуль. Для by=always — ключ "*". */
  variants?: Record<string, ModuleRef>;
  /** Для by=emotion: атлас лиц и позиция кадра. Кадр — по имени эмоции. */
  atlas?: string;
  at?: [number, number];
  /** Взять слой другой позы целиком: "idle.head". Порядок — там, где стоит use. */
  use?: string;
}

export interface PoseDef {
  /** approved — утверждена автором; candidate — на проверке (показывается, отмечается в отчёте). */
  status: 'approved' | 'candidate';
  /** Семья поз: стоя / сидя. Жест меняет позу только внутри семьи. */
  family?: string;
  /** Поза, которая показывается, если в этой нет нужного наряда, причёски или эмоции. */
  fallback?: string;
  /** Порядок рисования снизу вверх. */
  layers: LayerDef[];
  desc?: string;
}

export interface AtlasDef {
  asset: string;
  /** Кадры эмоций: имя → прямоугольник в атласе. */
  frames: Record<string, Rect>;
  /** Закрытые глаза для эмоции (или "*" — для всех). Без кадра моргания нет. */
  blink?: Record<string, Rect>;
  /** Варианты рта для речи (2–3 кадра на эмоцию). Без кадров рот не двигается. */
  talk?: Record<string, Rect[]>;
}

export interface PortraitIdle {
  /** Дыхание: весь портрет вверх-вниз на px экранных пикселей за ms (0 — выключено). */
  breathPx?: number;
  breathMs?: number;
  /** Пауза между морганиями (случайно в диапазоне) и длительность моргания. */
  blinkEveryMs?: [number, number];
  blinkMs?: number;
  /** Смена кадра рта при речи. */
  talkFrameMs?: number;
}

export interface PortraitRigData {
  schema: 'everroot.portrait.v1';
  id: string;
  /** id жителя из cast.json. */
  character: string;
  version: number;
  canvas: [number, number];
  /** Общая точка привязки всех слоёв: низ по центру. */
  anchor: [number, number];
  defaults: { pose: string; outfit: string; hair: string; emotion: string };
  /** Старые имена поз из сценариев (cast.json: default, seated…) → поза портрета. */
  poseAliases?: Record<string, string>;
  /** Особая эмоция сюжета → уже нарисованная, если отдельный кадр не нужен. Рисунок не дублируем. */
  emotionAliases?: Record<string, string>;
  poses: Record<string, PoseDef>;
  atlases: Record<string, AtlasDef>;
  /**
   * Эмоция, нарисованная вместе с телом (Томас «задумался» — рука у подбородка): в позе по
   * умолчанию эта эмоция показывается в своей позе. В другой позе — только лицо.
   */
  emotionPoses?: Record<string, string>;
  /** Жест тела в мире → поза портрета (общий смысловой id события). */
  gesturePoses?: Record<string, string>;
  /** Переход между позами через нарисованные промежуточные позы: "idle>hand_on_hip" → ["idle_hip_mid"]. */
  transitions?: Record<string, { via: string[]; frameMs: number }>;
  idle?: PortraitIdle;
  /** Наряды, причёски, аксессуары — подписи для отладки и отчётов. */
  outfits?: Record<string, string>;
  hairs?: Record<string, string>;
  accessories?: Record<string, string>;
}

export interface PortraitState {
  pose: string;
  emotion: string;
  outfit: string;
  hair: string;
  accessories: string[];
  prop: string | null;
}

/** Один модуль для рисования: откуда (источник) и куда (холст), всё 1:1. */
export interface DrawOp {
  slot: string;
  asset: string;
  sx: number;
  sy: number;
  w: number;
  h: number;
  dx: number;
  dy: number;
}

export interface PortraitGap {
  kind: 'pose' | 'portrait' | 'outfit' | 'hair' | 'accessory' | 'prop';
  wanted: string;
  shown: string;
}

export interface ResolvedPortrait {
  state: PortraitState;
  ops: DrawOp[];
  /** Где лицо (для моргания и рта): прямоугольник на холсте и атлас. */
  face?: { rect: Rect; atlas: string; emotion: string; slot: string };
  status: 'approved' | 'candidate';
  gaps: PortraitGap[];
}

/** Размеры файлов модулей — из манифеста ассетов. */
export type AssetSize = (asset: string) => [number, number] | undefined;

export class PortraitRig {
  constructor(readonly data: PortraitRigData) {}

  get character(): string {
    return this.data.character;
  }

  defaultState(): PortraitState {
    const d = this.data.defaults;
    return { pose: d.pose, emotion: d.emotion, outfit: d.outfit, hair: d.hair, accessories: [], prop: null };
  }

  /** Имя позы из сценария (default, seated, hand_on_hip) → поза портрета или undefined. */
  poseId(name: string | undefined): string | undefined {
    if (!name) return undefined;
    const p = this.data.poseAliases?.[name] ?? name;
    return this.data.poses[p] ? p : undefined;
  }

  family(pose: string): string {
    return this.data.poses[pose]?.family ?? 'stand';
  }

  /** Поза портрета для жеста тела (или undefined — жест позу не задаёт). */
  gesturePose(gesture: string): string | undefined {
    const p = this.data.gesturePoses?.[gesture];
    return p && this.data.poses[p] ? p : undefined;
  }

  /** Все ассеты позы (с учётом use). */
  assetsOf(pose: string, state?: Partial<PortraitState>): string[] {
    const out = new Set<string>();
    for (const layer of this.layersOf(pose)) {
      if (layer.by === 'emotion' && layer.atlas) out.add(this.data.atlases[layer.atlas]?.asset ?? layer.atlas);
      for (const [key, v] of Object.entries(layer.variants ?? {})) {
        if (state && layer.by === 'outfit' && state.outfit && key !== state.outfit) continue;
        if (state && layer.by === 'hair' && state.hair && key !== state.hair) continue;
        if (v.asset) out.add(v.asset);
        if (v.atlas) out.add(this.data.atlases[v.atlas]?.asset ?? v.atlas);
      }
    }
    return [...out];
  }

  /** Слои позы, ссылки use раскрыты. */
  layersOf(pose: string): LayerDef[] {
    const def = this.data.poses[pose];
    if (!def) return [];
    return def.layers.map((l) => {
      if (!l.use) return l;
      const [p, slot] = l.use.split('.');
      const src = this.data.poses[p]?.layers.find((x) => x.slot === slot && !x.use);
      return src ? { ...src, slot: l.slot || src.slot } : l;
    });
  }

  private hasKey(pose: string, by: LayerKey, key: string): boolean {
    const layers = this.layersOf(pose).filter((l) => l.by === by);
    if (!layers.length) return true;
    return layers.some((l) => l.variants?.[key]);
  }

  private faceFrame(pose: string, emotion: string): string | undefined {
    const layer = this.layersOf(pose).find((l) => l.by === 'emotion');
    if (!layer?.atlas) return undefined;
    const frames = this.data.atlases[layer.atlas]?.frames ?? {};
    if (frames[emotion]) return emotion;
    const alias = this.data.emotionAliases?.[emotion];
    if (alias && frames[alias]) return alias;
    return undefined;
  }

  /**
   * Состояние → модули для рисования. Порядок поиска позы: запрошенная → её запасные →
   * поза по умолчанию. Поза подходит, если в ней есть наряд и причёска. Эмоция: кадр →
   * её замена из emotionAliases → neutral. Каждая замена записывается в gaps.
   */
  resolve(want: Partial<PortraitState>, size: AssetSize): ResolvedPortrait {
    const base = this.defaultState();
    const gaps: PortraitGap[] = [];
    const s: PortraitState = {
      pose: this.poseId(want.pose) ?? base.pose,
      emotion: want.emotion ?? base.emotion,
      outfit: want.outfit ?? base.outfit,
      hair: want.hair ?? base.hair,
      accessories: want.accessories ?? [],
      prop: want.prop ?? null,
    };
    if (want.pose && !this.poseId(want.pose)) gaps.push({ kind: 'pose', wanted: want.pose, shown: s.pose });
    const ep = this.data.emotionPoses?.[s.emotion];
    if (ep && s.pose === base.pose && this.data.poses[ep]) s.pose = ep;

    // Поза: запрошенная → запасные → по умолчанию, пока наряд и причёска не найдутся.
    const chain: string[] = [];
    for (let p: string | undefined = s.pose; p && !chain.includes(p); p = this.data.poses[p]?.fallback) chain.push(p);
    if (!chain.includes(base.pose)) chain.push(base.pose);
    let pose = chain.find((p) => this.hasKey(p, 'outfit', s.outfit) && this.hasKey(p, 'hair', s.hair));
    if (!pose) {
      pose = chain.find((p) => this.hasKey(p, 'outfit', s.outfit)) ?? base.pose;
      if (!this.hasKey(pose, 'hair', s.hair)) {
        gaps.push({ kind: 'hair', wanted: `${pose}.${s.hair}`, shown: `${pose}.${base.hair}` });
        s.hair = base.hair;
      }
    }
    if (!this.hasKey(pose, 'outfit', s.outfit)) {
      gaps.push({ kind: 'outfit', wanted: `${pose}.${s.outfit}`, shown: `${pose}.${base.outfit}` });
      s.outfit = base.outfit;
    }
    if (pose !== s.pose) gaps.push({ kind: 'pose', wanted: `${s.pose}.${s.outfit}`, shown: pose });
    s.pose = pose;

    let frame = this.faceFrame(pose, s.emotion);
    if (!frame) {
      gaps.push({ kind: 'portrait', wanted: `${pose}.${s.emotion}`, shown: `${pose}.neutral` });
      frame = this.faceFrame(pose, 'neutral');
    }

    const ops: DrawOp[] = [];
    let face: ResolvedPortrait['face'];
    for (const layer of this.layersOf(pose)) {
      if (layer.by === 'emotion') {
        const atlas = layer.atlas ? this.data.atlases[layer.atlas] : undefined;
        const r = frame && atlas?.frames[frame];
        if (!atlas || !r || !layer.at) continue;
        ops.push({ slot: layer.slot, asset: atlas.asset, sx: r[0], sy: r[1], w: r[2], h: r[3], dx: layer.at[0], dy: layer.at[1] });
        face = { rect: [layer.at[0], layer.at[1], r[2], r[3]], atlas: layer.atlas!, emotion: frame!, slot: layer.slot };
        continue;
      }
      const keys =
        layer.by === 'always' ? ['*'] :
        layer.by === 'outfit' ? [s.outfit] :
        layer.by === 'hair' ? [s.hair] :
        layer.by === 'accessory' ? s.accessories :
        s.prop ? [s.prop] : [];
      for (const key of keys) {
        const v = layer.variants?.[key];
        if (!v) {
          if (layer.by === 'accessory' || layer.by === 'prop') gaps.push({ kind: layer.by, wanted: `${pose}.${key}`, shown: '—' });
          continue;
        }
        if ((v.with?.outfits && !v.with.outfits.includes(s.outfit)) || (v.with?.hairs && !v.with.hairs.includes(s.hair))) {
          gaps.push({ kind: layer.by === 'prop' ? 'prop' : 'accessory', wanted: `${pose}.${key}+${s.outfit}/${s.hair}`, shown: '— (несовместимо)' });
          continue;
        }
        const op = this.moduleOp(layer.slot, v, size);
        if (op) ops.push(op);
      }
    }
    // Аксессуары и предметы, которых нет в позе вовсе, тоже пробел.
    for (const a of s.accessories) {
      if (!this.layersOf(pose).some((l) => l.by === 'accessory' && l.variants?.[a])) {
        if (!gaps.some((g) => g.wanted.startsWith(`${pose}.${a}`))) gaps.push({ kind: 'accessory', wanted: `${pose}.${a}`, shown: '—' });
      }
    }
    if (s.prop && !this.layersOf(pose).some((l) => l.by === 'prop' && l.variants?.[s.prop!])) {
      if (!gaps.some((g) => g.kind === 'prop')) gaps.push({ kind: 'prop', wanted: `${pose}.${s.prop}`, shown: '—' });
    }
    return { state: s, ops, face, status: this.data.poses[pose].status, gaps };
  }

  private moduleOp(slot: string, v: ModuleRef, size: AssetSize): DrawOp | undefined {
    if (v.atlas && v.frame) {
      const atlas = this.data.atlases[v.atlas];
      const r = atlas?.frames[v.frame];
      if (!atlas || !r) return undefined;
      return { slot, asset: atlas.asset, sx: r[0], sy: r[1], w: r[2], h: r[3], dx: v.at[0], dy: v.at[1] };
    }
    if (!v.asset) return undefined;
    const wh = size(v.asset);
    if (!wh) return undefined;
    return { slot, asset: v.asset, sx: 0, sy: 0, w: wh[0], h: wh[1], dx: v.at[0], dy: v.at[1] };
  }

  /** Кадр моргания или рта для текущего лица (undefined — не нарисован). */
  blinkFrame(face: ResolvedPortrait['face']): Rect | undefined {
    if (!face) return undefined;
    const b = this.data.atlases[face.atlas]?.blink;
    return b?.[face.emotion] ?? b?.['*'];
  }

  talkFrames(face: ResolvedPortrait['face']): Rect[] {
    if (!face) return [];
    return this.data.atlases[face.atlas]?.talk?.[face.emotion] ?? [];
  }

  /** Промежуточные позы между двумя (нарисованные), если есть. */
  transition(from: string, to: string): { via: string[]; frameMs: number } | undefined {
    return this.data.transitions?.[`${from}>${to}`];
  }

  /** Проверка манифеста без загрузки картинок: ошибки для валидатора. */
  static check(data: PortraitRigData, size: AssetSize): string[] {
    const errs: string[] = [];
    const rig = new PortraitRig(data);
    const [cw, ch] = data.canvas;
    if (data.schema !== 'everroot.portrait.v1') errs.push(`${data.id}: схема ${data.schema}`);
    if (!data.poses[data.defaults.pose]) errs.push(`${data.id}: нет позы по умолчанию ${data.defaults.pose}`);
    for (const [aid, a] of Object.entries(data.atlases)) {
      const wh = size(a.asset);
      if (!wh) {
        errs.push(`${data.id}: атлас ${aid} — нет ассета ${a.asset}`);
        continue;
      }
      const all: [string, Rect][] = [
        ...Object.entries(a.frames),
        ...Object.entries(a.blink ?? {}).map(([k, r]) => [`blink.${k}`, r] as [string, Rect]),
        ...Object.entries(a.talk ?? {}).flatMap(([k, rs]) => rs.map((r, i) => [`talk.${k}.${i}`, r] as [string, Rect])),
      ];
      const size0 = Object.values(a.frames)[0];
      for (const [k, r] of all) {
        if (r[0] < 0 || r[1] < 0 || r[0] + r[2] > wh[0] || r[1] + r[3] > wh[1]) errs.push(`${data.id}: кадр ${aid}.${k} за пределами атласа`);
        if (size0 && (r[2] !== size0[2] || r[3] !== size0[3])) errs.push(`${data.id}: кадр ${aid}.${k} другого размера — лица не совпадут`);
      }
    }
    for (const [pid, p] of Object.entries(data.poses)) {
      if (p.fallback && !data.poses[p.fallback]) errs.push(`${data.id}: поза ${pid} — запасная ${p.fallback} не найдена`);
      for (const l of p.layers) {
        if (l.use) {
          const [up, us] = l.use.split('.');
          if (!data.poses[up]?.layers.some((x) => x.slot === us && !x.use)) errs.push(`${data.id}: ${pid}.${l.slot} — use ${l.use} не найден`);
        }
      }
      for (const l of rig.layersOf(pid)) {
        if (l.by === 'emotion') {
          if (!l.atlas || !data.atlases[l.atlas]) errs.push(`${data.id}: ${pid}.${l.slot} — нет атласа лиц`);
          const fr = l.atlas ? Object.values(data.atlases[l.atlas]?.frames ?? {})[0] : undefined;
          if (fr && l.at && (l.at[0] + fr[2] > cw || l.at[1] + fr[3] > ch)) errs.push(`${data.id}: ${pid}.${l.slot} за холстом`);
          continue;
        }
        for (const [k, v] of Object.entries(l.variants ?? {})) {
          if (!Number.isInteger(v.at[0]) || !Number.isInteger(v.at[1])) errs.push(`${data.id}: ${pid}.${l.slot}.${k} — позиция не целая`);
          const op = rig.moduleOp(l.slot, v, size);
          if (!op) {
            errs.push(`${data.id}: ${pid}.${l.slot}.${k} — нет модуля ${v.asset ?? `${v.atlas}.${v.frame}`}`);
            continue;
          }
          if (op.dx < 0 || op.dy < 0 || op.dx + op.w > cw || op.dy + op.h > ch) errs.push(`${data.id}: ${pid}.${l.slot}.${k} за пределами холста ${cw}×${ch}`);
          for (const o of v.with?.outfits ?? []) if (!data.outfits?.[o]) errs.push(`${data.id}: ${pid}.${l.slot}.${k} — неизвестный наряд ${o}`);
        }
      }
      if (!rig.layersOf(pid).some((l) => l.by === 'emotion')) errs.push(`${data.id}: поза ${pid} без слоя лица`);
    }
    for (const [e, p] of Object.entries(data.emotionPoses ?? {})) if (!data.poses[p]) errs.push(`${data.id}: эмоция ${e} → неизвестная поза ${p}`);
    for (const [g, p] of Object.entries(data.gesturePoses ?? {})) if (!data.poses[p]) errs.push(`${data.id}: жест ${g} → неизвестная поза ${p}`);
    for (const [a, p] of Object.entries(data.poseAliases ?? {})) if (!data.poses[p]) errs.push(`${data.id}: имя позы ${a} → неизвестная поза ${p}`);
    for (const [k, t] of Object.entries(data.transitions ?? {})) {
      for (const v of t.via) if (!data.poses[v]) errs.push(`${data.id}: переход ${k} через неизвестную позу ${v}`);
    }
    return errs;
  }
}
