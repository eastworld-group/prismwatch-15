import type { CardEffect, RunConfig, RenderFrame, SimEvent, Track } from '../contracts';
import { ENEMIES, TUNING } from '../data';
import { perform, rate, room, write, type Scene } from './music';
import { loops, sound, type Effect } from './synth';

const warhead = ENEMIES.findIndex(e => e.id === 'warhead');
const whistleLine = TUNING.baseLine * 2 / 3;

// The main build is encoded in permanent effects. Inspect once per run,
// keeping secondary weapons on their ordinary voices.
function mainVoice(config: RunConfig): Effect | undefined {
  const has = (test: (effect: CardEffect) => boolean) => {
    const matches = (e: CardEffect): boolean => e.kind === 'all' ? e.effects.some(matches) : test(e);
    return config.effects?.some(matches);
  };
  switch (config.robot) {
    case 'rook': return has(e => e.kind === 'weapon' && e.weapon === 'siege-rocket' && !!e.add?.roll) ? 'boulder-thrower' : undefined;
    case 'isla': return config.loadout[0] === 'lance-laser' ? 'prism-splitter' : undefined;
    case 'bram': return has(e => e.kind === 'weapon' && e.weapon === 'buzz-blade' && !!e.mul?.width) ? 'great-saw' : 'wall-hammer';
  }
}

function cue(e: SimEvent, counting: boolean, main?: Effect): Effect | undefined {
  switch (e.kind) {
    case 'fire': return e.slot === 0 && main ? main : e.weapon === 'shield-pylon' ? undefined : e.weapon;
    case 'arc': return e.rail ? 'rail-driver' : 'arc-coil';
    case 'barrier': return e.broke ? 'break' : 'barrier';
    case 'splash': return e.radius < 55 ? 'small' : e.radius < 90 ? 'medium' : 'large';
    case 'base-hit': return e.enemy === 'warhead' || e.enemy === 'meteor' ? 'thud' : 'base-hit';
    case 'death':
      if ((e.enemy === 'warhead' || e.enemy === 'meteor') && e.y < whistleLine) return 'crack';
      return e.elite ? 'elite' : 'death';
    case 'boss-attack': return e.stopped ? 'stopped' : 'breach';
    case 'boss-second': return 'boss-half';
    // Not the attack warning: it would cry wolf, and its cooldown could swallow a real one.
    case 'boss-last': return 'boss-start';
    case 'boss-tap': return 'boss-mark';
    case 'boss-combo': return 'power-gold';
    case 'boss-leave': return 'courier';
    case 'boost': return e.on ? 'power-gold' : 'courier';
    case 'bounce': return 'hit';
    case 'foe':
      switch (e.foe) {
        case 'keg': return 'medium';
        case 'parasol': case 'nest-egg': return 'break';
        case 'spring-box': return 'small';
        case 'pinwheel': return 'crack';
        // Only when a bubble bursts, not when one is blown.
        case 'soap-blower': return e.x === e.toX && e.y === e.toY ? 'hit' : undefined;
        default: return undefined;
      }
    case 'run-end': return e.won ? 'win' : 'loss';
    case 'skill': return e.skill;
    case 'power-fire': return e.perfect ? 'power-gold' : 'power-shot';
    case 'power-hit': return e.shot === 'ball' || e.shot === 'rocket' || e.kills ? 'power-hit' : undefined;
    case 'threat': return e.threat === 'courier' ? 'courier' : 'threat';
    case 'threat-pop': return e.threat === 'bomb' ? 'bomb' : e.threat === 'courier' ? 'coins' : 'beacon';
    case 'tracer': return undefined;
    case 'signature': return e.finish ? 'crack' : undefined;
    case 'strike': return e.family === 'ice' ? 'beacon' : e.family === 'shock' ? 'power-shot' : 'bomb';
    case 'family': return 'fusion';
    case 'road-paid': return 'coins';
    case 'road': return 'power-ready';
    case 'gamble': return e.won ? 'coins' : 'breach';
    case 'boss-trait':
      if (e.trait === 'countdown') return !e.on ? 'break' : counting ? 'boss-warning' : 'breach';
      if (e.trait === 'plates' || e.trait === 'shell') return e.on ? 'barrier' : 'break';
      if (e.trait === 'descend') return 'thud';
      if (e.trait === 'brood') return 'medium';
      return 'beacon';
    // A bomb that lands is heard as the hit on the city.
    case 'threat-gone': return;
    case 'spawn': case 'draft-close': return;
    default: return e.kind;
  }
}

