# Prismwatch: game design, version 10

*The weapon is everything. Rusty starts bare. He finds items, merges three into one better, and wears them. There are no paths any more. The full rules are in `docs/ITEMS.md`. In battle he fights by himself, and choosing upgrades is the game.*

**The promise.** You are Rusty, a bare machine of rods and rust with a cork popgun, in a city of the 1930s that never was. Every run makes his gear visibly better, until he is a rocket ace with a flying machine built around the weapon *you* chose. He never turns into somebody else.

## The loop
1. **Home.** Three things: Rusty, the one thing to do next, and a big Play button. Three buttons below: Rusty (items, crew, wall), Home, Rewards (chests, goals). A dot means something new or a reward to take, never just that something can be bought.
2. **Run.** Missiles and machines fall on the city. Rusty fights by itself. Kills give Energy, Energy gives card picks at the end of a wave. Every wave survived gives at least one card, so whoever falls behind still gets choices. At most three at once: the rest waits for the next wave, and nothing is lost before the boss. Waves are 20 s, the boss is wave 15.
3. **Lose or win**, get coins, items and chests. Never nothing. One find of every run goes to the place that is furthest behind.
4. **Merge, wear, raise.** One big button always suggests the next step. See it on the robot. Go again.

A run can be left in the middle, also by closing the page, and goes on later. A lost run starts again at wave 1. A won stage stays won.

## Rusty fights, the player decides
- **Nothing in a battle needs a hand.** The robot turns its gun, stops boss attacks, fires its Power Shot and uses its skill. Every fight can be won without a touch.
- **A finger is a bonus.** On the sky it turns the gun for a moment. The Auto button switches to aiming by hand, and back. A tap on the skill uses it early.
- **Boss fights.** Tap a marked part once to aim. Rusty tracks it and fills the ring while aiming at it. Break the required points to interrupt the special and stun the boss. Auto can still defend. Warnings run in real time at every speed. Older saved runs retain their original controls.
- **Skills and crafting.** The common skill impact grows from D through B. Automatic skills wait for a crowd or an opening appropriate to the weapon. Level resets refund every coin for that slot. Merges consume materials permanently. Confirm mixed or bulk merges before spending gear.
- What the gun points at takes 25% more damage from everything. The other weapons aim for themselves.
- **Power Shot**: charges by itself and grows with the robot. It goes to bombs first, then to where it hits the most. Every third one is golden: stronger, and it gives charge back. Its form follows the weapon: a blast, a beam or a cut.
- **Threats** give it something to do: bombs, couriers that carry a prize and a power-up, and beacons that make others faster.
- **Bosses** show marks before an attack, and the robot fills them.

## Upgrades: seven families
The strategy is in the picks. Every card shows one big word, its own picture and one short sentence, and nearly every card has a colour. The pictures are rendered with depth, material and light, in the setting of their family. Rare cards have a gold frame. No two cards share word, picture and weapon, and a level-up shows a different number than the cards of the same weapon.

| Family | With 3 cards | With 6 cards |
|---|---|---|
| Fire | Shots burn, and burning machines leave a fire behind | Huge fires, and more damage to what burns |
| Ice | Freezes a crowd now and then | Freezes more, more often |
| Shock | Lightning strikes on its own | More and stronger lightning |
| Blast | A bomb falls on the biggest crowd | Three bombs, more often |
| Swarm | Extra missiles fly out on their own | Twice as many, faster |
| Force | The first hit takes a share of a machine's health | A bigger share, and weak machines fall at once |
| City | A shield every wave | A bigger one that pushes back |

- The dots on a card show how far a family is, and the third and sixth card open with a banner. Started families come back more often in the next choices, so a plan can be followed.
- A higher weapon rank counts for the colour of that weapon.
- Every family can reach six cards with every robot, also with Scrap Rusty.
- A fixed amount on a card never falls below its share of what the weapons do, so an early card is still worth something at the end (`COMBAT.flatSeconds`).

## The field: wide, with things falling through it
The field is still 540 x 960 units, but everything on it is about 30% smaller, so there is far more sky. **Warheads and darts** fall at a slant with long smoke trails, speed up on the way down, and blow a crater into the city if nobody stops them. Shot down high up, they burst harmlessly. Machines (scouts, hulks...) come between them.

