import type { WorldState } from '../core/WorldState';
import type {
  Condition,
  Effect,
  Emotion,
  ScriptDefinition,
  ScriptStep,
  SlotPosition,
  Transition,
} from '../data/types';
import type { MemorySystem } from './MemorySystem';
import type { ActOptions } from './SceneDirection';
import { PLAYER_ID, type RelationshipSystem } from './RelationshipSystem';
import type { ReputationSystem } from './ReputationSystem';

/**
 * Движок сюжетных сцен и диалогов (визуальная новелла).
 * Сценарии — данные (public/data/cutscenes/*.json, public/data/dialogues/*.json),
 * движок — интерпретатор шагов. Отображение делегируется ScriptPresenter, поэтому один
 * и тот же сценарий можно показать в полноэкранной сцене, в окне диалога поверх мира
 * или прогнать в тестах без графики.
 */

export interface ScriptContext {
  world: WorldState;
  relationships: RelationshipSystem;
  memory: MemorySystem;
  reputation: ReputationSystem;
  /** Переменные для условий и подстановок: player.name, player.farmName, calendar.season... */
  vars: Record<string, unknown>;
  /** Сквозной номер дня (для памяти и отношений). */
  today: number;
  /** Игровые действия из эффектов: sleep, giveItem, teleport... */
  onAction?: (action: string, args: Record<string, unknown>) => void | Promise<void>;
  /**
   * Универсальные обработчики условий и эффектов, которые добавляют системы
   * (социальная симуляция и т. п.). undefined / false — «не моё».
   */
  extension?: ScriptExtension;
}

export interface ScriptExtension {
  condition(c: Record<string, unknown>, ctx: ScriptContext): boolean | undefined;
  effect(e: Record<string, unknown>, ctx: ScriptContext): boolean | Promise<boolean>;
  /** Эмоция портрета по настроению персонажа (для emotion: "mood"). */
  moodEmotion?(character: string): string;
}

/**
 * Эмоция шага сценария: "mood" — по текущему настроению персонажа, "{npc.reaction.emotion}" —
 * из переменных. Пустая строка или неизвестное значение превращаются в neutral в презентере.
 */
export function resolveEmotion(emotion: string | undefined, character: string, ctx: ScriptContext): Emotion | undefined {
  if (!emotion) return undefined;
  if (emotion === 'mood') return (ctx.extension?.moodEmotion?.(character) ?? 'neutral') as Emotion;
  if (emotion.includes('{')) {
    const v = interpolate(emotion, ctx.vars);
    return (v.includes('{') || !v ? 'neutral' : v) as Emotion;
  }
  return emotion as Emotion;
}

export interface ChoiceView {
  index: number;
  text: string;
}

export interface ScriptPresenter {
  begin(script: ScriptDefinition): Promise<void> | void;
  end(script: ScriptDefinition): Promise<void> | void;
  background(asset: string, transition: Transition, duration: number): Promise<void> | void;
  illustration(asset: string | null, transition: Transition, duration: number): Promise<void> | void;
  show(character: string, slot: SlotPosition, emotion: Emotion, outfit: string | undefined, transition: Transition): Promise<void> | void;
  hide(character: string, transition: Transition): Promise<void> | void;
  emotion(character: string, emotion: Emotion): Promise<void> | void;
  outfit(character: string, outfit: string): Promise<void> | void;
  /** Показать реплику и дождаться, пока игрок её пролистает. speaker = null — рассказчик. */
  say(speaker: string | null, text: string): Promise<void>;
  choice(prompt: string | undefined, options: ChoiceView[]): Promise<number>;
  music(asset: string | null, fade: number): Promise<void> | void;
  sfx(asset: string): Promise<void> | void;
  wait(ms: number): Promise<void>;
  fade(to: 'black' | 'clear' | 'white', duration: number): Promise<void> | void;
  // Режиссура (необязательно: презентер без мира их пропускает).
  act?(character: string, opts: ActOptions): Promise<void>;
  look?(character: string, at: string | undefined, facing: string | undefined): void;
  pose?(character: string, pose: string): Promise<void> | void;
  prop?(id: string, state: string | null): void;
}

export interface ScriptResult {
  scriptId: string;
  /** Выбранные варианты: индекс шага -> индекс варианта в исходном списке. */
  choices: Record<number, number>;
  stepsExecuted: number;
}