interface Voice {
  key: Effect | 'music';
  src: AudioBufferSourceNode;
  gain: GainNode;
  priority: number;
  clean(): void;
}

/** Time a call may spend on the next bar. The whole bar takes several. */
const SLICE_MS = 4;
const quiet = new Set<Effect>(['hit', 'small', 'death', 'count', 'tap']);
const alerts = new Set<Effect>(['boss-warning','boss-mark','threat','whistle']);
const duck = new Set<Effect>([...alerts, 'fusion', 'boss-start','boss-half','boss-death',
  'chest-legendary','chest-mythic','world-reached']);
const rewards = new Set<Effect>(['coins', 'win', 'loss', 'chest-legendary', 'chest-mythic', 'world-reached']);
const protectedCues = new Set<Effect>([
  ...duck, 'item-look', 'chest-prime', 'chest-tremble', 'courier', 'stopped', 'breach', 'power-ready',
  'draft-open', 'power-gold', 'beacon', 'pick', 'gold', 'core', 'elite', 'buy', 'level-up', 'unlock', 'merge', 'crate', 'evolve',
]);
const held = new Set<Effect>(loops);
export const spacing: Partial<Record<Effect, number>> = {
  popgun: .115, 'seeker-missiles': .16, 'siege-rocket': .26, 'buzz-blade': .18,
  'rail-driver': .2, 'arc-coil': .145, 'gravity-charge': .3, barrier: .2,
  'lance-laser': .085, 'cryo-beam': .1, 'scorch-jet': .12,
  // As fast as the weapon each of these shares its simulation id with.
  'boulder-thrower': .26, 'great-saw': .18, 'wall-hammer': .18, 'prism-splitter': .085,
  'ray-gun': .31, 'sonic-horn': .38, 'big-bang': .82, 'boss-mark': .105, 'boss-warning': .22, threat: .24,
  whistle: 0, crack: .09, thud: .15, hit: .15, death: .076, small: .085, medium: .12, large: .17,
};

export const alertMix = { combat: .1, music: .18, attack: .003 };
export const limit = (x: number) => .96*Math.tanh(Math.max(-1,Math.min(1,x))*1024/850);