## Rusty: one start, twenty-one weapons
**Rusty** is the only start: a bare frame of rods and rust with a cracked goggle, a red scarf and a cork popgun. After the first run he gets his first real weapon, one of three. Thirteen more are won from bosses, all come in nine tiers, and both weapons of a set merge into a special one.

**The weapon decides how he fights and how he looks**: Rocket, Boulder, Swarm, Lightning, Laser, Fire, Prism, Frost, Blade, Gravity, Saw, Fortress, Ray or Horn. A better tier makes him grow for good. The backpack brings a second gun, a weapon of tier S a third.

Each item is good at one thing: Blast, Bosses, Burn, Chain, Shield, Pierce and so on. Stacking the words that fit together is the strategy between runs, the cards are the strategy within one. All weapons of a tier are equally strong (`EVEN` in `src/data/items.ts`), special ones about a third stronger.

## Wall guns
Six guns stand on four places on the city wall. They fire on their own and never fill boss marks. Each has 20 marks and a new ability and look at 5, 10, 15 and 20. A place opens at the start and after stages 1, 3 and 5. One new gun adds about 8% to a robot's damage, four finished ones about a third: help, not a replacement for a plan.

## The campaign
30 stages in 3 chapters. Each win leaves a **trophy**: a bonus for good, worked out from the stages won, so it cannot be lost.

| Chapter | Stages | What is new |
|---|---|---|
| 1. The City | 1 to 10 | A new boss every stage |
| 2. The Wastes | 11 to 20 | One **twist** a stage: Rush, Horde, Plated, Elites, No repairs, Bombs, Fast repair, Fury, Boss pack, Brood. The map says which colours do well against it |
| 3. The Foundry | 21 to 30 | Two twists at once |

After chapter 1 the player chooses **a colour**. Every run then starts with a card of it, and with two after chapter 2. It can be changed at any time, for nothing. This is the plan before the run: the twist asks a question, the colour is the answer.

A card adds its share on top of everything bought. +25% is a quarter more in stage 1 and in stage 30, so picks never stop to matter.

## Machines
Sixteen kinds. Ten are there from the start, and look different in each of four worlds. Six more come in one at a time: the Keg bursts and takes its neighbours along (stage 2), the Skipper bounces from side to side (4), the Blinker jumps lower every two seconds (6), the Carrier drops swarmers (8), the Parasol halves the damage around it (10) and the Lodestone draws homing missiles (12). Elites wear a crown. Rules: `src/sim/foes/tricks.ts`, numbers: `FOES`.

## Bosses
**Every boss has a last phase.** Below a fifth of its health it overheats, rests less, its marks drift, and some leap out of the picture and slam down. How each one moves and which marks it shows is in `src/data/bosses.ts` and `lateBosses.ts`. A win waits until the boss has blown up, a loss shows it still standing, and a small boss that leaves is seen to go.

**A boss remembers.** 35% of the damage done to the last boss of a stage stays until the stage is won, up to 60% of its health. The results and the map show it, so a lost run still moves something. When the last boss lands, the leftover crowd pulls back and it fights alone.

Ten bosses, and a smaller one halfway through every stage that pays a rare card. In the first chapter each stage has its own. They come back in the later chapters, where the rules of the place make them different fights. Bosses keep their individual attacks, timing, movement and Auto targeting. All use the same three-tap interrupt.

## Six items
Weapon (damage), backpack (fire rate), armour (city health), core (energy and skill), helmet (Power Shot) and glove (repair). Tiers open with the stages won. Coins raise the place, up to level 60, with an ability at 5, 15, 25, 40 and 55. Items have nine tiers: D, C, B, A, S, SS, SSS, Legendary, Mythic. A Legendary weapon has a name and a power of its own. **Any 3 of one place and tier merge** into the next, and the one that was tapped keeps its kind. Armour, core, helmet and glove come in seven sets with a bonus at 2 and 4 pieces, and four pieces of a set build its helper, a small flying robot that fights beside Rusty.

