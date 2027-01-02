import { BOSS_NOTICE } from '../data/arrival';
import type { Command, CommandBody, CreateSim, GameUi, GameView, RenderFrame, Replay, RunConfig, RunResult, Sim, SimEvent, SimState, Speed, UiActions } from '../contracts';
import { endlessPay, heldWaves } from '../data/tour';
import { bossFocus } from '../data';
import { FixedClock } from '../render/clock';
import { outfit, power } from '../meta/config';
import { BattleLog, recordRun, reopenRun, type HistoryRun, type HistorySnapshot } from '../meta/history';
import { loadSave, type Box } from '../meta/save';
import { REPLAY_VERSION } from '../meta/run';

/** Includes the two hit stops in the 3.4 second explosion and a possible preceding hold. */
export const WIN_SECONDS = 3.9;

// Access localStorage only inside guarded Box calls, including the property lookup.
const device: Box = { getItem: k => localStorage.getItem(k), setItem: (k, v) => localStorage.setItem(k, v) };

export interface SessionOptions {
  readonly storage?: Box;
  /** Phones can suspend frame delivery without sending a page lifecycle event. */
  readonly mobile?: boolean;
  readonly createSim: CreateSim;
  readonly newRun: () => RunConfig;
  /** Read at the start of every run, since the player can change them in the menu. */
  readonly settings: () => { readonly speed: Speed; readonly autoAim?: boolean };
  /** Called once when a run is won or lost. */
  readonly onResult: (result: RunResult) => void;
  readonly onLeave: () => void;
  /** Includes the initial wave during construction. Ignore snapshots while showing Home. */
  readonly onSnapshot?: (run: HistorySnapshot | null) => void;
  /** Every frame, for sound. The events are borrowed. */
  readonly onFrame?: (frame: RenderFrame, seconds: number) => void;
  /** Only what the player just changed. The menu may have changed the other one. */
  readonly onSettings?: (settings: { speed?: Speed; autoAim?: boolean }) => void;
}

/**
 * Joins the pure sim, the clock, the player's input, the picture and the menus.
 * Nothing else in the game talks across those borders.
 */
export class Session {
  private sim!: Sim;
  private log!: BattleLog;
  private gear!: Pick<HistoryRun, 'form' | 'build' | 'power'>;
  private readonly storage: Box;
  private readonly clock = new FixedClock();
  private speed: Speed = 1;
  private autoAim = true;
  private paused = false;
  private warning = 0;
  private interlude: { left: number; field: Readonly<SimState>; canvas: Readonly<SimState> } | null = null;
  private defeat: Readonly<SimState> | null = null;
  private seq = 0;
  private commands: Command[] = [];
  private readonly events: SimEvent[] = [];
  private resultShown = false;
  private left = false;
  private restoring: Sim | null = null;
  private view: (GameView & { wake?(): void }) | null = null;
  private ui: GameUi | null = null;

  constructor(private readonly options: SessionOptions) {
    this.storage = options.storage ?? device;
    this.begin();
  }