export function mixer(ctx: BaseAudioContext, sfxLevel = 1, musicLevel = 1) {
  const active = new Set<Voice>();
  const buffers = new Map<Effect, AudioBuffer>();
  const last = new Map<Effect, number>();
  const batch = new Map<Effect, number>();
  const fx = ctx.createGain(), music = ctx.createGain(), dip = ctx.createGain();
  fx.gain.value = sfxLevel;
  music.gain.value = musicLevel;
  const limiter = ctx.createWaveShaper();
  limiter.curve = Float32Array.from({length: 2049}, (_, i) => limit((i-1024)/1024));
  const combat = ctx.createGain();
  combat.connect(fx);
  fx.connect(limiter);
  music.connect(dip).connect(limiter);
  const echo = ctx.createConvolver(), wet = ctx.createGain();
  wet.gain.value = .34;
  // Duck the room tail as well as the dry signal.
  music.connect(echo).connect(wet).connect(dip);
  limiter.connect(ctx.destination);
  let next = 0, due = 0, index = 0, stage = 1, danger = 0, cards = 0, recover = 0;
  // Returning from a miniboss or a trip to the workshop continues the
  // previous score. Restarting the opening bars makes short runs repetitive.
  const cursors: Record<Scene, number> = { menu: 0, battle: 0, boss: 0 };
  let config: RunConfig | undefined, main: Effect | undefined, combatRecover = 0;
  let scene: Scene | undefined, track: Track | undefined, bar: ReturnType<typeof perform> | undefined;

  function buffer(data: Float32Array) {
    const b = ctx.createBuffer(1, data.length, rate);
    b.getChannelData(0).set(data);
    return b;
  }

  function voice(key: Voice['key'], data: AudioBuffer, priority: number) {
    if (active.size >= 28) {
      // Set iteration is in start order. Protect cues and loops from incidental hits.
      let oldest: Voice | undefined;
      for (const v of active) if (!oldest || v.priority < oldest.priority) oldest = v;
      if (!oldest || priority < oldest.priority) return;
      // Release the slot now, but leave the tail connected until onended.
      fade(oldest, .012);
      active.delete(oldest);
    }
    // An alert dips the shooting. Prizes, boss cues and rewards that land on the same tap stay whole.
    const bus = key === 'music' ? music : priority >= 3 ? fx : combat;
    const src = ctx.createBufferSource(), gain = ctx.createGain();
    src.buffer = data;
    src.connect(gain).connect(bus);
    const v: Voice = { key, src, gain, priority, clean() {
      src.onended = null;
      src.disconnect();
      gain.disconnect();
      active.delete(v);
    }};
    src.onended = v.clean;
    active.add(v);
    return v;
  }

  function fade(v: Voice, time: number) {
    const now = ctx.currentTime;
    v.priority = -1;
    v.gain.gain.cancelScheduledValues(now);
    v.gain.gain.setTargetAtTime(0, now, time/6);
    v.src.stop(now + time);
  }

  function play(key: Effect, count = 1, loop = false) {
    if (!sfxLevel) return;
    const now = ctx.currentTime;
    if (now - (last.get(key) ?? -1) < (spacing[key] ?? .055)) return;
    let occupied = 0;
    for (const v of active) if (v.key === key && ++occupied >= 2) return;
    // One falling clatter for a whole volley, sharing the single-kill cooldown and voice cap.
    const sample = key === 'death' && count >= 3 ? 'wreckage' : key;
    let data = buffers.get(sample);
    if (!data) {
      // A sound that cannot be made is a moment of silence, never the end of a battle. The next time it is tried again.
      try { data = buffer(sound(sample)); } catch { return; }
      buffers.set(sample, data);
    }
    // A held whistle starts for every warhead, and would keep the music pumping.
    const special = !loop && duck.has(key);
    const priority = alerts.has(key) ? 5 : rewards.has(key) ? 4 : protectedCues.has(key) ? 3
      : loop ? 2 : quiet.has(key) ? 0 : 1;
    const v = voice(key, data, priority);
    if (!v) return;
    last.set(key, now);
    if (alerts.has(key) && !loop) {
      combatRecover = Math.max(combatRecover, now + data.duration*.86);
      combat.gain.cancelScheduledValues(now);
      combat.gain.setTargetAtTime(alertMix.combat, now, alertMix.attack);
      combat.gain.setTargetAtTime(1, combatRecover, .095);
    }
    if (special) {
      recover = Math.max(recover, now + data.duration*.75);
      dip.gain.cancelScheduledValues(now);
      dip.gain.setTargetAtTime(alertMix.music, now, .012);
      dip.gain.setTargetAtTime(1, recover, .17);
    }
    v.src.loop = loop;
    v.src.playbackRate.value = special || loop ? 1 : .977 + Math.random()*.046;
    if (key === 'whistle' && !loop) v.src.playbackRate.setTargetAtTime(.5, now, .7);
    v.gain.gain.value = loop ? 0 : special || sample === 'wreckage' ? 1 : 1 + Math.min(.48, (count-1)*.08);
    if (loop) v.gain.gain.setTargetAtTime(1, now, .014);
    v.src.start();
    return v;
  }

  // Follow the two closest warheads by height. Kills can shuffle pool slots every tick.
  const heights = [0, 0];
  function whistles(enemies: RenderFrame['state']['enemies'] | undefined) {
    heights.fill(0);
    if (enemies) for (let i = 0; i < enemies.count; i++) {
      const y = enemies.y[i]!;
      if (enemies.kind[i] !== warhead || y < whistleLine) continue;
      if (y > heights[0]!) { heights[1] = heights[0]!; heights[0] = y; }
      else if (y > heights[1]!) heights[1] = y;
    }
    let playing = 0;
    for (const v of active) {
      if (v.key !== 'whistle' || !v.src.loop || v.priority < 0) continue;
      const y = heights[playing++];
      if (y) tune(v, y);
      else fade(v, .045);
    }
    while (heights[playing]) {
      const v = play('whistle', 1, true);
      if (!v) break;
      tune(v, heights[playing++]!);
    }
  }

  function tune(v: Voice, y: number) {
    const fall = (y - whistleLine) / (TUNING.baseLine - whistleLine);
    v.src.playbackRate.setTargetAtTime(1.35 - .88 * fall, ctx.currentTime, .04);
  }

  /** Another stage starts its music from the first bar. */
  function move(to: number) {
    if (to === stage) return;
    stage = to;
    cursors.menu = cursors.battle = cursors.boss = 0;
    bar = undefined;
    track = undefined;
  }

  function frame({state: s, events, paused, speed}: RenderFrame) {
    if (config !== s.config) {
      config = s.config;
      main = mainVoice(config);
    }
    if (s.config.stage) move(s.config.stage);
    danger = Math.min(1, (s.wave-1)/Math.max(1, TUNING.waves-1) + .72*(1-s.hp/s.maxHp));
    // A restored run starts paused with its entire deck. No pick or late combat cue was earned now.
    if (paused || !sfxLevel) {
      cards = s.cards.length;
      if (paused) stopLoops();
      return;
    }
    batch.clear();
    for (const event of events) {
      const k = cue(event, (s.boss?.trait.count ?? 0) > 0, main);
      if (k) batch.set(k, (batch.get(k) ?? 0)+1);
    }
    // Make room for the skill or kill transient when several ticks land together.
    if (speed === 4) {
      if (batch.has('death') || batch.has('elite') || batch.has('crack')) batch.delete('hit');
      if (batch.has('large')) batch.delete('medium');
      if (batch.has('large') || batch.has('medium')) batch.delete('small');
    }
    // A second draft can open immediately without a draft-close event.
    if (s.cards.length > cards && !batch.has('fusion')) play('pick');
    cards = s.cards.length;
    const live = s.phase === 'combat';
    whistles(live ? s.enemies : undefined);
    for (const k of loops) {
      const w = s.weapons.find((w,i) => (i === 0 && main ? main : w.weapon) === k && (w.targets.length || w.end));
      let current: Voice | undefined;
      for (const v of active) if (v.key === k && v.src.loop && v.priority >= 0) current = v;
      if (live && (w || batch.has(k))) {
        current ??= play(k, 1, true);
        if (current && (k === 'lance-laser' || k === 'prism-splitter'))
          current.src.playbackRate.setTargetAtTime(1 + .86*(w?.ramp ?? 0), ctx.currentTime, .036);
      } else if (current) fade(current, .075);
    }
    for (const [k, n] of batch) if (!held.has(k)) play(k, n);
  }

  function stereo([left, right]: readonly [Float32Array, Float32Array], hz: number) {
    const b = ctx.createBuffer(2, left.length, hz);
    b.getChannelData(0).set(left);
    b.getChannelData(1).set(right);
    return b;
  }

  /** The next bar is played into its buffer a little at every call, then queued against audio time. */
  function schedule(name: Scene, wanted: Track) {
    const now = ctx.currentTime;
    if (name !== scene || wanted !== track) {
      for (const v of active) {
        if (v.priority < 0) continue;
        if (v.key === 'music') fade(v, .7);
        else if (name === 'menu' && v.src.loop) fade(v, .09);
      }
      scene = name;
      track = wanted;
      index = cursors[name];
      bar = undefined;
      next = now + .05;
      due = now + .9;
    }
    if (!musicLevel || next > now + 6) return;
    echo.buffer ??= stereo(room(ctx.sampleRate), ctx.sampleRate);
    bar ??= perform(write(wanted, name, index, danger, stage));
    const until = performance.now() + SLICE_MS;
    if (!bar.work(() => now >= due || performance.now() < until) || next > now + .8) return;
    const v = voice('music', stereo(bar.channels, rate), 4);
    next = Math.max(next, now + .03);
    v?.src.start(next);
    next += bar.seconds;
    due = next - .3;
    cursors[name] = ++index;
    bar = undefined;
  }

  function stopLoops() {
    for (const v of active) if (v.src.loop && v.priority >= 0) fade(v, .045);
  }

  return {
    play, frame, schedule, move, stopLoops,
    get voices() { return active.size; },
    volumes(s: number, m: number) {
      if (s === sfxLevel && m === musicLevel) return;
      sfxLevel = s;
      musicLevel = m;
      if (!m) { bar = undefined; track = undefined; }
      for (const v of active) {
        if (v.priority >= 0 && !(v.key === 'music' ? m : s)) fade(v, .012);
      }
      fx.gain.setTargetAtTime(s, ctx.currentTime, .022);
      music.gain.setTargetAtTime(m, ctx.currentTime, .045);
    },
  };
}
