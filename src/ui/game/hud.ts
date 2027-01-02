import { duelOf } from '../../data/duel';
import { still } from '../menu/sprite';
import { BOOST } from '../../render/game/boost';
import type { BoostId, BoostState } from '../../contracts/sim';
import { SPEEDS, type SimState, type SkillId, type UiActions, type UiInfo, type WeaponId } from '../../contracts';
import { bossFocus, ROADS, ROBOTS, TUNING } from '../../data';
import { bar, button, h, memo, pic, setClass, setShown, setText } from './dom';
import { ICONS, planIcon, shapeSvg, skillIcon, weaponIcon } from './icons';
import { roadIcon } from './pictures';
import { barSteps, cityIsLow, displayName, furyText, nextWorth, planOf, shortNumber, shownHp, skillView, waveMarks, waveRecord, weaponDef } from './logic';

export interface Hud {
  readonly top: HTMLElement;
  readonly pause: HTMLElement;
  readonly bottom: HTMLElement;
  readonly alarm: HTMLElement;
  readonly scar: HTMLElement;
  update(state: Readonly<SimState>, info: UiInfo): void;
  /** Fires the robot's skill if it is ready. */
  useSkill(): void;
  reset(): void;
}

function weaponSlot(id: WeaponId): { el: HTMLElement; setRank: (rank: number) => void } {
  const def = weaponDef(id);
  const rankText = h('strong');
  const el = h('li', 'pw-slot', pic(weaponIcon(id)), h('span', 'pw-rank', def ? pic(shapeSvg(def.colour)) : null, rankText));
  if (def) el.dataset['colour'] = def.colour;
  el.setAttribute('role', 'img');
  return {
    el,
    setRank: memo((rank) => {
      rankText.textContent = String(rank);
      el.setAttribute('aria-label', `${def?.name ?? id}, rank ${rank}`);
    }),
  };
}

function waveTrack() {
  const el = h('span', 'pw-ticks');
  const label = h('span', 'pw-best');
  label.setAttribute('role', 'status');
  label.hidden = true;
  let last: SimState['stops'] | undefined, previous = 0, record = -1;
  const setWave = (stops: SimState['stops'], wave: number, best: number) => {
    if (last === stops && previous === wave && record === best) return;
    record = best;
    const chase = waveRecord(best, wave);
    label.hidden = !chase;
    if (chase) {
      label.textContent = chase.improved ? `New best ${chase.held}` : `Best ${best}`;
      label.classList.toggle('lit', chase.improved);
    }
    last = stops;
    previous = wave;
    const index = (wave - 1) % TUNING.waves, start = wave - index;
    el.replaceChildren(...waveMarks(stops, wave).map((mark, i) => {
      const tick = h('i', mark ?? '', mark ? pic(ICONS[mark]) : null);
      if (mark) {
        tick.setAttribute('role', 'img');
        tick.setAttribute('aria-label', `Wave ${start + i}, ${mark}`);
      }
      if (chase && start + i === best) {
        tick.classList.add('pw-record');
        tick.classList.toggle('lit', chase.improved);
        tick.setAttribute('role', 'img');
        tick.setAttribute('aria-label', `Previous best, ${best} waves held${mark ? ', ' + mark : ''}`);
      }
      tick.classList.toggle('done', i < index);
      tick.classList.toggle('current', i === index);
      return tick;
    }));
  };
  const setProgress = memo((value: number) => el.style.setProperty('--progress', `${value * 100}%`));
  return { el, label, setWave, setProgress };
}

const RING = 2 * Math.PI * 28;
function skillButton(onPress: () => void) {
  const icon = h('span', 'pw-skill-icon'), text = h('span', 'pw-skill-text'), stored = h('span', 'pw-skill-uses');
  const dial = pic(`<svg viewBox="0 0 64 64" focusable="false"><circle class="track" cx="32" cy="32" r="28"/><circle class="fill" cx="32" cy="32" r="28" stroke-dasharray="${RING.toFixed(1)}"/></svg>`, 'pw-dial');
  const el = button('pw-skill', onPress, dial, icon, text, stored), fill = dial.querySelector<SVGElement>('.fill')!;
  let name = '';
  const label = () => el.setAttribute('aria-label', el.dataset['mode'] === 'ready' ? `${name}, ready` : el.dataset['mode'] === 'active' ? `${name}, working` : `${name}, charging`);
  return {
    el,
    setSkill: memo((id: SkillId) => {
      const skill = ROBOTS.find((r) => r.skill?.id === id)?.skill;
      name = skill?.name ?? 'Skill';
      icon.replaceChildren(pic(skillIcon(id)));
      label();
    }),
    setMode: memo((mode: string) => { el.dataset['mode'] = mode; label(); }),
    setReady: memo((on: boolean) => { el.setAttribute('aria-disabled', String(!on)); }),
    setShare: memo((share: number) => { fill.style.strokeDashoffset = (RING * (1 - share)).toFixed(1); }),
    setText: setText(text),
    /** Dots under the picture, once there is room for more than one use. */
    setUses: memo((uses: string) => { const [have, max] = uses.split('/').map(Number) as [number, number]; stored.replaceChildren(...(max > 1 ? Array.from({ length: max }, (_, i) => h('i', i < have ? 'on' : '')) : [])); }),
  };
}