const MAX_STEPS = 10_000;

export class ScriptLibrary {
  private readonly scripts = new Map<string, ScriptDefinition>();

  add(list: ScriptDefinition[]): void {
    for (const s of list) {
      if (this.scripts.has(s.id)) throw new Error(`Повторный id сценария: ${s.id}`);
      validateScript(s);
      this.scripts.set(s.id, s);
    }
  }

  /** Временный сценарий (собирается на лету): заменяет прежний с тем же id. */
  put(s: ScriptDefinition): void {
    validateScript(s);
    this.scripts.set(s.id, s);
  }

  get(id: string): ScriptDefinition {
    const s = this.scripts.get(id);
    if (!s) throw new Error(`Сценарий не найден: ${id}`);
    return s;
  }

  has(id: string): boolean {
    return this.scripts.has(id);
  }

  all(): ScriptDefinition[] {
    return [...this.scripts.values()];
  }
}

export class ScriptRunner {
  private running: string | null = null;

  constructor(private readonly library: ScriptLibrary) {}

  get isRunning(): boolean {
    return this.running !== null;
  }

  async run(id: string, presenter: ScriptPresenter, ctx: ScriptContext): Promise<ScriptResult> {
    if (this.running) throw new Error(`Сценарий ${this.running} ещё выполняется`);
    const script = this.library.get(id);
    this.running = id;
    const labels = indexLabels(script.steps);
    const result: ScriptResult = { scriptId: id, choices: {}, stepsExecuted: 0 };
    try {
      await presenter.begin(script);
      let ip = 0;
      while (ip < script.steps.length) {
        if (++result.stepsExecuted > MAX_STEPS) throw new Error(`Сценарий ${id}: превышен лимит шагов (зацикливание?)`);
        const step = script.steps[ip];
        const jump = await this.execute(step, ip, script, presenter, ctx, result);
        if (jump === 'end') break;
        if (typeof jump === 'string') {
          const target = labels.get(jump);
          if (target === undefined) throw new Error(`Сценарий ${id}: метка "${jump}" не найдена`);
          ip = target;
        } else {
          ip += 1;
        }
      }
      ctx.world.markScriptSeen(id);
      await presenter.end(script);
      return result;
    } finally {
      this.running = null;
    }
  }