**Chests** come from milestones (waves 3, 7, 11 and 15 of every stage, once), from missions, or for coins. The odds are on screen and get better after every 5 stages won. A Prime chest always holds a weapon, and a great item at least every 10th time. From stage 10 on any chest can hold a Legendary (Prime 2.5%, certain within 50) or a Mythic (Prime 0.25%, certain within 400). There is nothing to buy with money, no energy, no ads, no daily chores.

## In a run
- Cards: ranks for your weapons, stats, behaviours, fusions of two colours. The three cards of a choice do three different kinds of thing where possible, and every choice holds at least one card for a weapon you have. Without a real weapon there are no Epic or Legendary cards.
- **A plan** after wave 1, from the third run on: one of three. A family plan brings many more cards of one colour and +12% damage for each. A trade changes the whole run for a price, such as Glass cannon or Fortress.
- **Guests** come after two of the waves, others in every run: the mechanic (a gift), the dealer (strong things for city health), the wreck (a gamble), the copier (one of your cards twice more) and the smith (a weapon up two ranks). The bar at the top shows who comes and when. A full run has 16 stops and collects about 28 cards.
- Colours still mix: red + green, green + blue, red + blue, each a fusion that changes every hit.

## Stage stars
Three on every stage: win, win with 6 cards of one colour, which completes it, win with the city at full health. They can come from different runs. Each pays coins once, and all three a Prime crate. The second asks for a plan: a simulated player who does not plan for it has it in about half of the wins, one who does in nearly all.

## What opens when
Items: at once. Chests: run 1. First weapon: after run 1. Missions: run 4. Helpers that fly beside Rusty: run 15. Wall guns: stage 2. Patrol (coins while away, up to 8 h, then it waits): stage 1. Endless: stage 3. Your colour: stage 10. Ascension: stage 50. Whoever already had it in an older version keeps it.

## Opening campaign

A fresh first battle starts with Double Barrel. On a first clear of stages 1, 3 and 6 the equipped starter family receives at least C, B and A respectively if it lacks that grade. Earlier pieces stay in the bag. A first-run win grants C when choosing the starter. Other families still follow normal drops.

On uncleared campaign stages, surviving three full waves with no kills now earns wave and milestone credit without loose drops. On stages 1–10 the second qualifying defeat adds 50% of base damage and the third raises that bonus to 100%. It stacks with lessons, clears on victory and never applies in Endless or Ascension.

## Weapon patterns from S to Mythic

A weapon's working tier determines its firing pattern. A sleeping weapon uses the tier the campaign allows. At S the first build fires one gold tracer, the alternate fires up to two, and the crafted combination fires up to three. Tracers select separate enemies and share a four-second simulation cooldown. At Mythic the same paths return after 60 ticks, piercing up to three targets total. Tracers do not cross waves on the way back.

Every four seconds of simulation time, an SS weapon fires an extra pattern at a visible target. At SSS and above a second shot follows 48 ticks later. At 4× speed this leaves 0.2 seconds between beats outside boss warnings. A hands-on counter at SSS reloads the pattern after any pending second shot.

| Set | SS | SSS primary | SSS alternate | SSS combined |
|---|---|---|---|---|
| Rook | Mortar from above | Twin craters | Rockslide | Caldera |
| Juno | Piercing diagonal | Backlight | Fire bloom | Solar cross |
| Nix | Horizontal cut | Guillotine | Undertow | Razor X |
| Hive | Lightning links four enemies | Hornets | Backflash | Thunderhead |
| Isla | Brief freeze | Refraction | Cold front | Winter sun |
| Bram | Sweep the lowest row | Return saw | Anvil | Battlements |
| Cosmo | Pull a group together | Red giant | Resonance | Event horizon |

The first beat belongs to the set. The second depends on the gun. A beat can damage up to five machines, once each. Every third completed Mythic finisher adds a Starburst. The weapon strikes first, then the pulse fills any remaining slots. Players can inspect the future pattern on the weapon sheet. See the [4× trials and outfit comparison](V17-BALANCE.md).

