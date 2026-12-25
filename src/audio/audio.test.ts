import { expect, test, vi } from 'vitest';
import { TRACKS, type RenderFrame, type Track } from '../contracts';
import { ENEMIES, TUNING, SET_DEFS, gunWeapon } from '../data';
import { player } from './index';
import { mixer, spacing } from './mixer';
import { perform, rate, write, type Scene } from './music';
import { effects, sound } from './synth';

function fake() {
  function node() {
    return {
      disconnected: false, to: undefined as unknown,
      connect(other: unknown) { this.to = other; return other; },
      disconnect() { this.disconnected = true; },
    };
  }
  const param = () => ({
    value: 1, cancelScheduledValues() {},
    setTargetAtTime(v: number) { this.value = v; },
  });
  const source = () => ({
    ...node(), onended: null as null | (() => void), playbackRate: param(), buffer: {duration: 0, getChannelData: () => new Float32Array(0)},
    start() {}, stopped: false, stopAt: 0, stop(at = 0) { this.stopped = true; this.stopAt = at; },
  });
  const sources: ReturnType<typeof source>[] = [];
  const ctx = {
    currentTime: 0, sampleRate: 48000, createWaveShaper: node, createConvolver: node,
    createGain: () => ({...node(), gain: param()}),
    createBuffer: (_: number, n: number) => {
      const data = new Float32Array(n);
      return {duration: n/rate, getChannelData: () => data};
    },
    createBufferSource() { const s = source(); sources.push(s); return s; },
  };
  return { ctx, sources, mix: mixer(ctx as unknown as BaseAudioContext) };
}

test('x4 groups bursts across frames and follows one continuous laser until pause', () => {
  const {ctx, sources, mix} = fake();
  const w = {weapon: 'lance-laser', targets: [7], ramp: 0};
  const f = {
    state: {config: {seed: 4}, weapons: [w], phase: 'combat', cards: [], wave: 1, hp: 5, maxHp: 5},
    events: Array(500).fill({kind: 'hit'}),
  } as unknown as RenderFrame;
  mix.frame(f);
  w.ramp = 1;
  for (let i = 1; i < 6; i++) {
    ctx.currentTime = i*.009;
    mix.frame(f);
  }
  expect(sources).toHaveLength(2);
  expect(sources[0]!.playbackRate.value).toBeGreaterThan(1.5);
  mix.frame({...f, paused: true});
  expect(sources[0]!.stopped).toBe(true);
});

test('only the two closest warheads whistle in the last third, dropping in pitch until removed or paused', () => {
  const {mix, sources} = fake();
  const kind = ENEMIES.findIndex(e => e.id === 'warhead'), line = TUNING.baseLine;
  const enemies = {count: 4, kind: [kind, kind, kind, ENEMIES.findIndex(e => e.id === 'dart')], y: [line*.66, 0, 0, line*.99]};
  const f = {state: {config: {}, weapons: [], phase: 'combat', cards: [], enemies, wave: 1, hp: 5, maxHp: 5}, events: []} as unknown as RenderFrame;
  mix.frame(f);
  expect(sources).toHaveLength(0);
  enemies.y = [.68, .8, .7, .99].map(y => y*line);
  mix.frame(f);
  const pitch = sources[0]!.playbackRate.value;
  enemies.y[1] = line*.95;
  mix.frame(f);
  expect(sources).toHaveLength(2);
  expect(sources[0]!.playbackRate.value).toBeLessThan(pitch);
  enemies.count = 1;
  mix.frame(f);
  expect(sources.map(s => s.stopped)).toEqual([false, true]);
  enemies.count = 4;
  mix.frame(f);
  expect(sources).toHaveLength(2);
  mix.frame({...f, paused: true});
  expect(sources.every(s => s.stopped)).toBe(true);
});

test('popgun, high intercept, low kill and city impact have distinct cues', () => {
  const {mix, sources} = fake();
  mix.frame({
    state: {config: {}, weapons: [], phase: 'combat', cards: [], wave: 1, hp: 5, maxHp: 5},
    events: [{kind: 'fire', weapon: 'popgun'}, {kind: 'death', enemy: 'warhead', y: 0},
      {kind: 'death', enemy: 'warhead', y: TUNING.baseLine - 1}, {kind: 'base-hit', enemy: 'warhead'}],
  } as unknown as RenderFrame);
  expect(sources.map(s => s.buffer.duration)).toEqual((['popgun', 'crack', 'death', 'thud'] as const).map(k => sound(k).length/rate));
});