const SYMBOL: Record<BoostId, string> = {
  overdrive: 'M3 4l7 8-7 8M12 4l7 8-7 8',
  ricochet: 'M3 18l8-13 5 13 5-8M15 11l6-1 1 6',
  freeze: 'M12 2v20M3 7l18 10M3 17L21 7M8 4l4 3 4-3M8 20l4-3 4 3',
  rain: 'M5 3v10m-3-3 3 4 3-4M12 8v12m-3-3 3 4 3-4M19 3v10m-3-3 3 4 3-4',
};
const LEVELS = Array.from({ length: 101 }, (_, i) => `scaleX(${i / 100})`);

/** Just above the Power Shot arc. The same pill is used on the test page. */
export function boostPill() {
  const icon = h('span'), fill = h('i'), track = h('span', '', fill);
  const el = h('span', 'pw-boost', icon, track);
  el.style.cssText = 'position:absolute;left:50%;bottom:calc(var(--field-h) * .205 - var(--sb, 0px) - .4em);transform:translateX(-50%);align-items:center;gap:.32em;padding:.14em .48em .14em .32em;width:clamp(72px,23%,120px);border:1px solid currentColor;border-radius:2em;background:#0a181df2;pointer-events:none;z-index:1';
  icon.style.cssText = 'display:flex;width:1.15em;height:1.15em';
  track.style.cssText = 'flex:1;height:.38em;border-radius:1em;overflow:hidden;background:#36515a';
  fill.style.cssText = 'display:block;height:100%;background:currentColor;transform-origin:left';
  el.setAttribute('role', 'meter');
  el.setAttribute('aria-valuemin', '0');
  el.setAttribute('aria-valuemax', '100');
  const show = memo((id: BoostId | null) => {
    el.hidden = !id;
    el.style.display = id ? 'flex' : 'none';
    if (!id) return;
    el.setAttribute('aria-label', BOOST[id].name);
    el.style.color = '#' + BOOST[id].tint.toString(16);
    icon.innerHTML = `<svg width="100%" height="100%" viewBox="0 0 24 24" aria-hidden="true"><path d="${SYMBOL[id]}" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  });
  const level = memo((percent: number) => {
    fill.style.transform = LEVELS[percent]!;
    el.setAttribute('aria-valuenow', String(percent));
  });
  show(null);
  return { el, update(state: BoostState | null) {
    if (!state || state.wait > 0 || state.left <= 0) { show(null); return; }
    show(state.boost);
    level(Math.min(100, Math.ceil(100 * state.left / Math.max(1, state.total))));
  } };
}

export function createHud(actions: UiActions, bestFor: (stage: SimState['config']['stage']) => number = () => 0): Hud {
  const wave = h('span', 'pw-label'), track = waveTrack();
  const chip = h('span', 'pw-road-chip');
  const setRoad = memo((id: NonNullable<SimState['road']>['id'] | undefined) => {
    const road = ROADS.find((r) => r.id === id);
    chip.hidden = !road;
    if (!road) return;
    chip.classList.toggle('hard', road.hard);
    chip.replaceChildren(pic(roadIcon(road.id)), road.name);
  });
  const fury = h('span', 'pw-road-chip hard pw-fury'), setFury = setText(fury), showFury = setShown(fury);
  const hp = h('strong'), shield = h('span', 'pw-barrier');
  const city = bar('city'), barrier = bar('barrier');
  city.el.append(barrier.el);
  const energy = bar('energy'), picks = h('span', 'pw-picks');
  const core = pic(ICONS.core, 'pw-core');
  core.removeAttribute('aria-hidden');
  core.setAttribute('role', 'img');
  core.setAttribute('aria-label', 'Next card is Rare or better');
  const coins = h('span');
  coins.setAttribute('role', 'img');
  const consoleBox = h('div', 'pw-console pw-plate',
    h('div', 'pw-wave', wave, track.el, track.label, chip, fury),
    h('div', 'pw-city', h('span', 'pw-label', h('span', 'pw-city-name', 'City '), hp, shield), city.el),
    h('div', 'pw-energy', h('span', 'pw-label', picks, core), energy.el),
    h('div', 'pw-coins', still('small/coin', '', () => pic(ICONS.coins)), coins));
  const pause = button('pw-pause pw-plate', () => actions.setPaused(true), pic(ICONS.pause));
  pause.setAttribute('aria-label', 'Pause');
  // The count that every survivor watches. It lights up at each full hundred.
  const killCount = h('strong'), kills = h('span', 'pw-kills', killCount, ' kills');
  // The cards and the reports need its corner for their title.
  const setKills = memo((n: number) => { killCount.textContent = String(n); });
  const showKills = memo((show: boolean) => { kills.hidden = !show; });
  const cheerKills = memo((hundreds: number) => {
    if (!hundreds) { delete kills.dataset['full']; return; }
    kills.dataset['full'] = hundreds % 2 ? 'a' : 'b';
  });
  const top = h('div', 'pw-top', consoleBox, pause, kills);

  const scar = h('span', 'pw-boss-scar');
  scar.setAttribute('aria-hidden', 'true');
  const setScar = memo((share: number) => {
    scar.hidden = !share;
    scar.style.setProperty('--scar', String(share));
  });
  const plan = h('span', 'pw-plan-sign');
  plan.setAttribute('role', 'img');
  const setPlan = memo((id: SimState['plan']) => {
    const def = planOf(id);
    plan.hidden = !def;
    if (!def) return;
    plan.dataset['plan'] = def.id;
    if (def.family) plan.dataset['family'] = def.family;
    else delete plan.dataset['family'];
    plan.setAttribute('aria-label', displayName(def.name));
    plan.replaceChildren(pic(planIcon(def.id)));
  });
  const slots = h('ul', 'pw-slots');
  slots.setAttribute('aria-label', 'Weapons');
  const ranks = new Map<WeaponId, (rank: number) => void>();
  let speedNow: UiInfo['speed'] = 1, ready = false;
  const speedText = h('strong'), speedPips = SPEEDS.map(() => h('i'));
  const speed = button('pw-plate pw-tool', () => {
    actions.setSpeed(SPEEDS[(SPEEDS.indexOf(speedNow) + 1) % SPEEDS.length]!);
  }, speedText, h('span', 'pw-pips', ...speedPips));
  const realTime = h('span', 'pw-realtime', '1×');
  speed.append(realTime);
  const showRealTime = memo((on: boolean) => {
    realTime.hidden = !on;
    if (on) speed.setAttribute('aria-description', 'Boss warning at 1×');
    else speed.removeAttribute('aria-description');
  });
  const useSkill = () => { if (ready) actions.send({ kind: 'skill' }); };
  const skill = skillButton(useSkill);
  let auto = true;
  const aim = button('pw-plate pw-tool pw-aim', () => {
    auto = !auto;
    actions.send({ kind: 'auto-aim', enabled: auto });
    setAim(auto);
  });
  aim.setAttribute('aria-label', 'Auto aim');
  const setAim = memo((enabled: boolean) => {
    auto = enabled;
    aim.textContent = enabled ? 'Auto' : 'Hand';
    aim.setAttribute('aria-pressed', String(enabled));
  });
  const tools = h('div', 'pw-tools', aim, speed);
  const showSkill = memo((show: boolean) => { if (show) tools.append(skill.el); else skill.el.remove(); });
  const boost = boostPill();
  const bottom = h('div', 'pw-bottom', boost.el, h('div', 'pw-loadout', plan, slots), tools);
  const alarm = h('div', 'pw-alarm');
  alarm.setAttribute('role', 'status');

  const setWave = setText(wave), setHp = setText(hp), setShield = setText(shield);
  const showBarrier = setShown(barrier.el), showCore = setShown(core);
  const setLow = setClass(consoleBox, 'low'), showAlarm = setClass(alarm, 'on'), setAlarm = setText(alarm);
  const setPicks = memo((n: number | string) => {
    if (typeof n === 'string') {
      picks.textContent = n;
      picks.dataset['action'] = n;
      delete picks.dataset['bump'];
      return;
    }
    delete picks.dataset['action'];
    picks.replaceChildren(h('span', 'pw-next', 'Next '), n > 1 ? `card ×${n}` : 'card');
    if (n > 1) picks.dataset['bump'] = n % 2 ? 'a' : 'b';
    else delete picks.dataset['bump'];
  });
  const setCoins = memo((n: number) => {
    coins.textContent = shortNumber(n);
    coins.setAttribute('aria-label', `${n} coins`);
  });
  const setSpeed = memo((v: UiInfo['speed']) => {
    speedNow = v;
    speedText.textContent = `x${v}`;
    speed.setAttribute('aria-label', `Speed x${v}`);
    speedPips.forEach((pip, i) => pip.classList.toggle('on', i <= SPEEDS.indexOf(v)));
  });
  return {
    top, pause, bottom, alarm, scar, useSkill,
    update(state, info) {
      boost.update(state.boost);
      setWave(`${state.boss && !state.boss.mini ? 'Boss' : 'Wave'} ${state.wave}`);
      track.setWave(state.stops, state.wave, state.config.endless || state.config.ascension ? 0 : bestFor(state.config.stage));
      setPlan(state.plan);
      setScar(state.boss && !state.boss.mini && !state.config.endless && state.phase === 'combat' && !info.paused ? state.config.bossScar ?? 0 : 0);
      track.setProgress(barSteps(state.waveTick, TUNING.waveTicks, 20));

      const low = cityIsLow(state.hp, state.maxHp);
      setHp(shownHp(state.hp));
      city.set(barSteps(state.hp, state.maxHp));
      const cover = state.barrier && state.barrier.hp > 0 ? state.barrier : null;
      showBarrier(!!cover);
      if (cover) barrier.set(barSteps(cover.hp, cover.maxHp));
      setShield(cover ? `+${shownHp(cover.hp)}` : '');
      const alarmOn = low && state.phase !== 'won' && state.phase !== 'lost';
      setLow(low);
      showAlarm(alarmOn);
      setAlarm(alarmOn ? 'City low' : '');

      energy.set(barSteps(state.light, state.lightNeeded));
      setRoad(state.road?.id);
      const warning = state.phase === 'combat' ? furyText(state.boss) : '';
      setFury(warning);
      showFury(!!warning);
      const attack = state.boss?.attack;
      const gesture = attack?.marks.find(m => m.open && m.lit < m.need)?.gesture;
      const cue = state.boss?.duel && attack ? (state.boss.duel.tapped ? 'BOOSTED' : state.boss.boss === 'hail-cabinet' && attack.marks.length === 3 ? 'FANS + CORE' : duelOf(state.boss.boss)!.part.toUpperCase()) : attack?.focus !== undefined ? (attack.focus >= 0 ? 'LOCKED ON' : attack.rule === 'true-one' ? 'FIND REAL' : 'WEAK POINTS')
        : attack?.tap ? (attack.tap.open ? `TAP ×${attack.tap.need - attack.tap.lit}` : 'BLOCKED') : gesture === 'hold' ? 'HOLD' : gesture === 'slide' ? 'TRACE' : gesture === 'order' ? 'IN ORDER'
        : gesture === 'tap' ? (attack?.rule === 'true-one' ? 'TWO MARKS' : 'TAP') : '';
      const finale = !state.config.endless && state.wave === TUNING.waves;
      const extra = Math.round((state.spared ?? 0) * TUNING.spareCard * 100);
      setPicks(cue || (finale ? extra ? '+' + extra + '% DMG' : 'FINAL' : nextWorth(state.picksOwed)));
      showCore(!cue && !finale && state.cores > 0);
      setKills(state.kills);
      showKills(state.kills > 0 && state.phase === 'combat');
      cheerKills(Math.floor(state.kills / 100));
      setCoins(state.config.endless ? info.endlessCoins ?? 0 : state.coins);

      showSkill(!!state.skill);
      ready = false;
      if (state.skill) {
        const s = skillView(state.skill);
        // A stored use can follow while the first one still works.
        ready = state.skill.uses > 0 && state.phase === 'combat';
        skill.setSkill(state.skill.id);
        skill.setMode(s.mode);
        skill.setShare(s.share);
        skill.setText(s.seconds || '');
        skill.setReady(ready);
        skill.setUses(`${state.skill.uses}/${state.skill.usesMax}`);
      }
      setSpeed(info.speed);
      showRealTime(info.speed !== 1 && bossFocus(state));
      setAim(state.aim.auto);
      for (const {weapon, rank} of state.weapons) {
        if (!ranks.has(weapon)) {
          const slot = weaponSlot(weapon);
          slots.append(slot.el);
          ranks.set(weapon, slot.setRank);
        }
        ranks.get(weapon)!(rank);
      }
    },
    reset() {
      boost.update(null);
      ready = false;
      showSkill(false);
      setPlan(null);
      setScar(0);
      slots.replaceChildren();
      ranks.clear();
    },
  };
}