## Balance goals (bots check them)
| | Goal |
|---|---|
| First run, sensible player | Clear wave 3 and see a real choice. A win is allowed |
| After every run in the first 10 | At least one upgrade can be bought |
| First weapon chosen | After run 1 |
| Stage 1 won | Run 1 or 2 |
| First growth (Tin) | With the first C weapon |
| First special weapon | Run 16 to 40 for most, at tier A or better |
| Golden (weapon of tier S) | Run 32 to 84 |
| The fourteen weapons | Equally strong at every tier, within about a quarter |
| A plan against random picks | At least three times the wins |
| The seven families | Each wins about as often as the others, with no family that is a trap and none that is always best |
| Campaign beaten | Run 101 to 255, middle 184. Then ten Ascension levels |
| Longest streak of losses with no new best wave | About 10 for the middle player, and never a wall: a try that got past wave 3 and lost gives more damage on that stage until it is won: 5% after one and 12% after two. From stage 11, each further loss counts twice for the damage calculation. Stages 21–24 follow the same curve as their neighbours, with easier opening fights instead of extra lessons. The 480% cap still applies |

## Rules that do not bend
- Nothing hangs in the air for good. Cold and pushes lose their grip on a machine they have already held back for long.
- Hits on the city grow with the stage, as the city does. A run that kills nothing ends around wave 4 to 7 everywhere.
- The sim is pure, seeded and stepped at 60 ticks a second. Same seed and commands, same run on every engine.
- No card is offered that does nothing for the current build.
- Colour is always paired with a shape: red triangle, green square, blue circle. Item tiers are also written as letters.
- At most 8 ticks a frame. Past that the game slows down. It never freezes.
- Nothing to buy, no ads, no energy, no daily chores. Nothing copied from another game.

## Equipment appearance

The weapon sets the silhouette and firing poses. Armour changes the suit colours. The helmet, backpack, glove and core use the set and active tier for their pixel art. Taking off all keeps the gun and restores the scrap shell and neutral suit. New equipment lights up the pedestal briefly unless reduced motion is on.

## Endless rewards and difficulty

New Endless runs start with 29% of an interpolated health scale based on campaign progress. Above stage 30, bosses have additional early health that fades by wave 120. Per-wave health growth starts at 22% and approaches 5.7%. Crowds get a further gradual increase up to 5×. Bosses use their own multiplier, which eases after wave 45 to keep late fights moving. In-progress saves retain their original combat rules.

All cleared waves pay coins, including clears beyond 60. Apply the stage multiplier to each stretch of 15 clears at 75%, 100%, 125%, then 150% of campaign wave pay. The final rate continues indefinitely. Field coins and blocks combined add up to 60% of wave earnings. The gear drop calculation still uses at most 60 waves. Milestone chests remain one-time rewards.

The entry bonus accrues over the first 15 clears. After the first clear, even with zero kills, the HUD shows the run amount before mission and achievement bonuses. Pause and choose Cash out, then Collect to end the run. Leave keeps the battle for later. Cashing out and losing use the same reward rules and neither counts as a campaign victory.

New runs rotate Iron guard, Fast convoy and Twin assault after the first fifteen waves. Each district lasts until the next boss. Boss waves skip the district bonus. Once the deck runs out, each bundle of spare cards gives regular damage for each copy and one named bonus for the pick. Prime chests continue at 115, 130, 150, 175, 200, 225 and 250.

## Rusty's wardrobe

Armour changes the fabric, while helmet, backpack, core and glove follow the pose. Matching helmet, armour, core and glove give a coloured outline with a gold edge. A full six-piece bonus still requires a matching weapon and pack. Take off all keeps the weapon and its stance. Equipment levels stay with their slots.

## Revision 18

[Wardrobe, weapon paths, boss adjustments and playtests](V18-BALANCE.md)

The Appearance sheet lets players assign owned looks to occupied slots. Cosmetics never contribute to a set bonus or damage. Slot removal or losing the last copy restores the default look. Legendary adds three tracer behaviours across the rack. Mythic adds a family effect to each third finisher. On waves 60, 75, 90 and every 15 after, a boss pays four additional waves of coins. The bounty can repeat and does not inflate field income or gear drops.

## Mobile revision 19

See [the mobile balance checks](V19-MOBILE.md). New battles use the new rules. Suspended battles retain the config and bonuses they started with.