  readonly actions: UiActions = {
    send: (body) => {
      if (this.restoring || this.left || this.interlude || this.resultShown) return;
      if (body.kind === 'speed') return this.actions.setSpeed(body.speed);
      // A release can arrive after interruption, before the paused UI gets a frame.
      if (this.paused && (this.options.mobile || body.kind !== 'auto-aim')) return;
      this.send(body);
      if (body.kind === 'auto-aim') { this.autoAim = body.enabled; this.options.onSettings?.({ autoAim: body.enabled }); }
    },
    setSpeed: (speed) => {
      if (this.restoring || this.left || this.interlude || this.resultShown || speed === this.speed || (this.options.mobile && this.paused)) return;
      this.speed = speed;
      this.send({ kind: 'speed', speed });
      this.options.onSettings?.({ speed });
    },
    setPaused: (paused) => {
      if (this.restoring || this.left || this.resultShown) return;
      if (paused) this.pause();
      else { this.paused = false; this.clock.reset(); }
      this.view?.wake?.();
    },
    restart: () => {
      // Home constructs an idle session at tick zero before the first Play.
      if (!this.left && !this.resultShown && this.state.tick > 0) this.remember();
      this.begin();
      this.view?.reset();
      this.ui?.reset();
      this.view?.wake?.();
    },
    cashOut: () => {
      if (!this.paused || this.restoring || this.left || this.resultShown || !this.sim.state.config.endless) return;
      const result = this.sim.result(true);
      if (!result?.cashedOut) return;
      this.left = true;
      this.ui?.hide?.();
      this.complete(result);
    },
    leave: () => {
      if (this.left) return;
      this.restoring = null;
      this.paused = true;
      this.clock.reset();
      // The run waits. It ends only when it is won, lost, or a new one begins.
      const hash = this.snapshot();
      if (!this.resultShown) this.remember(undefined, hash ?? this.hash);
      this.left = true;
      this.options.onLeave();
    },
  };

  attach(view: GameView, ui: GameUi): void {
    this.view = view;
    this.ui = ui;
    view.onFrame = (seconds) => this.frame(seconds);
  }

  /** Everything needed to play this run again exactly. */
  replay(): Replay {
    return { version: 1, config: this.sim.state.config, commands: [...this.commands] };
  }

  get state() {
    return this.interlude?.field ?? this.sim.state;
  }

  get hash(): number {
    return this.sim.hash();
  }

  private launchGear(run?: HistorySnapshot) {
    const save = loadSave(this.storage);
    const { form, build } = run?.outfit ?? outfit(save);
    this.gear = { form, build, power: run?.startingPower ?? power(save) };
  }

  private remember(result?: RunResult, waiting?: number) {
    const { config, wave, enemies, boss } = this.sim.state;
    const { taken, seconds } = this.log;
    const at = !config.endless && boss && !boss.mini ? enemies.id.indexOf(boss.id) : -1;
    const bossLeft = result ? result.bossLeft ?? null : at < 0 ? null : enemies.hp[at]! / enemies.maxHp[at]!;
    recordRun(this.storage, { ...this.gear, stage: config.stage, endless: config.endless, robot: config.robot,
      main: config.loadout[0]!, won: !!result?.won, left: !result, ...(result?.cashedOut && { cashedOut: true }), wave, bossLeft, seconds, speed: this.speed,
      taken, passed: this.log.passedAtExit(this.sim.state),
      hurtBy: result?.hurtBy, damageByWeapon: result?.damageByWeapon }, waiting);
  }

  private snapshot(): number | undefined {
    const { tick, wave, config, phase } = this.state;
    if (!this.options.onSnapshot || phase === 'won' || phase === 'lost') return;
    const hash = this.hash;
    this.options.onSnapshot({ version: REPLAY_VERSION, config, tick, wave, hash, startingPower: this.gear.power, commands: [...this.commands] });
    return hash;
  }