  /** Возвращает метку для перехода, 'end' для завершения или undefined для следующего шага. */
  private async execute(
    step: ScriptStep,
    ip: number,
    script: ScriptDefinition,
    p: ScriptPresenter,
    ctx: ScriptContext,
    result: ScriptResult,
  ): Promise<string | undefined> {
    switch (step.op) {
      case 'background':
        await p.background(interpolate(step.asset, ctx.vars), step.transition ?? 'fade', step.duration ?? 600);
        return;
      case 'illustration':
        await p.illustration(interpolate(step.asset, ctx.vars), step.transition ?? 'fade', step.duration ?? 800);
        return;
      case 'hideIllustration':
        await p.illustration(null, step.transition ?? 'fade', step.duration ?? 600);
        return;
      case 'show':
        await p.show(step.character, step.slot, resolveEmotion(step.emotion, step.character, ctx) ?? 'neutral', step.outfit, step.transition ?? 'fade');
        return;
      case 'hide':
        await p.hide(step.character, step.transition ?? 'fade');
        return;
      case 'emotion':
        await p.emotion(step.character, resolveEmotion(step.emotion, step.character, ctx) ?? 'neutral');
        return;
      case 'outfit':
        await p.outfit(step.character, step.outfit);
        return;
      case 'say':
        if (step.emotion) await p.emotion(step.character, resolveEmotion(step.emotion, step.character, ctx)!);
        await p.say(step.character, interpolate(step.text, ctx.vars));
        return;
      case 'narrate':
        await p.say(null, interpolate(step.text, ctx.vars));
        return;
      case 'choice': {
        const visible = step.options
          .map((o, index) => ({ o, index }))
          .filter(({ o }) => !o.condition || evaluateCondition(o.condition, ctx));
        if (visible.length === 0) throw new Error(`Сценарий ${script.id}: у выбора на шаге ${ip} нет доступных вариантов`);
        const picked = await p.choice(
          step.prompt ? interpolate(step.prompt, ctx.vars) : undefined,
          visible.map(({ o, index }) => ({ index, text: interpolate(o.text, ctx.vars) })),
        );
        const option = step.options[picked];
        if (!option || !visible.some((v) => v.index === picked)) throw new Error(`Недопустимый выбор ${picked}`);
        result.choices[ip] = picked;
        await applyEffects(option.effects ?? [], ctx);
        return option.goto;
      }
      case 'label':
        return;
      case 'goto':
        return step.label;
      case 'if':
        return evaluateCondition(step.condition, ctx) ? step.goto : step.else;
      case 'effects':
        await applyEffects(step.effects, ctx);
        return;
      case 'music':
        await p.music(step.asset, step.fade ?? 1000);
        return;
      case 'sfx':
        await p.sfx(step.asset);
        return;
      case 'wait':
        await p.wait(step.ms);
        return;
      case 'fade':
        await p.fade(step.to, step.duration ?? 600);
        return;
      case 'unlockGallery':
        ctx.world.unlockGallery(step.entry ?? script.id);
        return;
      case 'end':
        return 'end';
      case 'act': {
        if (!p.act) return;
        const opts: ActOptions = { gesture: step.gesture, facing: step.facing, target: step.target, item: step.item, loop: step.loop, then: step.then };
        const run = async () => {
          if (step.delay) await p.wait(step.delay);
          await p.act!(step.character, opts);
        };
        if (step.wait) await run();
        else void run();
        return;
      }
      case 'look':
        p.look?.(step.character, step.at, step.facing);
        return;
      case 'pose':
        await p.pose?.(step.character, step.pose);
        return;
      case 'prop':
        p.prop?.(step.id, step.state);
        return;
      case 'parallel':
        await Promise.all(step.steps.map((sub) => this.execute(sub, ip, script, p, ctx, result)));
        return;
    }
  }
}

// ---------- Условия и эффекты ----------

export function evaluateCondition(c: Condition, ctx: ScriptContext): boolean {
  if ('all' in c) return c.all.every((x) => evaluateCondition(x, ctx));
  if ('any' in c) return c.any.some((x) => evaluateCondition(x, ctx));
  if ('not' in c) return !evaluateCondition(c.not, ctx);
  if ('flag' in c) {
    const has = ctx.world.hasFlag(c.flag);
    if (c.exists !== undefined) return c.exists === has;
    if (c.equals !== undefined) return ctx.world.getFlag(c.flag) === c.equals;
    if (c.gte !== undefined) return Number(ctx.world.getFlag(c.flag) ?? 0) >= c.gte;
    return Boolean(ctx.world.getFlag(c.flag));
  }
  if ('var' in c) {
    const value = lookup(ctx.vars, c.var);
    if (c.in) return c.in.includes(value);
    if (c.equals !== undefined) return value === c.equals;
    if (c.gte !== undefined || c.lt !== undefined) {
      const n = Number(value);
      if (!Number.isFinite(n)) return false;
      if (c.gte !== undefined && n < c.gte) return false;
      if (c.lt !== undefined && n >= c.lt) return false;
      return true;
    }
    return Boolean(value);
  }
  if ('relationship' in c) {
    const r = c.relationship;
    const rel = ctx.relationships.peek(r.from ?? r.to, r.from ? r.to : PLAYER_ID);
    const value = rel?.stats[r.stat] ?? 0;
    if (r.gte !== undefined && value < r.gte) return false;
    if (r.lte !== undefined && value > r.lte) return false;
    return true;
  }
  const ext = ctx.extension?.condition(c as unknown as Record<string, unknown>, ctx);
  if (ext !== undefined) return ext;
  throw new Error(`Неизвестное условие: ${JSON.stringify(c)}`);
}

