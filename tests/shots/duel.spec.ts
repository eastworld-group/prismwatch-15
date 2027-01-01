import { expect, test } from '@playwright/test';
import { createMeta } from '../../src/meta';
import { createSim } from '../../src/sim';
import { planOf, spend } from '../../tools/bots/career';
import { simulate, type Trace } from '../../tools/bots/play';
import { open, shot } from './help';

test('Rivetmaw auto at x4 breaks a valve and takes a slam without taps', async ({ page }, info) => {
  test.setTimeout(90_000);
  // Earn the first weapon and choose the same cards as the hands-free bot.
  const box = new Map<string, string>();
  const meta = createMeta({ getItem: k => box.get(k) ?? null, setItem: (k, v) => { box.set(k, v); } });
  meta.finish(simulate(createSim, 'lazy', meta.runConfig({ seed: 3001, stage: 1, endless: false }), 4));
  spend(meta, planOf(1));
  const trace: Trace = { taken: [], offered: [], seconds: 0 };
  simulate(createSim, 'lazy', meta.runConfig({ seed: 3002, stage: 1, endless: false }), 4, trace);
  await page.addInitScript(entries => { for (const [k, v] of entries) localStorage.setItem(k, v); }, [...box]);
  const errors = await open(page, 'test&seed=3002');
  const result = await page.evaluate(cards => {
    const session = window.session, s = session.state;
    const run = session as unknown as { stepOnce(): void };
    session.actions.setPaused(false);
    session.actions.setSpeed(4);
    let before = 0, blocked = false, landed = false;
    for (let n = 0; n < 22000 && !landed && (s.phase === 'combat' || s.phase === 'draft'); n++) {
      if (s.draft) session.actions.send({ kind: 'pick', card: cards.shift()! });
      else run.stepOnce();
      if (!s.boss?.duel) continue;
      if (!before) before = s.hp;
      if (s.boss.stunned && before === s.hp) blocked = true;
      if (s.boss.duel.round === 2 && s.hp < before) landed = true;
    }
    return { blocked, landed, auto: s.aim.auto, speed: s.aim.speed };
  }, trace.taken);
  expect(result).toEqual({ blocked: true, landed: true, auto: true, speed: 4 });
  await page.screenshot(shot(info, 'jaw-slam'));
  expect(errors).toEqual([]);
});
