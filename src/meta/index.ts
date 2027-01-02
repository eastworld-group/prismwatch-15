import type { Meta, Save } from '../contracts';
import { CRATES_KEPT } from '../data';
import { apply } from './actions';
import { runConfig } from './config';
import { payAchievements } from './counts';
import { releaseHistory } from './history';
import { infoFor } from './info';
import { finishRun, openCrate } from './rewards';
import { generationOf } from './progression';
import { PAID } from './validate';
import { fromText, initialSave, newSave, readSave, rescue, storeSave, toText, type Box } from './save';

export { apply, finishRun, runConfig };

type Change<T> = (from: Save) => { save: Save; value: T } | null;

export function createMeta(box: Box): Meta {
  // If optional history filled the last of the quota, evict it and retry progress first.
  const persist = (value: Save) => storeSave(box, value) || (releaseHistory(box) && storeSave(box, value));
  const first = initialSave(box);
  let damaged = first.save || !first.readable ? null : rescue(box);
  // The list of old runs gives way to the damaged text.
  if (damaged && !damaged.kept && releaseHistory(box)) damaged = rescue(box);
  let save = first.save ?? damaged?.save ?? { ...newSave(), earnSpeed: true as const }, info = infoFor(save);
  let saved = first.readable;
  if (first.empty && first.save) {
    save = { ...save, revision: 1 };
    saved = persist(save);
  }
  if (damaged?.save) {
    save = { ...save, revision: save.revision + 1 };
    saved = persist(save);
  }
  let stored = saved ? save.revision : -1;
  const waiting: Change<unknown>[] = [];

  function sync() {
    const now = readSave(box);
    if (now.save && now.save.revision > stored) {
      save = now.save;
      stored = save.revision;
      for (const change of waiting) save = change(save)?.save ?? save;
      info = infoFor(save);
    }
    return now.readable;
  }

  function commit<T>(change: Change<T>): T | null {
    const readable = sync(), next = change(save);
    if (!next) return null;
    save = { ...next.save, revision: Math.max(0, stored) + 1 };
    info = infoFor(save);
    saved = readable && persist(save);
    if (saved) { stored = save.revision; waiting.length = 0; }
    else waiting.push(change);
    meta.onChange?.();
    return next.value;
  }

  const meta: Meta = {
    get save() { return save; },
    get info() { return info; },
    get saved() { return saved; },
    trouble: damaged && (damaged.save ? 'rescued' : damaged.kept ? 'kept' : 'lost'),
    onChange: null,
    onReplaced: null,
    act(action) {
      const done = commit(from => {
        const next = apply(from, action);
        if (!next) return null;
        if (action.kind !== 'reset') payAchievements(next);
        return { save: next, value: true };
      }) ?? false;
      if (done && action.kind === 'reset') meta.onReplaced?.();
      return done;
    },
    openCrate: crate => commit(from => {
      const opened = openCrate(from, crate);
      if (!opened) return null;
      payAchievements(opened.save);
      return { save: opened.save, value: opened.drops };
    }),
    runConfig: options => runConfig(save, options),
    finish: ((result, run) => commit(from => {
      if (generationOf(result.config) !== generationOf(from)) return null;
      if (run !== undefined && from.paid.includes(run)) return null;
      const { save: next, rewards } = finishRun(from, result);
      return { save: run === undefined ? next : { ...next, paid: [run, ...from.paid].slice(0, PAID) }, value: rewards };
    })) as Meta['finish'],
    exportText: () => toText(save),
    importText(text) {
      const found = fromText(text);
      const done = !!found && !!commit(from => {
        // Restoring a backup must not undo a reset in this browser.
        const generation = Math.max(generationOf(from), generationOf(found));
        // More unopened chests than anybody has means the text was changed by hand.
        const crates = Object.fromEntries(Object.entries(found.crates).map(([crate, n]) => [crate, Math.min(CRATES_KEPT, n)])) as Save['crates'];
        return { save: { ...found, crates, ...(generation && { generation }) }, value: true };
      });
      if (done) meta.onReplaced?.();
      return done;
    },
  };
  return meta;
}
