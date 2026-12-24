import { ITEM_TIERS, SETS, type Form, type FormInfo, type GunBuild, type GunId, type GunInfo, type ItemKey, type ItemTier, type Save, type SetId, type SpecialInfo } from '../contracts';
import { copies } from './mythic';
import { openTier } from './awake';
import { COSMIC, FORMS, GUN_STAGES, gunId, gunParts, ITEMS, itemKey, keepsBoth, nameAt, SET_DEFS, SPECIAL_FROM } from '../data';

const setDef = (id: SetId) => SET_DEFS.find(d => d.id === id)!;
export const buildDef = (gun: GunId) => { const [set, build] = gunParts(gun); return setDef(set).builds[build]; };
export const isSpecial = (gun: GunId) => gunParts(gun)[1] === 2;

/** The weapon in his hands, or null with the popgun. */
export const heldGun = (s: Pick<Save, 'worn'>): GunId | null => s.worn.gun && s.worn.gun.split(':')[0] as GunId;
export const ownSet = (s: Pick<Save, 'worn'>): SetId | null => { const gun = heldGun(s); return gun && gunParts(gun)[0]; };

/** The whole rack, set by set, the special one last. */
export const RACK: readonly GunId[] = SETS.flatMap(set => ([0, 1, 2] as const).map((build: GunBuild) => gunId(set, build)));
const stageOf = new Map(Object.entries(GUN_STAGES).map(([stage, gun]) => [gun, Number(stage)]));
/** What the boss of a stage still holds. */
export const bossGun = (s: Save, stage: number): GunId | null => {
  const gun = GUN_STAGES[stage];
  return gun && !s.stagesWon.includes(stage) && !s.guns.includes(gun) ? gun : null;
};

const falling = [...ITEM_TIERS].reverse();
/** Best tier he owns of a weapon, 0 for none. */
export const gunTier = (s: Pick<Save, 'bag'>, gun: GunId): ItemTier | 0 => falling.find(tier => s.bag[itemKey(gun, tier)]) ?? 0;
const defs = new Map(ITEMS.map(item => [item.kind, item]));

export function gunInfo(s: Save): GunInfo[] {
  const held = heldGun(s);
  return RACK.map(gun => {
    const { name: type, text } = buildDef(gun), tier = gunTier(s, gun), name = nameAt(defs.get(gun)!, tier || 1);
    return {
      gun, set: gunParts(gun)[0], name, type, text, word: defs.get(gun)!.focus.word, found: s.guns.includes(gun), held: gun === held,
      best: tier ? itemKey(gun, tier) as ItemKey : null, stage: stageOf.get(gun) ?? null,
    };
  });
}

export function specialInfo(s: Save): SpecialInfo[] {
  return SETS.map(set => {
    const parents = [gunId(set, 0), gunId(set, 1)] as const;
    const ready = falling.find(tier => tier >= SPECIAL_FROM && tier <= openTier(s) && parents.every(gun => copies(s, itemKey(gun, tier), 0))) ?? null;
    return {
      set, gun: gunId(set, 2), have: [gunTier(s, parents[0]), gunTier(s, parents[1])], ready,
      wanted: ready !== null && gunTier(s, gunId(set, 2)) < ready && !s.seen.includes(keepsBoth(set, ready)),
    };
  });
}

export function formInfo(s: Save): FormInfo {
  return { form: s.form, name: named(s), needs: FORMS[s.form]?.needs ?? null };
}

/** What Rusty is called: how far he has grown, and how he fights. */
export function named(s: Pick<Save, 'worn' | 'form'>, form: Form = s.form): string {
  const gun = heldGun(s), [rank] = FORMS[form - 1]!.name.split(' ');
  if (gun && s.worn.gun!.endsWith(`:${ITEM_TIERS.length}`)) return `${COSMIC[gunParts(gun)[0]]} Rusty`;
  return gun ? `${rank} ${buildDef(gun).name} Rusty` : FORMS[form - 1]!.name;
}
