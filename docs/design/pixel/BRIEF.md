# Version 13: the design guide

One guide, no old layers. When a picture or a plan disagrees with this page, the page wins. Everything is our own design: references teach quality, nothing is copied and no game, film, artist or character is named in prompts, files or commits.

## The game in five lines
1. A portrait, one-thumb missile defence for the browser. Rusty stands on the roof and fights by himself; hands-free play must be able to win. Tapping, sliding and holding on a boss is fun on top.
2. The player's game is the plan: which weapon, which gear, which cards. Every item has ONE clear buff.
3. Rusty starts bare and poor. Everything he becomes comes from gear, step by step, always the same Rusty.
4. Slow, visible growth over a long campaign: no strong tier early, always a next step in sight. Never pay to win, no daily chores.
5. Calm screens, few things at once, readable on a phone at x2 and x4.

**The concept is settled (decided by the player).** Version 13 changes the look, the bosses, the chapters and the items above SSS. The core loop, the cards, merging and the controls of version 11 stay.

## The look
**This style is final (decided by the player).** From here on it is only applied, never redesigned.

**16-bit sprites on a small stage with depth.** Sprites are real pixel art. Only the stage around them is modern: planes at different distances, soft far background, warm lamp light, a little steam. The stage never covers or softens a sprite.

`hero/BAR.png` is the bar, called perfect by the player: beginner, golden Rusty and full rocket outfit. Every new sprite is laid beside it and must look as if the same hand made it on the same day.

| Rule for every sprite: hero, boss, machine, helper, item | |
|---|---|
| Made with | the image generator, then reduced to a true pixel grid. Never drawn with code |
| Pixels | square, clearly visible, the same size on everything in one scene |
| Colours | 24 to 48 in a sprite, three to five hard steps per material, shadows cooler |
| Outline | dark, coloured, closed |
| Light | one, from the upper left |
| Shape | known at once as a black silhouette; few large details |
| Never | glow, blur, bloom, soft gradient, haze or particles inside the sprite; vector look; tiny gears everywhere |

The game adds light, steam and sparks itself, sparingly.

**Seating sharp sprites in a soft world:** a hard pixel shadow on the platform, the world's light as a thin rim and a slight tint, flashes that light the surroundings for a moment, slow mist, dust and a mild vignette behind or in front of the action, and a small shift between near and far. Never finer pixels: more resolution turns a sprite into an illustration.

## The age
**1920s steampunk.** Barnstorming flyers, mail pilots, polar airships, circus acts, foundries, early radio, ocean liners, locomotives, jazz halls. Riveted boilers, gauges, valves, copper pipe, wood, leather, headlamps. Early Art Deco steps and sunbursts, mostly on high tiers. Tobacco brown, oxblood, bottle green, navy, cream, brass, copper, gunmetal, scarf red.
No knights, no fantasy, no magic, no chrome fins of the 1950s.

## Chosen
`hero/RUSTY.png` is Rusty, approved by the player. Every outfit, tier, icon and movement starts from it.

**Never changes:** red scarf, one red glove, height, body, stance family, head size, pixel size, and no face.
**Helmet** is gear and may change. Always a closed metal mask, two dark slanted lenses under a strong brow, three speed lines on the shell. Free: shell shape, metal, colour, lens colour, grille, ear pieces, add-ons. Never a tall fin or crest, teardrop eye holes or a row of upright mouth slits (those belong to a known film hero).
**Changes with gear:** jacket or coat, trousers, boots, belt, pack, second glove, pose, weapon. A big weapon is as large as he is and is really held; its weight shows.

## The body plan
About 4.5 heads tall, helmet included. The figure is about 100 real pixels high. Shoulders about 1.7 heads wide, compact torso, belt just below the middle, legs about 42%, wide firm stance, small feet, simple strong hands. Three-quarter view. Not human proportions, not a child, no visible joints: clothes run across them.

Target sizes are 128 pixels for menu art, 64 for battle and 32 for icons. Clean up each size separately.

**Prismwatch V3 keeps the 16-bit look.** The approved Rocket stance carries the launcher against the shoulder with both elbows bent. Keep the mask visible, feet planted and the support glove under the barrel. Show the gear the player equipped in each slot. Match these points on Home, in the rack and in battle.

Hold whole-pixel drawings for at least 80 ms even at ×4. Use distinct angles and a drawn turn. Keep the motion of the projectiles and light smooth. The earlier mesh animation remains on looks waiting for their own frames. See `docs/V3.md` for the rollout.

## Outfits
| Set | Who | Helmet | Weapon |
|---|---|---|---|
| Rook | siege gunner of a steam railway, greatcoat, chimneys | riveted copper, fire behind the grille | boiler rocket launcher |
| Juno | sharpshooter, long split coat, spats | slim brass and teal, telescope lens | lens rifle |
| Nix | circus flyer, jersey, sash, puttees | ivory and gold, circus stripe, violet lenses | ring of propeller blades |
| Hive | radio sergeant, fleece collar, cartridge belts | olive steel, headphones, aerial | seven-barrel swarm launcher |
| Isla | polar airship explorer, quilted coat | white and silver, ice-blue lenses | prism lantern |
| Bram | foundry smith, apron, steam gauntlet | dark iron, welding plate, orange lenses | gear saw |
| **Cosmo** (new, seventh set) | moon traveller as people of the 1920s dreamed him: padded silver-grey pressure suit, brass collar ring, air tanks, star charts on the belt | polished nickel with brass rim, mint-green lenses, small ball antenna | ray gun |

