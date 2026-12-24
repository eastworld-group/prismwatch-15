"""The one list of pictures. To add a sprite: drop the file in place and, unless its row is already here, add one row.

Every length in `px` counts finished sprite pixels. Every point (x, y) is in pixels of the master.
Points that are left out are guessed from the picture. A file that is missing is only reported.
"""

# Sprite pixels. The battle shows one of them as about 1.2 to 1.5 field units, see src/render/game/pixels.ts.
HERO, HERO_MENU = 70, 124
BOSS, BOSS_SMALL = 200, 116
MACHINE = 1.8       # sprite pixels per unit of the radius: the side of a square as large as the picture
WORLD = (1080, 82)  # wide, JPEG quality: soft pictures, kept smooth

# ---- Rusty -------------------------------------------------------------------------------------------------------
# Battle only. The first picture can be a wind-up instead of a raised gun.
AIM_POSES = {'^': ('-up', '-wind'), '^!': ('-up-fire',)}

# One row per weapon. Slot = family and build in the game. Build 2 sleeps below fine.
WEAPON_PARTS = {
    'popgun': dict(grip='hands', file='popgun'),
    'rocket': dict(grip='shoulder', file='rocket', slot=('rook', 0)),
    'boulder': dict(grip='throw', file='boulder', slot=('rook', 1)),
    'volcano': dict(grip='shoulder', file='volcano', slot=('rook', 2)),
    'laser': dict(grip='hands', file='laser', slot=('juno', 0)),
    'flame': dict(grip='hands', file='flame', slot=('juno', 1)),
    'comet': dict(grip='hands', file='comet', slot=('juno', 2)),
    'blade': dict(grip='throw', file='blade', slot=('nix', 0)),
    'void': dict(grip='hands', file='void', slot=('nix', 1)),
    'doom': dict(grip='hands', file='doom', slot=('nix', 2)),
    'swarm': dict(grip='shoulder', file='swarm', slot=('hive', 0)),
    'lightning': dict(grip='hands', file='lightning', slot=('hive', 1)),
    'storm': dict(grip='shoulder', file='storm', slot=('hive', 2)),
    'prism': dict(grip='hands', file='prism', slot=('isla', 0)),
    'frost': dict(grip='hands', file='frost', slot=('isla', 1)),
    'aurora': dict(grip='hands', file='aurora', slot=('isla', 2)),
    'saw': dict(grip='throw', file='saw', slot=('bram', 0)),
    'hammer': dict(grip='swing', file='hammer', slot=('bram', 1)),
    'stronghold': dict(grip='hands', file='stronghold', slot=('bram', 2)),
    'ray': dict(grip='hands', file='ray', slot=('cosmo', 0)),
    'sonic': dict(grip='hands', file='sonic', slot=('cosmo', 1)),
    'bigbang': dict(grip='hands', file='bigbang', slot=('cosmo', 2)),
}
# Outfit name -> family of weapons. An outfit can reuse an entire family.
OUTFITS = {
    'rook': 'rook', 'juno': 'juno', 'nix': 'nix', 'hive': 'hive',
    'isla': 'isla', 'bram': 'bram', 'cosmo': 'cosmo',
}


def arsenal():
    families = {}
    for name, part in WEAPON_PARTS.items():
        if part.get('grip') not in ('shoulder', 'hands', 'throw', 'swing'):
            raise ValueError(f'{name}: missing or unknown grip in WEAPON_PARTS')
        if 'slot' in part:
            family, build = part['slot']
            slots = families.setdefault(family, {})
            if build in slots:
                raise ValueError(f'{name} and {slots[build]} both use {family} build {build}')
            slots[build] = name
    return {outfit: families[family] for outfit, family in OUTFITS.items()}


WEAPONS = arsenal()


def looks(arsenal_by_outfit):
    """The names wishes() asks for, their two parts and the first place to look for a painting."""
    for tier in ('d', 'c'):
        yield tier, (tier, 'popgun', f'hero/tiers/{tier}.png')
    for outfit, weapons in arsenal_by_outfit.items():
        for build, weapon in weapons.items():
            fine = f'{outfit}-{weapon}' if build else outfit
            folder = 'weapons' if build else 'outfits'
            if build != 2:
                plain = f'{outfit}-{weapon}'
                yield f'plain-{plain}', ('plain', weapon, f'hero/plain/{plain}.png')
            yield fine, (outfit, weapon, f'hero/{folder}/{fine}.png')
            yield f'legendary-{fine}', (f'legendary-{outfit}', weapon, f'hero/legendary/{fine}.png')
            if not build:
                yield f'mythic-{outfit}', (f'mythic-{outfit}', weapon, f'hero/mythic/{outfit}.png')