* Main shots gain a gold ring at S, coloured fins at SS, echo wings at SSS, an orbit at Legendary and three prism stars at Mythic. The working tier determines these effects. They stay at the muzzle and fade during special warnings.
* Quick cycle starts when an active S or better gun completes its first family of six. Tracers and SS patterns then begin their next cooldown at three seconds instead of four. The bonus applies once and keeps the delay before the second strike.
* When a counter-family is suggested after defeat, players who have unlocked colour starters can try that family once on retry without losing their saved choice. Earlier players can flag its cards.
* Endless offers an optional trade after the normal reward at waves 30, 60 and 90. The first exchanges firepower and city health. The second trades boss damage against Power Shot charge. The last favours survival or fire rate. Skip costs nothing. The run keeps its plan.

## Revision 20 · Portrait skill tree and weapon paths

A gun has one automatic path. The earned S+ barrel is visible when firing even while its strength sleeps. At active S, the shape and motion of the muzzle and tracer identify the gun. At SS each of the 21 guns has a different opening stroke. SSS adds its finisher, Legendary adds a relay, and Mythic brings tracers back and empowers every third finisher. The item sheet previews the current move and the next unlock. Each stroke can hit a given machine once and can damage at most five. Reduced motion keeps the gun emblem still. Boss warnings suppress extra accents.

All guns share seven skill branches. A third card of one colour unlocks the first skill. A sixth unlocks its Legendary effect and activates Quick cycle for S or better. These powers last for the run. Stars on the tree indicate the second milestone. A Legendary card is independently labelled by its own rarity. Inspect the tree in Pause or Guide → Cards. No new combat inputs, stops or currency.

Drafts prefer choices outside the previous two hands, then favour synergies and skill thresholds. Guaranteed choices, recipes and restricted pools can still repeat. Endless tracks each gun's best wave and first clears of milestone bosses. The record follows the gun across tiers. Switching weapons during a suspended run leaves its record attached to the original gun.

New simulations set revision20. Older saved runs and replays retain their original combat rules. See [the mobile checks](V20-MOBILE.md) for results and limits.

## Revision 21 · The gear chase on mobile

The rack opens on a family of three. Switch families to compare attacks or use See all for the full set of 21. An item preview shows its Mythic form, how many Legendary ingredients can be used, which base it needs and the stage that opens the recipe. Looking at a goal never equips or consumes an item.

Legendary armour adds a shield worth 20% of maximum city health when a main boss wave starts. Mythic raises this to 35%. Equip an active Mythic weapon and Mythic armour from any sets to recharge the shared shield by 3% of maximum city health on each Starburst. A broken shield can rebuild to 15% from Starbursts alone. A larger active barrier keeps its higher capacity.

New runs ease Stage 24, prevent player pulls from dragging a pack into the city and exchange some late Endless formation points for health. From wave 90, a bounty boss earns two more waves of coins. Existing runs keep their rules. See the [mobile balance checks](V21-MOBILE.md).

## Revision 22 · Starting cards and boss weak points

- After Stage 10, pick a free starting card by name and effect. After Stage 20 the same family gives a second card. Switch families on the stage map without spending coins. Three and six cards in a family unlock its two skills.
- New boss warnings display sights on the attack's actual parts. Tap once per point. Rusty follows the selected part until it breaks, closes or the player aims away. Repeated taps give no damage or progress bonus. A timely manual counter still reloads SSS and higher weapon patterns. At ×4 the warning runs at ×1 and play then resumes at the chosen speed.

## Revision 23 · Legendary combinations

- Equipment keeps all nine tiers through Legendary and Mythic. Card rarity and equipment tier are separate. New battles add seven two-weapon recipes, bringing the total to 21. Both weapons need rank three. The player chooses the resulting card. Combo progress appears during ranking and the report suggests a recipe for the equipped weapons.
- Matching wall guns encourage their linked family during drafts. Three and six picks grant 15% and 30% total extra damage or healing to that pad for this run. These replace each other. No new equipment slots or currencies.
- In campaign, a mini-boss killed without losing city HP during the fight can earn one optional Black Market stop, up to wave 12. At the next eligible pick the player can take one displayed Epic for 20% of max city HP (deducted from current and max), or decline for free. The ordinary hand still follows. Guests and roads retain priority. No lethal trade, no mid-fight prompts.
- Existing replays continue with their previous draft pool, stats and ordering. Hailstorm in new runs adds 30% missile power once acquired.
