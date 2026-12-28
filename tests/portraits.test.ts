import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PortraitRig, type PortraitRigData } from '../src/systems/PortraitRig';
import { GestureLibrary, type GestureLibraryData } from '../src/systems/SceneDirection';

const root = resolve(__dirname, '..');
const data = <T>(p: string): T => JSON.parse(readFileSync(resolve(root, 'public/data', p), 'utf8')) as T;
const assets = data<{ assets: { id: string; width: number; height: number }[] }>('assets.json').assets;
const size = (id: string): [number, number] | undefined => {
  const a = assets.find((x) => x.id === id);
  return a ? [a.width, a.height] : undefined;
};
const index = data<{ stage9?: { portraits?: string[] } }>('content.json');
const rigs = (index.stage9?.portraits ?? []).map((p) => new PortraitRig(data<PortraitRigData>(p)));
const sandra = rigs.find((r) => r.character === 'npc.sandra')!;

describe('модульные портреты: схема', () => {
  it('все манифесты проходят проверку', () => {
    expect(rigs.length).toBeGreaterThan(0);
    for (const r of rigs) expect(PortraitRig.check(r.data, size)).toEqual([]);
  });

  it('жесты, которые меняют позу портрета, описаны в gestures.json', () => {
    const lib = new GestureLibrary(data<GestureLibraryData>('gestures.json'));
    for (const r of rigs) for (const g of Object.keys(r.data.gesturePoses ?? {})) expect(lib.has(r.character, g), `${r.data.id}: ${g}`).toBe(true);
  });

  it('у жителя с модульным портретом в cast.json он указан', () => {
    const cast = data<{ cast: { id: string; modular?: string }[] }>('cast.json').cast;
    for (const r of rigs) expect(cast.find((c) => c.id === r.character)?.modular).toBe(r.data.id);
  });
});

describe('модульные портреты: Сандра', () => {
  it('по умолчанию: тело, голова, лицо — 1:1 в своих позициях', () => {
    const r = sandra.resolve({}, size);
    expect(r.gaps).toEqual([]);
    expect(r.ops.map((o) => [o.slot, o.dx, o.dy, o.w, o.h])).toEqual([
      ['body', 0, 240, 1024, 1296],
      ['head', 0, 0, 1024, 300],
      ['face', 416, 48, 128, 192],
    ]);
    expect(r.status).toBe('approved');
  });

  it('семь эмоций — разные кадры одного размера; голова и тело не меняются', () => {
    const base = sandra.resolve({ emotion: 'neutral' }, size);
    const seen = new Set<string>();
    for (const e of ['neutral', 'happy', 'sad', 'surprised', 'angry', 'thoughtful', 'embarrassed']) {
      const r = sandra.resolve({ emotion: e }, size);
      expect(r.gaps).toEqual([]);
      expect(r.ops.slice(0, 2)).toEqual(base.ops.slice(0, 2));
      const f = r.ops[2];
      expect([f.w, f.h, f.dx, f.dy]).toEqual([128, 192, 416, 48]);
      seen.add(`${f.sx},${f.sy}`);
    }
    expect(seen.size).toBe(7);
  });

  it('«рука на бедре»: меняется только тело, голова и лицо те же до пикселя', () => {
    const idle = sandra.resolve({ emotion: 'angry' }, size);
    const hip = sandra.resolve({ pose: 'hand_on_hip', emotion: 'angry' }, size);
    expect(hip.state.pose).toBe('hand_on_hip');
    expect(hip.status).toBe('candidate');
    expect(hip.ops[0].asset).not.toBe(idle.ops[0].asset);
    expect(hip.ops.slice(1)).toEqual(idle.ops.slice(1));
  });

  it('особые эмоции сюжета — уже нарисованные кадры, без пробела и без новой картинки', () => {
    expect(sandra.resolve({ emotion: 'tease' }, size).face?.emotion).toBe('happy');
    expect(sandra.resolve({ emotion: 'verdict' }, size).face?.emotion).toBe('thoughtful');
    expect(sandra.resolve({ emotion: 'tease' }, size).gaps).toEqual([]);
  });

  it('нет позы или эмоции — допустимая замена и запись в реестр, сцена не ломается', () => {
    const r = sandra.resolve({ pose: 'seated', emotion: 'furious' }, size);
    expect(r.state.pose).toBe('idle');
    expect(r.face?.emotion).toBe('neutral');
    expect(r.gaps.map((g) => g.kind).sort()).toEqual(['portrait', 'pose']);
    expect(r.ops).toHaveLength(3);
  });

  it('старые имена позы из сценариев работают', () => {
    expect(sandra.poseId('default')).toBe('idle');
    expect(sandra.poseId('hand_on_hip')).toBe('hand_on_hip');
    expect(sandra.poseId('seated')).toBeUndefined();
  });

  it('жест тела в мире и поза портрета — один смысловой id', () => {
    expect(sandra.gesturePose('sandra.listen_hips')).toBe('hand_on_hip');
    expect(sandra.gesturePose('talk_big')).toBeUndefined();
    expect(sandra.family('hand_on_hip')).toBe(sandra.family('idle'));
  });

  it('моргания и рта пока нет: ничего не рисуется поверх лица', () => {
    const r = sandra.resolve({}, size);
    expect(sandra.blinkFrame(r.face)).toBeUndefined();
    expect(sandra.talkFrames(r.face)).toEqual([]);
  });
});