  async resume(run: HistorySnapshot): Promise<boolean> {
    if (this.restoring || run.version !== REPLAY_VERSION || !Number.isSafeInteger(run.tick) || run.tick < 0) return false;
    let sim: Sim;
    try { sim = this.options.createSim(run.config); } catch { return false; }
    this.restoring = sim;
    try {
      const { state } = sim, discarded: SimEvent[] = [];
      const log = new BattleLog();
      let speed: Speed = 1, autoAim = true, index = 0;
      let deadline = performance.now() + 10;
      while (state.tick < run.tick || index < run.commands.length) {
        if (performance.now() >= deadline) {
          await new Promise(resolve => setTimeout(resolve, 0));
          if (this.restoring !== sim) return false;
          deadline = performance.now() + 10;
        }
        const command = run.commands[index];
        if (command && command.tick === state.tick) {
          const draft = state.phase === 'draft';
          sim.send(command);
          index++;
          if (command.kind === 'speed') speed = command.speed;
          if (command.kind === 'auto-aim') autoAim = command.enabled;
          // Draft actions apply immediately. Combat inputs at the saved tick stay queued.
          if (!draft) continue;
        } else if (state.phase !== 'combat' || state.tick >= run.tick || (command && command.tick < state.tick)) {
          return false;
        }
        log.step(state, speed, command);
        sim.step();
        sim.drainEvents(discarded);
        discarded.length = 0;
      }
      if (state.tick !== run.tick || state.wave !== run.wave || sim.result() || sim.hash() !== run.hash) return false;
      this.launchGear(run);
      this.log = log;
      reopenRun(this.storage, run.hash);
      this.sim = sim;
      this.commands = [...run.commands];
      this.seq = (this.commands.at(-1)?.seq ?? -1) + 1;
      this.speed = speed;
      this.autoAim = autoAim;
      this.warning = 0; this.interlude = this.defeat = null;
      this.paused = true;
      this.left = false;
      this.resultShown = false;
      this.events.length = 0;
      this.clock.reset();
    } catch { return false; }
    finally { if (this.restoring === sim) this.restoring = null; }
    // What was chosen in the menu since then counts.
    const chosen = this.options.settings();
    if (chosen.speed !== this.speed) this.send({ kind: 'speed', speed: this.speed = chosen.speed });
    if ((chosen.autoAim ?? true) !== this.autoAim) this.send({ kind: 'auto-aim', enabled: this.autoAim = !this.autoAim });
    this.view?.reset();
    this.ui?.reset();
    return true;
  }

  private begin(): void {
    this.left = false;
    this.restoring = null;
    this.warning = 0; this.interlude = this.defeat = null;
    ({ speed: this.speed, autoAim: this.autoAim = true } = this.options.settings());
    this.sim = this.options.createSim(this.options.newRun());
    this.launchGear();
    this.log = new BattleLog();
    this.commands = [];
    this.seq = 0;
    this.events.length = 0;
    this.paused = false;
    this.resultShown = false;
    this.clock.reset();
    this.send({ kind: 'speed', speed: this.speed });
    this.send({ kind: 'auto-aim', enabled: this.autoAim });
    this.snapshot();
  }

  private send(body: CommandBody): void {
    // The next step runs the tick shown now, so that is the one a command belongs to.
    const command: Command = { ...body, tick: this.sim.state.tick, seq: this.seq++ };
    this.commands.push(command);
    this.sim.send(command);
    // A draft choice must show at once, not on the next due tick.
    if (this.sim.state.phase === 'draft') { this.stepOnce(command); this.view?.wake?.(); }
  }

  /** False ends the frame here: a draft has opened, or a boss begins to warn and the rest must run at x1. */
  private stepOnce(command?: Command): boolean {
    const { state } = this.sim, { wave, phase, boss } = state, warned = bossFocus(state);
    this.log.step(state, this.speed, command);
    this.sim.step();
    this.sim.drainEvents(this.events);
    if (state.wave !== wave || phase === 'draft' || state.phase === 'draft') this.snapshot();
    if (!boss && state.boss?.duel && !state.boss.mini && !this.restoring) {
      this.warning = BOSS_NOTICE;
      return false;
    }
    return state.phase === 'combat' && (!boss || !!state.boss) && (warned || !bossFocus(state));
  }

  private exit(boss: NonNullable<SimState['boss']>): void {
    const { state } = this.sim;
    const death = this.events.some(e => e.kind === 'boss-death' || (e.kind === 'death' && e.id === boss.id));
    // A draft puts Phaser to sleep. Let Rusty cheer without running banners or beams.
    const field = { ...state, phase: 'combat' as const, draft: null };
    this.interlude = { left: death ? (boss.mini ? 2.35 : WIN_SECONDS) : 1.45, field,
      canvas: death ? { ...field, phase: 'won' } : field };
  }

