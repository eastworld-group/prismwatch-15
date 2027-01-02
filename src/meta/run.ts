import { FAMILY_IDS, ITEM_TIERS, type Command, type Outfit, type RunConfig } from '../contracts';
import type { Box } from './save';

// Raise this whenever the simulation or its data changes a replay's outcome.
export const REPLAY_VERSION = 11;
const KEY = import.meta.env?.MODE === 'trial' ? 'prismwatch.run.v15' : 'prismwatch.run';

// The previous client can clear KEY after failing to replay a newer battle.
// Mirror new checkpoints until the player finishes, leaves permanently or resets.
const RECOVERY = KEY + '.recovery';

export interface StoredRun {
  readonly version: number;
  readonly config: RunConfig;
  readonly commands: readonly Command[];
  readonly tick: number;
  readonly wave: number;
  readonly hash: number;
  /** What the robot looked like when the run began. */
  readonly outfit?: Outfit;
}

function sum(text: string) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return (h >>> 0).toString(36);
}

export function storeRun(box: Box, run: StoredRun): boolean {
  try {
    // Only aim is frequent. Its sequence number is its position in the log.
    const commands = run.commands.map((c, i) => c.kind === 'aim' && c.seq === i ? [c.tick, c.x, c.y] : c);
    const body = JSON.stringify({ ...run, commands });
    const checkpoint = `${sum(body)}.${body}`;
    box.setItem(KEY, checkpoint);
    if (run.config.revision28) box.setItem(RECOVERY, checkpoint);
    else if (box.getItem(RECOVERY)) box.setItem(RECOVERY, '');
    return true;
  } catch { return false; }
}

function validCommand(c: Command) {
  switch (c.kind) {
    case 'aim': return Number.isSafeInteger(c.x) && Number.isSafeInteger(c.y);
    case 'speed': return c.speed === 1 || c.speed === 2 || c.speed === 4;
    case 'auto-aim': return typeof c.enabled === 'boolean';
    case 'tap': return Number.isSafeInteger(c.x) && Number.isSafeInteger(c.y) && (c.drag === undefined || c.drag === true);
    case 'pick': case 'ban': return typeof c.card === 'string';
    case 'skill': return (c.x === undefined && c.y === undefined) || (Number.isSafeInteger(c.x) && Number.isSafeInteger(c.y));
    case 'reroll': case 'skip': return true;
    default: return false;
  }
}

/** Another tab can suspend a battle after this page opened. */
export function canUpdate(box: Box, waiting: StoredRun | null): boolean {
  try { return !waiting && !box.getItem(KEY) && !box.getItem(RECOVERY); } catch { return false; }
}

export function loadRun(box: Box, onInvalid?: () => void): StoredRun | null {
  let text;
  try { text = box.getItem(KEY) || box.getItem(RECOVERY); } catch { return null; }
  if (!text) return null;
  let run = decode(text);
  // A well-formed but incompatible battle must not be silently replaced.
  const dot = text.indexOf('.');
  if (!run && (dot < 1 || sum(text.slice(dot + 1)) !== text.slice(0,dot))) {
    try {
      const backup = box.getItem(RECOVERY);
      if (backup && backup !== text) run = decode(backup);
    } catch { /* Still report the damaged checkpoint. */ }
  }
  if (!run) onInvalid?.();
  return run;
}

function decode(text: string): StoredRun | null {
  try {
    const dot = text.indexOf('.'), body = text.slice(dot + 1);
    if (dot < 1 || sum(body) !== text.slice(0, dot)) return null;
    const run = JSON.parse(body) as StoredRun & { build?: string };
    // Older saves used a bundle filename. They were made with version 1 of the rules.
    const version = run.version === undefined && typeof run.build === 'string' ? 1 : run.version;
    const { config, tick, wave, hash } = run;
    if (version !== REPLAY_VERSION || !Number.isSafeInteger(tick) || tick < 0 ||
        !Number.isSafeInteger(wave) || wave < 1 || hash !== (hash >>> 0) ||
        !Number.isSafeInteger(config.seed) || !Number.isSafeInteger(config.stage) ||
        typeof config.robot !== 'string' || typeof config.endless !== 'boolean' ||
        (config.armourAegis !== undefined && config.armourAegis !== 8 && config.armourAegis !== 9) ||
        (config.revision30 !== undefined && typeof config.revision30 !== 'boolean') ||
        (config.revision29 !== undefined && typeof config.revision29 !== 'boolean') ||
        (config.revision28 !== undefined && typeof config.revision28 !== 'boolean') ||
        (config.revision27 !== undefined && typeof config.revision27 !== 'boolean') ||
        (config.revision26 !== undefined && typeof config.revision26 !== 'boolean') ||
        (config.revision25 !== undefined && typeof config.revision25 !== 'boolean') ||
        (config.revision24 !== undefined && typeof config.revision24 !== 'boolean') ||
        (config.wish !== undefined && !FAMILY_IDS.includes(config.wish)) ||
        (config.revision23 !== undefined && typeof config.revision23 !== 'boolean') ||
        (config.revision21 !== undefined && typeof config.revision21 !== 'boolean') ||
        (config.revision20 !== undefined && typeof config.revision20 !== 'boolean') ||
        (config.mobileRevision !== undefined && typeof config.mobileRevision !== 'boolean') ||
        (config.revision18 !== undefined && typeof config.revision18 !== 'boolean') ||
        (config.revision17 !== undefined && typeof config.revision17 !== 'boolean') ||
        (config.weakPoints !== undefined && (typeof config.weakPoints !== 'boolean' || (config.weakPoints && config.tapOnly))) ||
        (config.tapOnly !== undefined && typeof config.tapOnly !== 'boolean') ||
        (config.endlessPressure !== undefined && typeof config.endlessPressure !== 'boolean') ||
        (config.gunBuild !== undefined && ![0, 1, 2].includes(config.gunBuild)) ||
        (config.barrelTier !== undefined && !ITEM_TIERS.includes(config.barrelTier)) ||
        (config.gunTier !== 0 && !ITEM_TIERS.includes(config.gunTier)) || !Number.isSafeInteger(config.ascension) ||
        !Array.isArray(config.loadout) || !config.loadout.length || !Array.isArray(config.effects) ||
        !Array.isArray(config.turrets) || !Array.isArray(run.commands)) return null;

    const commands: Command[] = [];
    let last = 0, lastSeq = -1;
    for (const entry of run.commands) {
      if (Array.isArray(entry) && entry.length !== 3) return null;
      // Match Session's property order too. The hash includes pending commands as JSON.
      const c: Command = Array.isArray(entry)
        ? { kind: 'aim', x: entry[1], y: entry[2], tick: entry[0], seq: commands.length }
        : entry;
      if (!validCommand(c) || !Number.isSafeInteger(c.seq) || c.seq <= lastSeq || !Number.isSafeInteger(c.tick) ||
          c.tick < last || c.tick > tick) return null;
      commands.push(c);
      last = c.tick;
      lastSeq = c.seq;
    }
    return { ...run, version, commands };
  } catch { return null; }
}

export function clearRun(box: Box): void {
  try { box.setItem(RECOVERY, ''); box.setItem(KEY, ''); } catch { /* Storage unavailable. */ }
}