Each piece (helmet, armour, glove, core, pack, weapon) must be known alone as an icon and again on him.

## Fourteen weapons, no two alike (asked for by the player)
**The shooting keeps its feel (decided by the player):** paths, rhythm, trails, muzzle flash and explosions stay as in version 11. New sprites only replace the flying thing itself, and no shot is drawn bloated.

Every weapon has its own outline, its own shot, its own colour, its own movement in the sky and its own sound. A player who sees one second of a battle names the weapon.

| Weapon | What flies |
|---|---|
| Siege Rocket | one fat rocket with smoke, big round blast |
| Boulder Thrower | tumbling rock in an arc, dust and splinters |
| Lance Laser | one thin straight red line through everything |
| Flame Jet | short broad tongue of fire |
| Blade Thrower | spinning blades that curve back |
| Void Caster | dark globe that pulls machines in |
| Swarm Launcher | a cloud of small missiles, each on its own path |
| Lightning Coil | jagged arc that jumps from machine to machine |
| Prism Splitter | a fan of coloured rays |
| Frost Lamp | wide pale cone, ice crystals on what it touches |
| Great Saw | large gear that rolls through and bounces off the walls |
| Wall Hammer | shock along the wall, the wall guns fire together |
| **Ray Gun** (Cosmo) | glowing green rings, one after the other, that grow and pass through |
| **Sonic Horn** (Cosmo) | broad curved sound waves that push machines back and shake armour loose |

Special weapon of Cosmo: **Big Bang**, ray gun and horn in one.

## Tiers
D tin and patches, C clean tin and leather, B iron and copper, **A golden Rusty**, S engraved gold, SS red-hot seams and steel, SSS dark enamel and prism glass. Each step improves two or three things the eye finds at once. Never a sudden new person.

**Nine tiers in all (decided by the player): D, C, B, A, S, SS, SSS, LEGENDARY, MYTHIC**, for every place.
- **Chests are the gamble**: Legendary is a very rare pull, Mythic an extremely rare one. Odds and the count to the guaranteed one are on screen. Chests are earned by playing, never bought with money.
- **Merging is the sure way**: three SSS of a place make a Legendary, three Legendary a Mythic.
- **Every weapon has a Legendary form** with a name of its own, a wild new shape and one power that nothing else has. Mythic takes that power a step further.
- Legendary look: dark enamel, gold and one strong colour of its set. Mythic look: prism glass, a second moving part, a silhouette nobody else has. Still Rusty.

## Bosses are real 16-bit sprites
Sixteen characters, listed in `chapters/CHAPTERS.md`. The first boss sheets (`bosses/sheet*.png`, `bosses/dragon.png`, `boss.png`) are idea sketches: the characters stay, the look does not. The rules in the table above count twice here.
- One powerful compact mass with a face, a posture and one surprising idea. Animal body language is welcome in a machine. The player asked for variety: monsters, a dragon, a flying saucer, a spaceship. In our world a saucer is riveted brass and a spaceship has funnels and portholes, as people of the 1920s dreamed them.
- Built of three to five big parts that can move and be hit alone.
- Weak spots are lamps or valves of the machine itself: bright pixels with a dark ring.

## Size of the bosses
Not super big. On a 540 wide field: last boss of a stage 260 to 300 wide with arms, small boss 150 to 180, only the two chapter bosses up to 340. They stay in the upper third with open sky around them. No screen-filling close-ups. Marks at least 90 apart and 56 wide.

## Machines and helpers
**Machines** (the ordinary enemies): 24 to 60 pixels, one idea each, known by silhouette at x4. Every chapter brings its own family, with its own colours and movement.
**Helpers**: small, cute, floating robots. Never a second Rusty, no animal ears or tails.

## Worlds
Ten worlds, five stages each: **the Slums, the Town, the High City, Above the City, the Clouds, Orbit, the Moon, Deep Space, the Planets, the Black Hole** (table in `chapters/CHAPTERS.md`). `worlds/04-above.png` and `worlds/06-orbit.png` are approved by the player and set the style: **a soft, deep, lit world behind sharp pixel sprites.** The road from poor to splendid, and from Earth into the unknown, must be felt in every picture.
- **Depth like a lit miniature stage (asked for by the player), from layers, light and blur, never from more objects:** a far layer with strong blur, the landmark with a light blur, a sharp platform seen slightly from above. The layers shift softly against each other, figures cast hard pixel shadows, machines come out of the haze small and dim and are at full size before they matter.
- **The ten pictures in `worlds/` are final (decided by the player).** An emptier set (`worlds/calm/`) was tried and turned down. Do not repaint them. Nothing is added on top except the depth described above: calm in battle comes from strong outlines on the sprites, few particles and a slightly darker world during a boss.
- Sky: painted, wide, one mood of light, small pixel stars or dust.
- Far and middle: buildings, cables, pipes, out of focus like a small model stage.
- The platform where Rusty stands is sharp pixel art, and dark enough that he stands out.
- Large out-of-focus pipes or masts frame the lower corners.
- The middle of the sky stays calm: missiles must read there. The game darkens bright skies a little behind the action.