test('music shares the cap, oldest quiet voice goes first and ended voices detach', () => {
  const {ctx, mix, sources} = fake();
  mix.schedule('boss', 'march');
  ctx.currentTime = 1;
  mix.schedule('boss', 'march');
  mix.play('fusion');
  mix.play('hit');
  mix.play('tap');
  for (const k of effects.filter(k => !['hit','tap','fusion'].includes(k)).slice(0,25)) mix.play(k);
  expect(sources).toHaveLength(29);
  expect(mix.voices).toBe(28);
  expect(sources[2]!.stopAt).toBeCloseTo(ctx.currentTime + .012, 4);
  expect(sources[2]!.disconnected).toBe(false);
  expect(sources.filter(s => s.stopped)).toEqual([sources[2]]);
  for (const s of sources) s.onended?.();
  expect(mix.voices).toBe(0);
  expect(sources.every(s => s.disconnected)).toBe(true);
});

function check(name: string, samples: Float32Array) {
  let peak = 0, energy = 0;
  for (const x of samples) {
    peak = Math.max(peak, Math.abs(x));
    energy += x*x;
  }
  expect(peak, name).toBeLessThan(.98);
  expect(Math.sqrt(energy/samples.length), name).toBeGreaterThan(.001);
}

/** A minute of a soundtrack, bars and their echoes laid over each other as in the game. */
function minute(track: Track, scene: Scene, stage: number) {
  const out = new Float32Array(rate*62);
  for (let t = 0, i = 0; t < 60; i++) {
    const bar = perform(write(track, scene, i, t/60, stage));
    bar.work(() => true);
    const [left] = bar.channels, start = Math.round(t*rate);
    for (let j = 0; j < left.length && start+j < out.length; j++) out[start+j] = out[start+j]! + left[j]!;
    t += bar.seconds;
  }
  return out;
}

test('every effect and every soundtrack is finite, audible and never clips', () => {
  for (const k of effects) check(k, sound(k));
  for (const track of TRACKS) for (const scene of ['menu', 'battle', 'boss'] as const) check(`${track} ${scene}`, minute(track, scene, 3));
}, 30_000);

test('a bar can be made in slices, and grows with danger', () => {
  const score = write('march', 'battle', 9, 1, 1), whole = perform(score), sliced = perform(score);
  whole.work(() => true);
  let calls = 1;
  while (!sliced.work(() => false)) calls++;
  expect(calls).toBeGreaterThan(20);
  expect(sliced.channels[0]).toEqual(whole.channels[0]);
  for (const track of TRACKS) {
    const [calm, wild] = [0, 1].map(d => { const s = write(track, 'battle', 0, d, 1); return s.bed.length + s.front.length + s.hits.length; });
    expect(wild).toBeGreaterThan(calm!);
  }
});

test('another scene or soundtrack fades the old one and starts its own', () => {
  const {ctx, sources, mix} = fake();
  const play = (scene: Scene, track: Track) => { for (let i = 0; i < 4; i++) { ctx.currentTime += .5; mix.schedule(scene, track); } };
  play('menu', 'march');
  const before = sources.length;
  expect(before).toBeGreaterThan(0);
  play('menu', 'neon');
  expect(sources.length).toBeGreaterThan(before);
  expect(sources.slice(0, before).every(s => s.stopped)).toBe(true);
});

test('countdown warns, fizzles and tolls with distinct sounds', () => {
  for (const [count, on, key] of [[0.1, true, 'boss-warning'], [0, false, 'break'], [0, true, 'breach']] as const) {
    const { mix, sources } = fake();
    mix.frame({
      state: { config: {}, weapons: [], phase: 'combat', cards: [], wave: 15, hp: 5, maxHp: 5, boss: { trait: { count } } },
      events: [{ kind: 'boss-trait', trait: 'countdown', on }],
    } as unknown as RenderFrame);
    expect(sources).toHaveLength(1);
    expect(sources[0]!.buffer.duration).toBeCloseTo(sound(key).length / rate);
  }
});

test('weapon cooldowns are independent, and a sound can occupy only two voices', () => {
  for (const [weapon, starts] of [['popgun', 6], ['seeker-missiles', 6], ['siege-rocket', 3], ['rail-driver', 4],
    ['arc-coil', 6], ['gravity-charge', 3], ['buzz-blade', 4]] as const) {
    const { ctx, mix, sources } = fake();
    for (let i = 0; i < 12; i++) {
      ctx.currentTime = i / 12;
      mix.play(weapon);
      sources.at(-1)?.onended?.();
    }
    expect(sources, weapon).toHaveLength(starts);
  }
  const { ctx, mix, sources } = fake();
  mix.play('boss-warning');
  mix.play('coins');
  for (let i = 0; i < 12; i++) { ctx.currentTime = i / 12; mix.play('siege-rocket'); }
  expect(sources).toHaveLength(4);
  for (const k of effects) mix.play(k);
  expect(sources[0]!.stopped || sources[1]!.stopped).toBe(false);
});