LOOKS = dict(looks(WEAPONS))
# How many columns beside his legs move with the weapon in the original paintings.
PAINTED_GRIP = {
    'bram': 26, 'legendary-bram': 28, 'mythic-bram': 28, 'plain-bram-saw': 22,
    'bram-hammer': 36, 'bram-hammer!': 34, 'plain-bram-hammer': 27, 'plain-bram-hammer!': 25,
    'legendary-bram-hammer': 35, 'legendary-bram-hammer!': 35,
    'isla': 14, 'legendary-isla': 14, 'mythic-isla': 14, 'plain-isla-prism': 17,
}

# look: file, body = (crown of the helmet, soles) so that he is always equally tall, muzzle, faces (which way the weapon points)
RUSTY = {name: dict(file=file) for name, (_, _, file) in LOOKS.items()}

# body, muzzle, and whether he holds it to the right.
for _name, _body, _muzzle, _right in (
    ('d', (105, 1178), (219, 790), False),
    ('c', (105, 1178), (219, 784), False),
    ('rook', (118, 1155), (131, 197), False),
    ('juno', (116, 1238), (48, 97), False),
    ('nix', (258, 1210), (246, 640), False),
    ('hive', (52, 1150), (1109, 387), True),
    ('isla', (95, 1263), (203, 820), False),
    ('bram', (72, 1256), (262, 951), False),
    ('cosmo', (85, 965), (70, 90), None),
    ('rook-boulder', (280, 1160), (860, 190), True),
    ('rook-volcano', (150, 1150), (130, 110), False),
    ('juno-flame', (120, 1230), (150, 290), False),
    ('juno-comet', (120, 1230), (120, 180), False),
    ('nix-void', (265, 1205), (960, 450), True),
    ('nix-doom', (305, 1205), (270, 650), False),
    ('hive-lightning', (55, 1145), (1130, 70), True),
    ('hive-storm', (55, 1145), (1100, 280), True),
    ('isla-frost', (140, 1255), (164, 310), False),
    ('isla-aurora', (320, 1290), (410, 500), False),
    ('bram-hammer', (75, 1245), (70, 1060), False),
    ('bram-stronghold', (75, 1250), (140, 450), False),
    ('cosmo-sonic', (85, 965), (114, 150), False),
    ('cosmo-bigbang', (85, 965), (106, 150), False),
    ('legendary-rook', (100, 1150), (150, 170), False),
    ('legendary-juno', (115, 1225), (60, 80), False),
    ('legendary-nix', (265, 1200), (230, 620), False),
    ('legendary-hive', (55, 1140), (1130, 380), True),
    ('legendary-isla', (95, 1290), (220, 810), False),
    ('legendary-bram', (75, 1255), (300, 900), False),
    ('legendary-cosmo', (85, 965), (140, 130), False),
    ('mythic-rook', (115, 1155), (170, 215), False),
    ('mythic-juno', (213, 1322), (50, 165), False),
    ('mythic-nix', (322, 1240), (200, 700), False),
    ('legendary-rook-boulder', (290, 1160), (920, 90), True),
    ('legendary-rook-volcano', (150, 1155), (120, 230), False),
    ('legendary-juno-flame', (128, 1225), (150, 280), False),
    ('legendary-juno-comet', (128, 1225), (180, 175), False),
    ('legendary-nix-void', (260, 1212), (860, 480), True),
    ('legendary-hive-storm', (58, 1143), (1105, 285), True),
    ('mythic-hive', (57, 1148), (1130, 405), True),
    ('mythic-isla', (142, 1338), (185, 870), False),
    ('legendary-nix-doom', (300, 1205), (275, 620), False),
    ('legendary-hive-lightning', (55, 1143), (1140, 110), True),
    ('legendary-isla-frost', (140, 1258), (160, 330), False),
    ('legendary-isla-aurora', (325, 1260), (400, 490), False),
    ('legendary-bram-hammer', (75, 1235), (70, 1090), False),
    ('legendary-bram-stronghold', (75, 1262), (60, 500), False),
    ('legendary-cosmo-sonic', (100, 1185), (175, 190), False),
    ('legendary-cosmo-bigbang', (112, 1185), (165, 175), False),
    ('plain-rook-rocket', (88, 962), (130, 165), False),
    ('plain-rook-boulder', (88, 962), (800, 100), True),
    ('plain-juno-laser', (88, 962), (80, 245), False),
    ('plain-juno-flame', (88, 962), (185, 290), False),
    ('plain-nix-blade', (88, 962), (200, 420), False),
    ('plain-nix-void', (88, 962), (775, 380), True),
    ('plain-hive-swarm', (88, 962), (835, 350), True),
    ('plain-hive-lightning', (88, 962), (905, 110), True),
    ('plain-isla-prism', (88, 962), (170, 655), False),
    ('plain-isla-frost', (88, 962), (175, 330), False),
    ('plain-bram-saw', (88, 962), (190, 700), False),
    ('plain-bram-hammer', (88, 962), (90, 870), False),
    ('plain-cosmo-ray', (88, 962), (75, 110), False),
    ('plain-cosmo-sonic', (88, 955), (190, 120), False),
    ('mythic-bram', (75, 1255), (290, 890), False),
    ('mythic-cosmo', (108, 1172), (185, 150), False),
):
    if _name in RUSTY:
        RUSTY[_name].update(body=_body, muzzle=_muzzle)
        if _right is not None:
            RUSTY[_name]['faces'] = 'right' if _right else 'left'

