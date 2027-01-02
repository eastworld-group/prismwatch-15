import { HAIL_TEXT } from '../../data/runSkills';
import type { CrateId, Goal, GunInfo, ItemKey, Rewards, RunResult, StageId, TurretId, Unlock, WeaponId } from '../../contracts';
import { nextWorld } from '../../meta/tour';
import { buildReport, showBuilds } from './builds';
import { GUN_MASTERY, gunRecord, MEDALS } from '../../data/mastery';
import { nextChest } from '../../data/tour';
import { flagRetry } from '../game/retry';
import { wishOf, PAIRS, DRAFT, WEAPONS, familySteps, CHAPTERS, STAR_GOALS, retryAssist, CRATES, FAMILIES, LESSON, lessonOf, STAGES } from '../../data';
import { button, h, pic } from '../game/dom';
import { ICONS } from '../game/icons';
import { symbol } from './sprite';
import { chosenGoal } from '../../data/goal';
import { damageRows } from '../game/logic';
import { itemArt, living } from './art';
import { CRATE_ART } from './icons';
import { beatenBy, finalBoss, WAVES, mustChoose, runHeading, stageLook, stageName, tierOpened, wantsColour } from './logic';
import { amount, calm, coinPic, counter, cratePic, goalBar, group, keyed, weaponPic, type Ctx } from './parts';
import { betterFind, itemDef, pieceView } from './inventory';
import { wearItem } from './moment';
import { turretPic } from './wall';
import { starGoals } from './stars';
import { bossBar, sign, sky, waveLine } from './stage';

const PART_MS = 230, ROW_MS = 180;
const ROW_ICONS: Record<Unlock['kind'], string> = { trophy: ICONS.goals, stage: ICONS.right, feature: ICONS.ascension, achievement: ICONS.goals, order: ICONS.check, crate: CRATE_ART.salvage };

export interface Results {
  readonly el: HTMLElement;
  show(result: RunResult, rewards: Rewards): void;
  /** Coins or items have changed since. */
  refresh(): void;
  /** Tap anywhere: everything still counting is counted. */
  skip(): void;
  stop(): void;
  focus(): void;
}