test('silence, interruption, return to running, and replacing a closed context on touch', () => {
  const { ctx, sources } = fake();
  const audio = player(), resume = vi.fn(async () => {}), suspend = vi.fn(async () => {});
  const createBuffer = vi.spyOn(ctx, 'createBuffer');
  const context = { ...ctx, state: 'suspended', resume, suspend, onstatechange() {} };
  const make = vi.fn(function () { return context; });
  const interval = vi.fn(() => 1);
  vi.stubGlobal('window', { AudioContext: make, setInterval: interval, clearInterval: vi.fn() });
  vi.stubGlobal('document', { hidden: false });
  try {
    audio.setVolumes(0, 0);
    audio.unlock();
    expect(make).not.toHaveBeenCalled();
    audio.setVolumes(.8, .6);
    expect(resume).toHaveBeenCalled();
    audio.ui('buy');
    expect(createBuffer).not.toHaveBeenCalled();
    expect(interval).not.toHaveBeenCalled();
    context.state = 'running';
    context.onstatechange();
    expect(interval).toHaveBeenCalledTimes(1);
    audio.ui('buy');
    audio.frame({ state: { config: { stage: 1 }, weapons: [{ weapon: 'cryo-beam', targets: [1] }], phase: 'combat', cards: [], wave: 1, hp: 5, maxHp: 5 }, events: [] } as unknown as RenderFrame);
    const beam = sources.at(-1)!;
    const count = sources.length;
    expect(count).toBeGreaterThan(0);
    context.state = 'interrupted';
    audio.ui('tap');
    context.onstatechange();
    audio.setScene('boss');
    expect(sources).toHaveLength(count);
    context.state = 'running';
    context.onstatechange();
    expect(interval).toHaveBeenCalledTimes(2);
    expect(beam.stopped).toBe(true);
    audio.setVolumes(0, 0);
    expect(suspend).toHaveBeenCalled();
    createBuffer.mockClear();
    audio.ui('unlock');
    audio.setScene('menu');
    expect(createBuffer).not.toHaveBeenCalled();
    audio.setVolumes(.7, 0);
    audio.ui('tap');
    expect(createBuffer).toHaveBeenCalledTimes(1);
    context.state = 'closed';
    context.onstatechange();
    expect(make).toHaveBeenCalledTimes(1);
    audio.unlock();
    expect(make).toHaveBeenCalledTimes(2);
  } finally { vi.unstubAllGlobals(); }
});

test('the twelve equipped builds resolve to twelve different samples even with shared weapon ids', () => {
  const voices = new Set<string>();
  for (const set of SET_DEFS.slice(0,6)) for (const build of [0,1] as const) {
    const weapon = gunWeapon(set.id,build), effect = set.builds[build].steps[0]!.effect;
    const {mix,sources} = fake();
    mix.frame({
      state: {config:{robot:set.id,loadout:[weapon],effects:[effect]}, weapons:[{weapon,targets:[1]}],
        phase:'combat',cards:[],wave:1,hp:5,maxHp:5},
      events:[{kind:'fire',slot:0,weapon}],
    } as unknown as RenderFrame);
    expect(sources).toHaveLength(1);
    const data = sources[0]!.buffer.getChannelData();
    voices.add(data.slice(0,100).join(','));
  }
  expect(voices.size).toBe(12);
});

test('all worlds leave space and vary every phrase through three minutes at top speed', () => {
  for (let stage = 1; stage <= 50; stage += 5) {
    const phrases = new Set<string>();
    let rests = 0, seconds = 0;
    for (let p = 0; p < 16; p++) {
      const bars = Array.from({length:8},(_,b) => write('neon','boss',8*p+b,1,stage));
      for (const bar of bars) {
        seconds += bar.length;
        if (!bar.front.length && !bar.bed.length && !bar.hits.length) rests++;
      }
      phrases.add(JSON.stringify(bars));
    }
    expect(phrases.size).toBe(16);
    expect(rests).toBeGreaterThan(0);
    expect(seconds).toBeGreaterThan(180);
  }
});

test('Cosmo fire ids pass through, with wall-clock limits across 4x bursts', () => {
  for (const weapon of ['ray-gun','sonic-horn','big-bang'] as const) {
    const {mix,ctx,sources} = fake();
    for (let i = 0; i < 60; i++) {
      ctx.currentTime = i/60;
      mix.frame({speed:4,state:{config:{},weapons:[],cards:[],wave:1,hp:5,maxHp:5},
        events:Array(40).fill({kind:'fire',weapon,slot:0})} as unknown as RenderFrame);
      sources.at(-1)?.onended?.();
    }
    expect(sources.length).toBe(weapon === 'big-bang' ? 2 : weapon === 'ray-gun' ? 4 : 3);
    expect(sources[0]!.buffer.duration).toBeCloseTo(sound(weapon).length/rate);
  }
});