# The middle between his eyes, where it is not found by the round top of his helmet.
for _name, _lens in (('plain-bram-hammer', (530, 190)), ('rook-boulder', (530, 390)), ('legendary-rook-boulder', (535, 385)), ('legendary-isla-aurora', (740, 430))):
    RUSTY[_name]['lens'] = _lens
# Second poses that were drawn on their own, not over the first one: their body and muzzle. The feet are laid over each other.
for _name, _body, _muzzle in (
    ('mythic-rook', (110, 1155), (170, 215)),
    ('mythic-juno', (154, 1302), (75, 90)),
    ('mythic-nix', (310, 1236), (170, 610)),
    ('mythic-hive', (59, 1143), (1040, 310)),
    ('mythic-isla', (148, 1280), (180, 720)),
    ('mythic-bram', (112, 1327), (100, 470)),
    ('mythic-cosmo', (105, 1161), (240, 160)),
):
    RUSTY[_name]['fire'] = dict(body=_body, muzzle=_muzzle)

# ---- Bosses ------------------------------------------------------------------------------------------------------
# <id>.png, and <id>-hurt.png for the second half of the fight, on the same canvas. lamp: the light that comes on in a warning.
BOSSES = {_id: {} for _id in (
    'rivetmaw spindle-nest kilnback splitjaw hail-cabinet siege-parliament shuttlewight ladlejack twinpane hollow-crown '
    'salt-strider podmother dredger prism-idol dead-channel cinderbell frostvault storm-organ scrap-surgeon iron-regent '
    'slag-barge the-press coil-serpent thousand-eyes white-engine assembler-nine red-crucible belt-hydra core-keeper first-machine '
    'night-ferry sir-squall hard-cash miss-cutoff last-call captain-kipper mr-sunday madame-encore limelight dead-letter old-noon '
    'high-tea queen-selene crater-jack roaring-forty gravel-gert inkwell the-visitors lady-lumen the-landlord').split()}
# Where the marks of its moves lie on it (see tools/sprites/marks.mts): how wide it is drawn, in sprite pixels, and how far it is
# moved from its middle, in field units.
for _id, _size, _shift in (
    ('rivetmaw', 245, (0, 6)), ('spindle-nest', 200, (0, 20)), ('splitjaw', 200, (0, 12)), ('siege-parliament', 225, (0, 8)), ('shuttlewight', 200, (0, 25)),
    ('hollow-crown', 240, (0, 0)), ('prism-idol', 225, (0, 0)), ('the-press', 225, (0, 0)), ('assembler-nine', 215, (0, 0)), ('red-crucible', 225, (0, 0)),
    ('belt-hydra', 225, (0, 40)), ('core-keeper', 215, (0, 0)), ('first-machine', 230, (0, 0)),
    ('last-call', 170, (0, -35)), ('lady-lumen', 175, (0, 0)), ('crater-jack', 200, (-30, -20)),
):
    BOSSES[_id] = dict(size=_size, shift=_shift)