  /** Only the killer stays on screen. A bolt also has a null enemy, but lands at its own x. */
  private loss(state: Readonly<SimState>): Readonly<SimState> {
    const { boss, enemies } = state;
    if (!boss) return state;
    const hit = this.events.find(e => e.kind === 'base-hit' && e.hp <= 0);
    if (hit?.kind === 'base-hit' && (hit.enemy === boss.boss ||
      (hit.enemy === null && hit.x === enemies.x[enemies.id.indexOf(boss.id)]))) return state;
    return { ...state, boss: null };
  }

  private complete(result: RunResult) {
    this.resultShown = true;
    // Pay first. If the phone kills the page in between, the checkpoint is still there, and a run is never paid twice.
    this.options.onResult(result);
    this.options.onSnapshot?.(null);
    this.remember(result);
  }

  // Field and block rewards usually stay still across many rendered frames.
  private quote?: { revision21: boolean; stage: number; waves: number; coins: number; blocked: number; total: number };
  private cashOutValue() {
    const state = this.sim.state;
    if (!state.config.endless) return;
    const waves = heldWaves(state);
    if (waves <= 0) return;
    const { config: { stage }, coins } = state, blocked = this.sim.blocked ?? 0;
    const q = this.quote, revision21 = !!state.config.revision21;
    if (q && q.revision21 === revision21 && q.stage === stage && q.waves === waves && q.coins === coins && q.blocked === blocked) return q.total;
    const { total } = endlessPay(stage, waves, coins, blocked, state.config.revision21);
    this.quote = { revision21, stage, waves, coins, blocked, total };
    return total;
  }

  private pause(): void {
    this.paused = true;
    this.clock.reset();
    this.snapshot();
  }

  private frame(seconds: number): RenderFrame {
    const state = this.sim.state;
    if (this.restoring) return { state, alpha: 1, events: [], speed: this.speed, paused: true };
    // Phaser resets its delta on intentional wakes. A multi-second gap during
    // play means the player missed the picture. Save before spending any ticks.
    if (this.options.mobile && seconds >= 2 && !this.paused && !this.resultShown && state.phase === 'combat') this.pause();
    const elapsed = this.paused ? 0 : Math.min(seconds, 0.05);
    if (this.interlude && (this.interlude.left -= elapsed) <= 0) this.interlude = null;
    this.warning = Math.max(0, this.warning - elapsed);
    if (!this.paused && !this.interlude && !this.warning && state.phase === 'combat') {
      // Leave time for gestures even at x4.
      const boss = state.boss;
      this.clock.speed = bossFocus(state) ? 1 : this.speed;
      this.clock.advance(seconds, () => this.stepOnce());
      if (boss && !state.boss && (this.sim.state.phase === 'combat' || this.sim.state.phase === 'draft')) this.exit(boss);
    } else this.clock.reset();

    const endlessCoins = this.cashOutValue();
    const info = { ...(endlessCoins !== undefined && { endlessCoins }), speed: this.speed, paused: this.paused, fps: this.view?.fps ?? 0, presenting: !!this.interlude && !this.paused };
    if (!this.left) this.ui?.update(this.state, info);
    if (state.phase === 'lost') this.defeat ??= this.loss(state);
    const result = !this.resultShown && (state.phase === 'won' || state.phase === 'lost') && this.sim.result();
    if (result) this.complete(result);
    const frame: RenderFrame = { state: this.defeat ?? this.interlude?.canvas ?? state, alpha: !this.interlude && state.phase === 'combat' && !this.paused ? this.clock.alpha : 1, events: this.takeEvents(), speed: this.speed, paused: this.paused, cheer: !!this.interlude && !this.defeat };
    this.options.onFrame?.(frame, elapsed);
    return frame;
  }

  /** Hands over this frame's events. The array is reused, so the view must not keep it. */
  private readonly handed: SimEvent[] = [];
  private takeEvents(): readonly SimEvent[] {
    this.handed.length = 0;
    for (const e of this.events) this.handed.push(e);
    this.events.length = 0;
    return this.handed;
  }
}