export function createResults(ctx: Ctx, onHome: () => void, onPlay: (stage: StageId, endless: boolean) => void): Results {
  const { meta } = ctx, el = h('div', 'pm-results'), advice = h('div', 'pm-advice');
  el.hidden = true;
  const heading = h('h1');
  let finds: readonly ItemKey[] = [];
  let worn = meta.save.worn;
  let refreshPrize: (() => void) | null = null;
  heading.tabIndex = -1;
  let timers: number[] = [], finish: (() => void) | null = null, robot: HTMLElement | null = null, crateRow: HTMLElement | null = null, drawCrates: (() => void) | null = null;
  const later = (ms: number, run: () => void) => { timers.push(window.setTimeout(run, ms)); };
  const stop = () => { timers.forEach((t) => clearTimeout(t)); timers = []; finish = null; };
  const leave = (run: () => void) => () => { stop(); run(); };

  const choose = leave(() => { onHome(); ctx.chooseWeapon(); });

  function advise(): void {
    const better = betterFind(meta, finds);
    const wear = better ? keyed(button('pw-plate pw-side pm-wear-find', () => {
      finish?.();
      if (wearItem(ctx, itemDef(better).slot, better)) ctx.guard();
    }, h('span', '', pieceView(better).name), h('strong', '', 'Wear it')), 'wear-it') : null;
    advice.replaceChildren(...wear ? [wear] : []);
    advice.hidden = !wear;
  }

  function drawFind(row: HTMLElement, key: ItemKey) {
    const v = pieceView(key, ctx.meta.save.worn.gun);
    row.replaceChildren(itemArt(key), h('strong', 'pm-tier-name', v.name));
    if (v.set === chosenGoal(ctx.meta.save)) row.append(h('span', 'pm-fit-mark pm-goal-star', '★'));
    row.dataset['tier'] = String(v.tier);
  }

  function prize(gun: GunInfo, item: ItemKey, copies: number) {
    const use = keyed(button('pw-plate pw-main', () => {
      finish?.();
      // A chest opened on this page may already have upgraded the prize.
      const copy = meta.save.bag[item] ? item : meta.info.guns.find(g => g.gun === gun.gun)?.best;
      if (mustChoose(meta)) { choose(); return; }
      if (!copy || !wearItem(ctx, 'gun', copy)) return;
      ctx.refresh();
      ctx.guard();
    }, 'Try it'), 'use-it');
    refreshPrize = () => {
      const current = meta.info.guns.find(g => g.gun === gun.gun)!;
      use.disabled = current.held || !current.best || (!meta.save.worn.gun && !mustChoose(meta));
      use.textContent = current.held ? 'In use' : current.best ? 'Try it' : 'Merged away';
    };
    refreshPrize();
    const card = h('section', 'pm-new-weapon', itemArt(item),
      h('div', '', h('strong', 'pm-eyebrow', `New weapon · ${gun.type}`), h('h2', '', gun.name), copies > 1 ? h('span','pm-dim',copies+' copies') : null,
        h('strong', 'pm-focus-word', gun.word.toUpperCase()), h('p', '', gun.text)), use);
    card.dataset.set = gun.set;
    return card;
  }

  function gunReport(record: NonNullable<Rewards['mastery']>) {
    const { gun, best, previous, level, coins } = record, next = GUN_MASTERY[level];
    const { guns } = meta.info;
    const name = guns.find(g => g.gun === gun)!.type;
    const fresh = best > previous;
    const other = !next && guns.find(g => g.best && g.gun !== gun && gunRecord(meta.save, g.gun).level < GUN_MASTERY.length);
    const hint = next ? `Beat the wave ${next.wave} boss for ${next.coins} coins`
      : other ? `Try ${other.type} next · Beat wave ${GUN_MASTERY[gunRecord(meta.save, other.gun).level]!.wave}` : '';
    const progress = next ? `Mastery ${level}/${GUN_MASTERY.length}` : 'Mastered';
    return h('p', `pm-prize pm-gun-report${fresh || coins ? ' new' : ''}`, pic(ICONS.goals),
      h('span', '', h('strong', '', `${name} · ${fresh ? 'New best' : 'Best'} ${best} ${best === 1 ? 'wave' : 'waves'} held`),
        h('span', '', progress, coins ? ` · +${amount(coins)} coins` : ''),
        hint ? h('span', 'pm-dim', hint) : null));
  }

  /** Something still ahead. What can be bought or opened right now has its own button here. */
  function nextGoal(goal: Goal, stage: StageId, endless: boolean): Goal | null {
    if (goal.have < goal.need) return goal;
    const next = endless ? undefined : meta.info.milestones(stage).find((m) => !m.done);
    return next ? { text: `Clear wave ${next.wave} for a ${CRATES[next.crate].name}`, have: meta.info.stages.find((s) => s.id === stage)?.best ?? 0, need: next.wave } : null;
  }

  return {
    el,
    show(result, rewards) {
      stop();
      worn = meta.save.worn;
      refreshPrize = null;
      const { config } = result, { stage, endless } = config, opened = rewards.unlocks.find((u) => u.kind === 'stage');
      const chapter = !endless && !config.ascension && result.won && CHAPTERS.find(w => w.first <= stage && stage <= w.last);
      const mastered = chapter && rewards.stars.some(s => s.fresh) && meta.info.stages
        .filter(s => s.id >= chapter.first && s.id <= chapter.last)
        .every(s => s.won && s.stars.filter(Boolean).length === STAR_GOALS.length);
      const { title, line } = runHeading({ ...result, bossLeft: result.bossLeft ?? rewards.boss?.left });
      heading.textContent = result.cashedOut ? 'Cashed out' : title;
      const total = h('strong', 'pm-total-number'), count = counter(total, 0, 0.16);
      const parts = rewards.parts.map((p) => h('li', 'wait', h('span', '', p.label), h('strong', '', `+${amount(p.amount)}`)));
      // The crates of this run only. Older ones stay on their own tab.
      const left = [...rewards.crates];
      const openAll = button('pw-plate pw-side pm-mini', () => { finish?.(); ctx.sound('tap'); ctx.openCrates(left.map((c) => c.crate), (n) => { left.splice(0, n); }); }, 'Open');
      crateRow = left.length ? h('li', 'crates wait') : null;
      if (crateRow) crateRow.inert = true;
      drawCrates = () => {
        const crates = new Map<CrateId, number>();
        for (const c of left) crates.set(c.crate, (crates.get(c.crate) ?? 0) + 1);
        if (!left.length) { crateRow?.remove(); crateRow = null; }
        crateRow?.replaceChildren(...[...crates].map(([id, n]) => h('span', 'pm-found', cratePic(id), n > 1 ? h('span', 'pm-count', `x${n}`) : null)), h('span', 'pm-found-why', [...new Set(left.map((c) => c.why))].join(', ')), openAll);
        openAll.setAttribute('aria-label', `Open ${[...crates].map(([id, n]) => `${n} ${CRATES[id].name}${n > 1 ? 's' : ''}`).join(' and ')}`);
      };
      drawCrates();
      const gun = meta.info.guns.find(g => g.gun === rewards.gun);
      // The boss copy is last. Keep any other drops of that kind.
      const prizeIndex = gun ? rewards.items.length - 1 : -1;
      const prizeKey = rewards.items[prizeIndex];
      finds = rewards.items.filter((_, i) => i !== prizeIndex);
      const extra = finds.filter(key => key === prizeKey).length;
      const items = finds.filter(key => key !== prizeKey).map((key, i) => {
        const boss = !gun && result.won && !endless && i === finds.length - 1;
        const li = h('li', `pm-find wait${boss ? ' boss' : ''}`);
        drawFind(li, key);
        return li;
      });
      const campaignClear = stage === STAGES.at(-1)!.id && rewards.unlocks.some(u => u.kind === 'trophy');
      const target = !endless && result.won && nextWorld(meta.save);
      const wave = endless && nextChest(meta.save.bestEndless);
      const rows = rewards.unlocks.filter((u) => u.kind !== 'crate' && u.kind !== 'trophy' && !(campaignClear && u.id === 'ascension')).map((u) => h('li', 'pm-unlock wait', pic(ROW_ICONS[u.kind]), h('span', '', h('strong', '', u.title), h('span', 'pm-dim', u.text))));

      const damage = damageRows(result), fell = result.won || result.cashedOut ? null : beatenBy(result), lesson = result.won || endless || config.ascension ? 0 : lessonOf(meta.save.losses[stage], stage);
      const counts = familySteps(result);
      const recipes = config.revision23 ? PAIRS.filter(c => c.needs!.weapons!.every(w => config.loadout.includes(w))) : [];
      const goalPair = recipes.find(c => !result.cards.includes(c.id) && c.needs!.weapons!.includes(config.loadout[0]!))
        ?? recipes.find(c => !result.cards.includes(c.id));
      const found = recipes.filter(c => result.cards.includes(c.id));
      const retry = !endless && !config.ascension && !result.won && !mustChoose(meta) && !wantsColour(meta);
      const best = meta.save.bestWave[stage] ?? 0;
      const chase = retry && best > 0 && best < WAVES - 1;
      // Only repeat a family the player actually built. Leave a saved wish in charge.
      const favourite = retry && config.plans && !wishOf(meta.save)
        ? FAMILIES.filter(f => counts[f.id] >= 2).sort((a, b) => counts[b.id] - counts[a.id])[0] : undefined;
      let reserve = false;
      const repeat = favourite ? keyed(button('pw-plate pw-side pm-retry pm-repeat pm-essential', () => {
        ctx.sound('tap');
        reserve = !reserve;
        scroll.classList.toggle('reserved', reserve);
        const hint = scroll.querySelector<HTMLElement>('.pm-helps');
        if (hint) hint.hidden = reserve;
        repeat!.setAttribute('aria-pressed', String(reserve));
        repeat!.textContent = reserve ? `✓ ${favourite.name} in first draft · Undo` : `Offer ${favourite.name} again`;
      }, `Offer ${favourite.name} again`), 'repeat-build') : null;
      repeat?.setAttribute('aria-pressed', 'false');
      const idea = !endless && !config.ascension && fell && fell.helps.find(f => counts[f] < 6);
      const family = idea && FAMILIES.find(f => f.id === idea);
      const swap = family && meta.save.colour && meta.save.colour !== family.id && meta.save.stagesWon.includes(10);
      const offer = family ? (swap ? 'Try ' + family.name + ' starters once' : 'Mark ' + family.name + ' cards on retry') : '';
      const coach = family ? keyed(button('pw-plate pw-side pm-retry', () => {
        const on = coach!.getAttribute('aria-pressed') !== 'true';
        ctx.sound('tap');
        flagRetry(stage, on ? family.id : null);
        if (repeat) repeat.hidden = on || !!wishOf(meta.save);
        coach!.setAttribute('aria-pressed', String(on));
        coach!.textContent = on ? '✓ ' + family.name + (swap ? ' next run' : ' marked') + ' · Undo' : offer;
      }, offer), 'retry-family') : null;
      coach?.setAttribute('aria-pressed', 'false');
      robot = living(meta.info.outfit, result.won || result.cashedOut ? 'cheer' : 'slump');
      const finalWave = !endless && !result.won && result.wavesCleared === WAVES - 1;
      const bossHint = finalWave ? finalBoss(stage, !!config.revision28 && !config.ascension) : null;
      const assist = lesson ? retryAssist(stage, meta.save.losses[stage]) : 0;
      const progress = !result.won && !endless ? rewards.boss : null;
      // On short screens keep the breakdown available without pushing rewards below the fold, and say that there is news in it.
      const news = rows.length, closed = news ? `Run details, ${news} new` : 'Run details';
      const more = button('pw-plate pw-side pm-report-toggle', () => {
        finish?.();
        const expanded = scroll.classList.toggle('expanded');
        if (repeat) repeat.hidden = !!wishOf(meta.save) || coach?.getAttribute('aria-pressed') === 'true';
        more.setAttribute('aria-expanded', String(expanded));
        more.textContent = expanded ? 'Hide details' : closed;
      }, closed);
      more.setAttribute('aria-expanded', 'false');
      const tier = result.won && !endless ? tierOpened(meta, rewards.unlocks) : null;
      const medal = rewards.medal;
      const medalGun = medal && meta.info.guns.find(g => g.gun === medal.gun);
      const scroll = h('div', 'pm-scroll',
        medal && medalGun ? h('p', 'pm-prize pm-essential pm-mastered pm-earned', pic(ICONS.goals),
          h('span', '', h('strong', '', medalGun.type + ' · ' + MEDALS[medal.level - 1]!.name + ' medal'),
            h('span', '', MEDALS[medal.level] ? 'Next · ' + MEDALS[medal.level]!.goal : 'Campaign mastered'))) : null,
        rewards.mastery ? gunReport(rewards.mastery) : null,
        mastered && chapter ? h('p', 'pm-prize new pm-mastered', pic(ICONS.goals), h('strong', '', chapter.name + ' mastered · All stars')) : null,
        buildReport(ctx, endless || config.ascension ? undefined : stage, rewards.build),
        campaignClear ? h('p', 'pm-prize new', 'Ascension is open. Beat each world’s last stage for a Prime chest.') : null,
        tier ? h('p', 'pm-prize new', pic(ICONS.check), h('strong', '', tier)) : null,
        gun && prizeKey ? prize(gun, prizeKey, 1+extra) : null,
        progress ? bossBar(stage, progress) : null,
        bossHint ? h('p', 'pm-prize pm-essential', h('span', '', h('strong', '', progress ? 'Next try' : bossHint.name), ' · ', bossHint.text)) : null,
        assist ? h('p', 'pm-prize new', `Retry bonus · +${Math.round(assist * 100)}% base damage here until you win`) : null,
        h('section', 'pm-pay', h('div', 'pm-total', coinPic(), total, h('span', '', 'coins')), endless ? null : more, h('ul', 'pm-parts', ...parts)),
        // A lost run says what broke through and what to try. The stars can wait for a win.
        fell ? h('section', bossHint ? 'pm-fell secondary' : 'pm-fell', h('span', '', h('span', 'pm-dim', 'What broke through'), h('strong', '', fell.name), h('span', 'pm-dim', `${fell.percent}% of the damage to the city`)), h('span', 'pm-helps', h('span', 'pm-dim', 'Try'), ...fell.helps.slice(0,1).map(id => h('span', 'pm-help-family', sign(id), h('strong', '', FAMILIES.find(f => f.id === id)!.name)))))
          : rewards.stars.length ? starGoals(rewards.stars) : null,
        !fell && !result.won && !endless && !bossHint ? h('p','pm-fell', 'The city fell on wave ' + (result.wavesCleared+1) + '. ' + (mustChoose(meta) ? 'Pick a starter weapon.' : 'Try a damage card early.')) : null,
        repeat,
        coach,
        crateRow || items.length ? h('ul', 'pm-found-list', ...items, crateRow) : null,
        lesson ? h('p', 'pm-prize new', pic(ICONS.battle), h('span', '', h('strong', '', result.wavesCleared >= LESSON.fromWave && lesson > lessonOf(meta.save.losses[stage]! - 1, stage) ? 'Lesson learned' : 'Lessons'), `+${Math.round(lesson * 100)}% damage on this stage until you win`)) : null,
        ...rewards.unlocks.filter((u) => u.kind === 'trophy').map((u) => h('p', 'pm-prize new', symbol('trophy', ICONS.goals), h('span', '', h('strong', '', u.title), u.text))),
        endless ? null : waveLine(ctx, stage, result.wavesCleared, 0),
        wave ? h('p', 'pm-dim', `Next chest: wave ${wave}`) : goalBar(nextGoal(rewards.next, stage, endless)),
        rows.length ? h('ul', 'pm-unlocks', ...rows) : null,
        found.length ? h('p', 'pm-prize new', pic(ICONS.weapons), h('span', '', h('strong', '', 'Legendary combos'), found.map(c => c.name).join(' · '))) : null,
        // One idea for the next run is enough.
        goalPair && !showBuilds(ctx) ? h('p', 'pm-prize new', pic(ICONS.goals), h('span', '', h('strong', '', 'Next run · ' + goalPair.name),
          'Raise ' + goalPair.needs!.weapons!.map(w => WEAPONS.find(d => d.id === w)!.name).join(' and ') + ' to rank ' + DRAFT.pairRank + '. ' + (goalPair.id === 'pair-hail' ? HAIL_TEXT : goalPair.text))) : null,
        damage.length ? group('What did the damage', h('ul', 'pm-damage', ...damage.slice(0, 6).map((d) => {
          const li = h('li', '', d.wall ? turretPic(d.id as TurretId, config.turrets.find((t) => t.turret === d.id)?.level) : d.id === 'power-shot' ? pic(ICONS.energy) : weaponPic(d.id as WeaponId), h('span', '', d.name), h('i'), h('strong', '', `${d.percent}%`));
          li.style.setProperty('--bar', String(d.bar));
          return li;
        }))) : null);
      if (!endless) {
        const reason = scroll.querySelector('.pm-fell');
        if (reason && !bossHint) scroll.prepend(reason);
        scroll.querySelector('.pm-found-list')?.classList.toggle('pm-essential',result.won);
      }
      scroll.tabIndex = 0;
      scroll.setAttribute('role', 'region');
      scroll.setAttribute('aria-label', 'Run report');
      el.className = `pm-results ${endless ? 'endless' : 'campaign'} ${result.won ? 'won' : 'lost'}`;
      const again = mustChoose(meta) ? keyed(button('pw-plate pw-main', choose, 'Choose your first weapon'), 'first-gun') : wantsColour(meta) ? button('pw-plate pw-main', leave(() => { onHome(); ctx.chooseColour(); }), meta.save.stagesWon.includes(20) ? 'Pick free cards' : 'Pick free card') : target ? button('pw-plate pw-main', leave(() => onPlay(target, false)), `Play stage ${target}`) : opened ? button('pw-plate pw-main', leave(() => onPlay(Number(opened.id), false)), 'Next stage') : button('pw-plate pw-main', leave(() => {
        if (reserve && favourite) flagRetry(stage, favourite.id, true);
        onPlay(stage, endless);
      }), progress ? 'Rematch' : 'Play again');
      el.replaceChildren(
        h('header', 'pm-result-head', sky(stageLook(stage), 0.7, stage), robot, h('div', '', h('p', 'pm-eyebrow', endless ? 'Endless' : `Stage ${stage}, ${stageName(stage)}`), heading, h('p', '', progress ? `${result.wavesCleared} waves held · ${result.blocked} blocked` : chase ? `${result.wavesCleared} held · Aim for ${best + 1}` : line), result.kills ? h('p', 'pm-kill-line', h('strong', '', amount(result.kills)), ' kills') : null, rewards.newBest && !progress ? h('span', 'pm-new', 'New best') : null)),
        scroll, advice, h('div', 'pm-foot-row pm-ways', button('pw-plate pw-side', leave(onHome), 'Home'), again));
      advise();
      el.hidden = false;
      scroll.scrollTop = 0;

      // Keep the name and the action under wraps until the drops turn over.
      const reveal = (row: HTMLElement) => { row.classList.remove('wait'); row.inert = false; };
      advice.inert = true;
      advice.classList.add('wait');
      finish = () => { stop(); scroll.classList.add('revealed'); count.to(rewards.coins, true); for (const row of [...parts, crateRow, ...items, ...rows, advice]) if (row) reveal(row); };
      // Five stages share a world.
      if (opened && Number(opened.id) % 5 === 1) ctx.sound('world-reached');
      if (calm()) { finish(); return; }
      let sum = 0, at = 450;
      parts.forEach((row, i) => { later(at, () => { row.classList.remove('wait'); ctx.sound('count'); sum += rewards.parts[i]!.amount; count.to(sum); }); at += PART_MS; });
      if (!parts.length) count.to(rewards.coins);
      at += 120;
      later(at + items.length * ROW_MS, () => reveal(advice));
      for (const row of [...items, crateRow, ...rows]) if (row) { later(at, () => { reveal(row); ctx.sound('count'); }); at += ROW_MS; }
      later(at + 300, () => finish?.());
    },
    refresh() {
      drawCrates?.();
      refreshPrize?.();
      if (worn !== meta.save.worn) {
        worn = meta.save.worn;
        const fresh = living(meta.info.outfit, 'cheer');
        robot?.replaceWith(fresh);
        robot = fresh;
      }
      const key = document.activeElement instanceof HTMLElement ? document.activeElement.dataset['key'] : undefined;
      advise();
      if (key) advice.querySelector<HTMLElement>(`[data-key="${key}"]`)?.focus({ preventScroll: true });
    },
    skip() { finish?.(); },
    stop() { stop(); finds = []; robot = crateRow = drawCrates = refreshPrize = null; el.hidden = true; el.replaceChildren(); },
    focus() { heading.focus({ preventScroll: true }); },
  };
}