# A lamp is named with the file it was measured in, because a new drawing has it elsewhere.
BOSSES['the-visitors'].update(file=['alien-warship'], size=245, lamp={'alien-warship': (791, 833)})   # three admirals quarrel in it
BOSSES['roaring-forty'].update(file=['roaring-forty', 'dragon-source'], size=220, lamp={'dragon-source': (480, 495)})
BOSSES['gravel-gert'].update(file=['gravel-gert', 'crocodile-source'], mirror=True)   # its jaw belongs to the left

# ---- Machines ----------------------------------------------------------------------------------------------------
# machines/<id>.png, and machines/<coat>/<id>.png for another part of the journey. The number is the radius in the rules.
MACHINES = dict(warhead=11, dart=8, scout=13, swarmer=9, hulk=24, warden=19, splitter=17, mender=15, weaver=12, bomber=19,
                keg=15, skipper=12, blinker=13, parasol=20, lodestone=19, carrier=25)
MACHINES.update({'courier': 14, 'sandbag': 20, 'jumper-plug': 15, 'brake-star': 16, 'flashbulb': 14, 'pip': 12, 'hatch-pod': 19, 'triplets': 18, 'echo': 15})
MACHINES.update({'drummer': 17, 'nest-egg': 19, 'shutter': 16, 'spring-box': 15, 'ragpicker': 17, 'pinwheel': 14, 'crawler': 12, 'crawler-head': 13, 'soap-blower': 16})
# The same drawing again in another size: the eggs inside the egg, a fed rag picker, and bubbles for small and large machines (each also 1.6 times
# as large, like the elites). shutter-move.png is no movement: it is the closed shutter.
MACHINES.update({'nest-egg-mid': 14, 'nest-egg-small': 10.5, 'ragpicker-full': 20.5, 'bubble': 21, 'bubble-small': 16, 'bubble-big': 30})
DRAWN_AS = {'nest-egg-mid': 'nest-egg', 'nest-egg-small': 'nest-egg', 'ragpicker-full': 'ragpicker', 'bubble-small': 'bubble', 'bubble-big': 'bubble'}
# What falls on the city, in machines/falling/, drawn once for the whole journey and pointing straight down. Which part of it has which is in
# `looksOf` in src/render/game/pixelFoes.ts. Missiles lean like the warhead and are never wider than it: the second number is the most, without the outline, which adds up to two pixels. The small ones are the darts.
MISSILES = {**{name: (11, 14) for name in ('rivet-bomb', 'torpedo', 'milk-bottle', 'corkscrew', 'finned-dart', 'twin-tube', 'sky-whistle', 'moon-shell')},
            **{f'{name}-small': (8, 9) for name in ('milk-bottle', 'corkscrew', 'finned-dart', 'sky-whistle')}}
# Stones never lean. They tumble between two pictures, the second one is <name>-move.png.
STONES = {'meteor-big': 16, 'iron-meteor': 16, 'ice-comet': 16, 'star-stone': 16, 'meteor-small-1': 8, 'meteor-small-2': 8}
COATS = ('scrap', 'sky', 'space', 'alien')
# What flies nose first is drawn once for every slant. The number is how far the master itself leans, in degrees to the right.
NOSE_FIRST = dict(warhead=-17, dart=0)
SLANTS = (0, 15, 30, 45)
BIG = 1.6            # elites: as much larger as in the rules, in the same pixels