test('an alert dips the shooting but not the prize of the same tap, and a held whistle leaves the music alone', () => {
  const {mix,sources} = fake();
  const bus = () => (sources.at(-1)!.to as {to: {gain: {value: number}}}).to;
  mix.play('siege-rocket');
  const shooting = bus();
  mix.play('hit');
  expect(bus()).toBe(shooting);
  mix.play('boss-mark');
  const whole = bus();
  expect(whole).not.toBe(shooting);
  for (const k of ['power-gold','boss-death','coins','breach'] as const) {
    mix.play(k);
    expect(bus(), k).toBe(whole);
  }
  const held = fake(), dips = vi.fn();
  held.mix.schedule('battle','march');
  held.ctx.currentTime = 1;
  held.mix.schedule('battle','march');
  // Gain, music, echo, wet, dip.
  type Link = {to: Link; gain: {cancelScheduledValues: () => void}};
  (held.sources[0]!.to as Link).to.to.to.to.gain.cancelScheduledValues = dips;
  held.mix.play('whistle',1,true);
  expect(dips).not.toHaveBeenCalled();
  held.mix.play('threat');
  expect(dips).toHaveBeenCalled();
});

test('the last phase of a boss roars and leaves the attack warning free', () => {
  const {ctx,mix,sources} = fake();
  const frame = (kind: string) => mix.frame({state:{config:{},weapons:[],phase:'combat',cards:[],wave:15,hp:5,maxHp:5},
    events:[{kind}]} as unknown as RenderFrame);
  frame('boss-last');
  ctx.currentTime = .1;
  frame('boss-warning');
  expect(sources.map(s => s.buffer.duration)).toEqual((['boss-start','boss-warning'] as const).map(k => sound(k).length/rate));
});

test('shooting keeps its pace at x2 with the voices that split off a shared weapon', () => {
  for (const [own, shared] of [['boulder-thrower','siege-rocket'],['great-saw','buzz-blade'],['wall-hammer','buzz-blade'],
    ['prism-splitter','lance-laser']] as const) expect(spacing[own], own).toBe(spacing[shared]);
  const {mix,sources} = fake();
  mix.frame({state:{config:{},weapons:[],phase:'combat',cards:[],wave:1,hp:5,maxHp:5},
    events:Array(4).fill({kind:'fire',slot:0,weapon:'siege-rocket'})} as unknown as RenderFrame);
  expect((sources[0]!.to as {gain: {value: number}}).gain.value).toBeCloseTo(1.24);
});

test('4× combines a kill volley into one clatter, preserves skill cues and respects mute', () => {
  const { mix, sources, ctx } = fake();
  const frame = (skill: string) => mix.frame({
    speed: 4, state: { config: {}, weapons: [], phase: 'combat', cards: [], wave: 1, hp: 5, maxHp: 5 },
    events: [{ kind: 'skill', skill }, { kind: 'hit' }, ...Array(25).fill({ kind: 'death', enemy: 'scout' }),
      ...[40, 60, 100].map(radius => ({ kind: 'splash', radius }))],
  } as unknown as RenderFrame);
  frame('moonrise');
  expect(sources.map(s => s.buffer.duration)).toEqual((['moonrise', 'wreckage', 'large'] as const).map(k => sound(k).length / rate));
  expect((sources[1]!.to as { gain: { value: number } }).gain.value).toBe(1);
  ctx.currentTime = .03;
  frame('eclipse');
  expect(sources).toHaveLength(4);
  expect(sources[3]!.buffer.duration).toBeCloseTo(sound('eclipse').length / rate);
  mix.volumes(0, 1);
  ctx.currentTime = 1;
  frame('barrage');
  expect(sources).toHaveLength(4);
  expect(sources.every(s => s.stopped)).toBe(true);
});

test('restoring a deck while paused neither plays a pick nor replays old shots on resume', () => {
  const { mix, sources } = fake();
  const state = { config: {}, weapons: [], phase: 'combat', cards: ['old'], wave: 3, hp: 5, maxHp: 5 };
  const frame = { state, paused: true, events: [{ kind: 'hit' }] } as unknown as RenderFrame;
  mix.frame(frame);
  mix.frame({ ...frame, paused: false, events: [] });
  expect(sources).toHaveLength(0);
  state.cards.push('new');
  mix.frame({ ...frame, paused: false, events: [] });
  expect(sources).toHaveLength(1);
});
