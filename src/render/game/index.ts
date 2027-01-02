import { visibleGear } from '../../art/equipment';
import Phaser from 'phaser';
import { lookOf, opalOf } from '../../art/pixel/looks';
import { getOutfitArt, outfitKey } from '../../art/registry';
import { FIELD_H, FIELD_W } from '../../contracts/ids';
import type { GameView, Outfit } from '../../contracts/view';
import { lookNamed } from './city';
import { clamp, extent, settings } from './paint';
import { backing } from './pixels';
import { BattleScene, type Costume } from './scene';

const costume = (outfit: Outfit, look: string, stage: number | null): Costume => {
  // In battle the weapons are bolted on one by one, as the run hands them out.
  const bare: Outfit = { ...outfit, weapons: [] };
  const rusty = lookOf(outfit);
  return { gear: visibleGear(outfit), art: getOutfitArt(bare), key: outfitKey(bare), partner: outfit.partner, look: lookNamed(look), rusty, opal: opalOf(outfit, rusty), stage };
};
/** Shown until the first `prepare`. */
const BARE: Outfit = {
  form: 1, robot: null, build: null,
  items: { gun: null, pack: null, armour: null, core: null, helmet: null, glove: null },
  weapons: [], partner: null,
};

/** What the player may turn down. It works at once, also in the middle of a battle. `effects` fades weapon light from 0.3 to 1, never enemies or warnings. */
export function setViewSettings(next: { readonly flashes?: boolean; readonly effects?: number; readonly largeText?: boolean; readonly steady?: boolean }): void {
  if (next.steady !== undefined) settings.steady = next.steady;
  if (next.flashes !== undefined) settings.flashes = next.flashes;
  if (next.largeText !== undefined) settings.largeText = next.largeText;
  if (next.effects !== undefined) settings.effects = clamp(next.effects, 0.3, 1);
}

/** Draws the battle inside `parent`, a box between 9:16 and 9:20. It asks for a frame through `onFrame`. */
export function createGameView(parent: HTMLElement, behindMenu = false): GameView & { prepare(outfit: Outfit, look: string, stage?: number): Promise<void>; show(): void; hide(): void; wake(): void; readonly quads: Readonly<Record<string, number>> } {
  // How fine the soft drawings are painted. Above 2 it costs graphics memory and is hard to see. The canvas itself is as fine as the screen.
  const ratio = Math.min(Math.max(window.devicePixelRatio || 1, 1), 2);
  let game: Phaser.Game | null = null, scene: BattleScene | null = null;
  let done!: () => void, failed!: (error: unknown) => void;
  const ready = new Promise<void>((resolve, reject) => { done = resolve; failed = reject; });

  let covered = behindMenu, fitting = false;
  /** One pixel of the canvas is one pixel of the screen, or a whole share of it, so the sprites stay even. */
  function fit() {
    if (!game) return;
    const box = parent.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
    if (!box.width || !box.height) return;
    const device = Math.max(1, Math.round(box.width * dpr)), width = backing(device / dpr, dpr), k = width / device, height = Math.round(Math.round(box.height * dpr) * k);
    if (game.scale.width !== width || game.scale.height !== height) game.scale.resize(width, height);
    const { style } = game.canvas, left = (Math.round(box.left * dpr) - box.left * dpr) / dpr, top = (Math.round(box.top * dpr) - box.top * dpr) / dpr;
    style.width = `${device / dpr}px`; style.height = `${height / k / dpr}px`;
    // Phaser fires resize before the CSS width is applied. Use the final
    // ratio so a supersampled phone canvas cannot hide the boss bar under the HUD.
    extent.pixels = device / dpr / FIELD_W;
    style.transform = left || top ? `translate(${left}px, ${top}px)` : '';
  }
  // Phaser 4 wakes with a synchronous tick. Discard time spent reading the menu.
  function wake() {
    if (!game || covered || game.loop.running || document.hidden) return;
    fitting = true;
    fit();
    fitting = false;
    game.loop.resetDelta();
    game.loop.wake();
  }
  const sizes = new ResizeObserver(() => { if (!game || game.loop.running) { fitting = true; fit(); fitting = false; } else wake(); });
  const view = {
    wake,
    show() { covered = false; wake(); },
    hide() { covered = true; game?.loop.sleep(); },
    ready,
    onFrame: null as GameView['onFrame'],
    /** Quads drawn in the last frame by layer, for the test page. */
    get quads() { return scene?.quads ?? {}; },
    get fps() { return game?.loop.actualFps ?? 0; },
    async prepare(outfit: Outfit, look: string, stage?: number) {
      await ready;
      await scene?.dress(costume(outfit, look, stage ?? null));
    },
    reset() {
      scene?.reset();
    },
    destroy() {
      sizes.disconnect();
      document.removeEventListener('visibilitychange', wake);
      game?.destroy(true);
      game?.loop.wake(); // destruction runs on the next tick
      game = null; scene = null;
    },
  };

  scene = new BattleScene(costume(BARE, 'night', null), ratio, {
    frame: (seconds) => {
      const frame = view.onFrame?.(seconds) ?? null;
      // sleep cancels the next request, leaving this frame to finish rendering.
      if (behindMenu && (frame?.paused || frame?.state.phase === 'draft')) game?.loop.sleep();
      return frame;
    },
    ready: () => {
      if (!game) return;
      fit();
      if (covered) game.loop.sleep();
      sizes.observe(parent);
      // Phaser empties the canvas whenever the window changes, even at the same size.
      game.scale.on(Phaser.Scale.Events.RESIZE, () => { if (!fitting) requestAnimationFrame(wake); });
      game.renderer.on(Phaser.Renderer.Events.RESTORE_WEBGL, wake);
      document.addEventListener('visibilitychange', wake);
      done();
    },
    // Leaving before the drawings are ready is not a failure.
    failed: (error) => { if (game) { game.loop.sleep(); failed(error); } },
  });
  try {
    game = new Phaser.Game({
      type: Phaser.WEBGL,
      parent,
      backgroundColor: '#07161a',
      // `fit` sizes it. A taller box gives more sky, which the scene puts above the field.
      scale: { mode: Phaser.Scale.NONE, autoCenter: Phaser.Scale.NO_CENTER, width: FIELD_W * ratio, height: FIELD_H * ratio, expandParent: false },
      // Boot starts the loop immediately after this callback. Decode the art without drawing Home.
      callbacks: { postBoot: game => { if (covered) queueMicrotask(() => game.loop.sleep()); } },
      autoFocus: false,
      banner: false,
      audio: { noAudio: true },
      input: { mouse: false, touch: false, keyboard: false, gamepad: false },
      scene,
    });
  } catch (error) {
    // No WebGL.
    failed(error);
  }
  return view;
}