describe('модульные портреты: совместимость частей (на тестовой схеме)', () => {
  const rig = new PortraitRig({
    schema: 'everroot.portrait.v1',
    id: 'portrait.test',
    character: 'npc.test',
    version: 1,
    canvas: [100, 100],
    anchor: [50, 100],
    defaults: { pose: 'stand', outfit: 'work', hair: 'bun', emotion: 'neutral' },
    outfits: { work: 'рабочий', fest: 'праздничный' },
    atlases: { face: { asset: 'face', frames: { neutral: [0, 0, 10, 10], happy: [10, 0, 10, 10] }, blink: { '*': [20, 0, 10, 10] }, talk: { neutral: [[30, 0, 10, 10]] } } },
    poses: {
      stand: {
        status: 'approved',
        layers: [
          { slot: 'hair_back', by: 'hair', variants: { bun: { asset: 'hb.bun', at: [0, 0] }, loose: { asset: 'hb.loose', at: [0, 0] } } },
          { slot: 'body', by: 'outfit', variants: { work: { asset: 'b.work', at: [0, 20] }, fest: { asset: 'b.fest', at: [0, 20] } } },
          { slot: 'face', by: 'emotion', atlas: 'face', at: [40, 5] },
          { slot: 'hat', by: 'accessory', variants: { hat: { asset: 'hat', at: [30, 0], with: { hairs: ['bun'] } } } },
        ],
      },
      sit: {
        status: 'approved',
        family: 'sit',
        fallback: 'stand',
        layers: [
          { slot: 'body', by: 'outfit', variants: { work: { asset: 'b.sit.work', at: [0, 30] } } },
          { slot: 'face', by: 'emotion', use: 'stand.face' },
        ],
      },
    },
    transitions: { 'stand>sit': { via: ['sit'], frameMs: 80 } },
    emotionPoses: { happy: 'sit' },
  });
  const sz = (): [number, number] => [10, 10];

  it('наряд и причёска меняются независимо', () => {
    const r = rig.resolve({ outfit: 'fest', hair: 'loose' }, sz);
    expect(r.ops.map((o) => o.asset)).toEqual(['hb.loose', 'b.fest', 'face']);
  });

  it('шляпа — только с собранными волосами; несовместимое сочетание не рисуется', () => {
    expect(rig.resolve({ accessories: ['hat'] }, sz).ops.map((o) => o.asset)).toContain('hat');
    const r = rig.resolve({ hair: 'loose', accessories: ['hat'] }, sz);
    expect(r.ops.map((o) => o.asset)).not.toContain('hat');
    expect(r.gaps[0].kind).toBe('accessory');
  });

  it('в позе нет нужного наряда — запасная поза, где он есть', () => {
    const r = rig.resolve({ pose: 'sit', outfit: 'fest' }, sz);
    expect(r.state.pose).toBe('stand');
    expect(r.gaps[0]).toMatchObject({ kind: 'pose', shown: 'stand' });
  });

  it('эмоция, нарисованная вместе с телом, берёт свою позу только из позы по умолчанию', () => {
    expect(rig.resolve({ emotion: 'happy' }, sz).state.pose).toBe('sit');
    expect(rig.resolve({ emotion: 'neutral' }, sz).state.pose).toBe('stand');
  });

  it('семьи поз, переходы, моргание и рот', () => {
    expect(rig.family('sit')).toBe('sit');
    expect(rig.transition('stand', 'sit')?.via).toEqual(['sit']);
    const face = rig.resolve({ emotion: 'happy', pose: 'stand' }, sz).face;
    expect(rig.blinkFrame(face)).toEqual([20, 0, 10, 10]);
    expect(rig.talkFrames(face)).toEqual([]);
    expect(rig.talkFrames(rig.resolve({}, sz).face)).toHaveLength(1);
  });

  it('проверка схемы ловит модуль за холстом и чужой размер кадра', () => {
    const bad = JSON.parse(JSON.stringify(rig.data)) as PortraitRigData;
    bad.poses.stand.layers[1].variants!.work.at = [95, 95];
    bad.atlases.face.frames.happy = [10, 0, 12, 10];
    const errs = PortraitRig.check(bad, sz);
    expect(errs.some((e) => e.includes('за пределами холста'))).toBe(true);
    expect(errs.some((e) => e.includes('другого размера'))).toBe(true);
  });
});