# ---- Things ------------------------------------------------------------------------------------------------------
# (sheet, prefix, folder, name of the file, how large its longer side is in sprite pixels). With a pair for the size the
# whole picture counts, so that pictures of one thing keep the same scale: its width there, and its width in sprite pixels.
THINGS = [('battle', 'wall', 'items/walls', _n, 40) for _n in ('missile-rack', 'chatter-gun', 'cold-lamp', 'spark-pole', 'repair-crane', 'scrap-mortar')]
_SETS = tuple(OUTFITS)
THINGS += [('battle', 'helper', 'items/helpers', _n, 38) for _n in _SETS]
THINGS += [('menu-things', 'helper-big', 'items/helpers', _n, 72) for _n in _SETS]
ICONS = [f'{_s}-{_p}' for _s in _SETS for _p in ('helmet', 'armour', 'glove', 'pack', 'core')] + [f'weapon-{_n}' for _n in sorted(WEAPON_PARTS)]
# Three looks: icons/plain for D, C and B, icons for A, S and SS, icons/grand for the rest. One that is missing shows the middle look.
THINGS += [('menu-items', _p, _f, _n, 46) for _p, _f in (('icon', 'items/icons'), ('icon-plain', 'items/icons/plain'), ('icon-grand', 'items/icons/grand')) for _n in ICONS]
THINGS += [('menu-things', 'chest', 'items/chests', f'{_k}-{_s}', (512, 104)) for _k in ('common', 'prime', 'legendary', 'mythic') for _s in ('closed', 'shake', 'open')]
THINGS += [('menu-things', 'small', 'items/small', _n, 24) for _n in (
    'coin energy gem lock star-full star-empty trophy wrench player overdrive ricochet freeze missile-rain '
    'family-blast family-city family-fire family-force family-ice family-shock family-swarm').split()]
THINGS += [('menu-things', 'medal', 'items/small', f'world-{_n}', 44) for _n in (
    '01-slums', '02-town', '03-highcity', '04-above', '05-clouds', '06-orbit', '07-moon', '08-space', '09-planets', '10-blackhole')]
# Files of their own, for borders in the style sheets: name, size in sprite pixels.
FRAMES = {**{_t: 40 for _t in ('d', 'c', 'b', 'a', 's', 'ss', 'sss', 'legendary', 'mythic')}, 'panel': 44, 'button': 40, 'button-pressed': 40}
# A and S were both plain gold. A gets the violet of its letter: the same picture, its light and shade on these colours, dark to light.
RAMPS = {'a': (0x120a20, 0x2e1a56, 0x432486, 0x643ab8, 0x8a5ce0, 0xb48cff, 0xf0e4ff)}

# ---- Worlds ------------------------------------------------------------------------------------------------------
# worlds/<file>.png, five stages each. Soft pictures with depth of field: a JPEG in src/art/pixel/worlds/, shown smooth.
# A world without a picture shows the nearest earlier one.
# floor: how far down the picture Rusty's soles are, 0 to 1. dim: how much the sky behind the fight is darkened, 0 to 1.
# shade: the colour of its shadows, laid lightly over the sprites. light, sun: the colour of its light and the side it
# comes from (x, y; -1 left and up, 1 right and down). motes: what drifts in the air.
WORLDS = {
    1: dict(file='01-slums', floor=.885, shade=0x3a3a5c, light=0xffb060, sun=(-1, -.4), motes='ember'),
    2: dict(file='02-town', floor=.885, shade=0x33406e, light=0xffc070, sun=(-1, -.4), motes='ember'),
    3: dict(file='03-highcity', floor=.885, shade=0x3a3a70, light=0xffd890, sun=(1, -.4), motes='dust'),
    4: dict(file='04-above', floor=.885, dim=.3, shade=0x3a6070, light=0xffe6a8, sun=(1, -.8), motes='dust'),
    5: dict(file='05-clouds', floor=.885, dim=.3, shade=0x4a6080, light=0xffe6c0, sun=(1, -.8), motes='dust'),
    6: dict(file='06-orbit', floor=.885, shade=0x3a3880, light=0x7ad8ff, sun=(1, 1), motes='star'),
    7: dict(file='07-moon', floor=.885, shade=0x3c4250, light=0xf4f8ff, sun=(1, -1), motes='dust'),
    8: dict(file='08-space', floor=.885, shade=0x33306a, light=0xa8c0ff, sun=(-1, -1), motes='star'),
    9: dict(file='09-planets', floor=.885, shade=0x6a2838, light=0xffa050, sun=(1, -.6), motes='ember'),
    10: dict(file='10-blackhole', floor=.885, shade=0x3a2060, light=0xffa860, sun=(-1, -1), motes='star'),
}

# bits/<name>.png and optional <name>-move.png, measured across the first pose.
BITS = {
    'bomb': 34, 'beacon': 30, 'supply': 40, 'mine': 20,
    'boost-overdrive': 28, 'boost-ricochet': 28, 'boost-freeze': 28, 'boost-rain': 28,
    'shard-1': 8, 'shard-2': 10, 'shard-3': 12, 'coin': 14,
}