export async function applyEffects(effects: Effect[], ctx: ScriptContext): Promise<void> {
  for (const e of effects) {
    if ('set' in e) {
      ctx.world.setFlag(e.set, e.value as never);
    } else if ('relationship' in e) {
      const r = e.relationship;
      // По умолчанию отношение NPC к игроку: from = NPC (to в данных), to = player.
      const from = r.from ?? r.to;
      const to = r.from ? r.to : PLAYER_ID;
      ctx.relationships.adjust(from, to, r.stat, r.delta, ctx.today);
    } else if ('memory' in e) {
      const m = e.memory;
      ctx.memory.remember({
        owner: m.owner,
        type: m.type,
        summary: interpolate(m.summary, ctx.vars),
        subjects: m.subjects ?? [PLAYER_ID],
        importance: m.importance,
        valence: m.valence,
        tags: m.tags,
        day: ctx.today,
        // Этап 06.1: устойчивый id события (без дублей у владельца) и право пересказа.
        eventId: m.event ? interpolate(m.event.replace('{day}', String(ctx.today)), ctx.vars) : undefined,
        scope: m.scope,
        sourceKind: m.source,
      });
    } else if ('reputation' in e) {
      ctx.reputation.adjust(e.reputation.community, e.reputation.delta);
    } else if ('action' in e) {
      await ctx.onAction?.(e.action, e.args ?? {});
    } else if (!(await ctx.extension?.effect(e as unknown as Record<string, unknown>, ctx))) {
      throw new Error(`Неизвестный эффект: ${JSON.stringify(e)}`);
    }
  }
}

// ---------- Вспомогательное ----------

/** Подстановка {player.name} и т. п. Неизвестные переменные остаются как есть. */
export function interpolate(text: string, vars: Record<string, unknown>): string {
  // {g:мужская|женская} — грамматический род по образу героя (player.gender: 'm' | 'f').
  const gender = lookup(vars, 'player.gender');
  const withGender = text.replace(/\{g:([^|}]*)\|([^}]*)\}/g, (_m, male: string, female: string) =>
    gender === 'f' ? female : male,
  );
  return withGender.replace(/\{([a-zA-Z0-9_.]+)\}/g, (match, path: string) => {
    const v = lookup(vars, path);
    return v === undefined || v === null ? match : String(v);
  });
}

function lookup(vars: Record<string, unknown>, path: string): unknown {
  if (path in vars) return vars[path];
  let cur: unknown = vars;
  for (const part of path.split('.')) {
    if (cur && typeof cur === 'object' && part in (cur as object)) cur = (cur as Record<string, unknown>)[part];
    else return undefined;
  }
  return cur;
}

function indexLabels(steps: ScriptStep[]): Map<string, number> {
  const map = new Map<string, number>();
  steps.forEach((s, i) => {
    if (s.op === 'label') {
      if (map.has(s.name)) throw new Error(`Повторная метка "${s.name}"`);
      map.set(s.name, i);
    }
  });
  return map;
}

/** Статическая проверка сценария: метки существуют, у выборов есть варианты. */
export function validateScript(s: ScriptDefinition): void {
  const labels = indexLabels(s.steps);
  const check = (label: string | undefined, where: string) => {
    if (label !== undefined && !labels.has(label)) throw new Error(`Сценарий ${s.id}: ${where} ссылается на неизвестную метку "${label}"`);
  };
  s.steps.forEach((step, i) => {
    if (step.op === 'goto') check(step.label, `шаг ${i}`);
    if (step.op === 'if') {
      check(step.goto, `шаг ${i}`);
      check(step.else, `шаг ${i}`);
    }
    if (step.op === 'parallel') {
      const bad = step.steps.find((x) => ['goto', 'if', 'choice', 'label', 'end', 'parallel'].includes(x.op));
      if (bad) throw new Error(`Сценарий ${s.id}: в parallel на шаге ${i} нельзя ${bad.op}`);
    }
    if (step.op === 'choice') {
      if (!step.options.length) throw new Error(`Сценарий ${s.id}: пустой выбор на шаге ${i}`);
      step.options.forEach((o) => check(o.goto, `вариант выбора на шаге ${i}`));
    }
  });
}

/** Все ассеты, на которые ссылается сценарий (для предзагрузки и проверки манифеста). */
export function scriptAssetRefs(s: ScriptDefinition): string[] {
  const out = new Set<string>();
  for (const step of s.steps) {
    if ((step.op === 'background' || step.op === 'illustration' || step.op === 'sfx') && step.asset) out.add(step.asset);
    if (step.op === 'music' && step.asset) out.add(step.asset);
  }
  if (s.gallery) out.add(s.gallery.thumbnail);
  return [...out];
}
