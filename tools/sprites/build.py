#!/usr/bin/env python3
"""Cuts every master of table.py into a true-pixel sprite and packs them into src/art/pixel/.

    python3 tools/sprites/build.py [--masters DIR] [--check NAME] [--force]

The masters are not in git. What has not changed, or has no master here, is taken over from the sheets that are already built.
"""
import hashlib, json, os, sys
from multiprocessing import Pool
from pathlib import Path
import numpy as np
from PIL import Image
sys.path.insert(0, str(Path(__file__).parent))
import parts
import pixel
import table

ROOT = Path(__file__).resolve().parents[2]
OUT, LOCK = ROOT / 'src/art/pixel', Path(__file__).parent / 'lock.json'
SIDE = 1024
UNIT = 1.385         # field units covered by one sprite pixel on most phones
ENGINE = hashlib.sha256((Path(__file__).parent / 'pixel.py').read_bytes()).hexdigest()


def masters(subfolder='hero/tiers'):
    given = sys.argv[sys.argv.index('--masters') + 1] if '--masters' in sys.argv else os.environ.get('PIXEL_MASTERS')
    for place in ([Path(given)] if given else [ROOT / 'docs/design/pixel', ROOT.parent / 'v12-pixel/docs/design/pixel']):
        if (place / subfolder).is_dir():
            return place
    return None


def find(base, names, folder=''):
    for name in ([names] if isinstance(names, str) else names):
        path = base / folder / (name if name.endswith('.png') else name + '.png') if base else None
        if path and path.is_file():
            return path
    return None


# Pictures of the Gravity Staff. A grand one still missing borrows the fine one.
STAFF = {'plain-nix-void': ['plain'], 'nix-void': ['fine'], 'legendary-nix-void': ['legendary', 'fine']}


def heroes(base, old, folder=None):
    marks = base / 'hero/aim-muzzles.json' if base else None
    muzzles = json.loads(marks.read_text()) if marks and marks.is_file() else {}
    # The cosmic costumes of the Mythic looks. They take the place of the first ones in all four pictures.
    new_marks = base / 'hero/mythic2/marks.json' if base else None
    cosmic = json.loads(new_marks.read_text()) if new_marks and new_marks.is_file() else {}
    # The same costumes with a calmer coat: they win over mythic2.
    calm_marks = base / 'hero/mythic4/marks.json' if base else None
    if calm_marks and calm_marks.is_file():
        cosmic = {**cosmic, **json.loads(calm_marks.read_text())}
    staff_marks = base / 'hero/staff/marks.json' if base else None
    staff = json.loads(staff_marks.read_text()) if staff_marks and staff_marks.is_file() else {}
    if folder is None and base:
        folder = base / 'hero/parts'
    available = parts.read(folder) if folder else None
    for look, row in table.RUSTY.items():
        stem = row['file'].removesuffix('.png')
        path = find(base, row['file'])
        painted = {'': (path, dict(row, kind='rusty', tall=table.HERO))}
        # The moment of the shot: the same picture box and the same place for his body.
        fire = find(base, stem + '-fire')
        alone = row.get('fire')
        painted['!'] = fire, dict(row, kind='rusty', tall=table.HERO, optional=True, **(alone or {'like': str(path) if path else None}))
        for tag, endings in table.AIM_POSES.items():
            pose = find(base, [stem + end for end in endings])
            opts = dict(row, kind='rusty', tall=table.HERO, optional=True, like=str(path) if path else None)
            if pose:
                # Paths relative to hero/ keep plain, legendary and mythic names distinct.
                key = pose.relative_to(base / 'hero')
                keys = (str(key), f'hero/{key}', str(key.with_suffix('')), look + tag, f'rusty/{look}{tag}')
                point = next((muzzles[k] for k in keys if k in muzzles), None)
                opts.pop('lens', None)
                if isinstance(point, dict):
                    if 'lens' in point:
                        opts['lens'] = point['lens']
                    # A raised master may be taller than the one at rest: it says itself where he stands and how tall he is.
                    if 'feet' in point and 'body' in point:
                        opts.pop('like', None)
                        opts.update(feet=point['feet'], body=point['body'], painted=True)
                    point = [point['x'], point['y']] if 'x' in point and 'y' in point else point.get('muzzle')
                if point is not None:
                    opts['muzzle'] = point
                else:
                    opts.pop('muzzle', None)  # Guess on this drawing, never use the old barrel.
                if pose.stem.endswith('-wind'):
                    opts['wind'] = True
            painted[tag] = pose, opts

        folder2, mark_of = None, cosmic
        mine = [f"{f}/{look.removeprefix('mythic-')}" for f in ('mythic4', 'mythic2')] if look.startswith('mythic-') else []
        if any(f'{name}.png' in cosmic for name in mine):
            folder2 = next(name for name in mine if f'{name}.png' in cosmic)
        elif look in STAFF:
            mark_of = staff
            folder2 = next((f'staff/{name}' for name in STAFF[look] if f'staff/{name}.png' in staff), None)
        if folder2:
            for tag, suffix in (('', ''), ('!', '-shot'), ('^', '-aim'), ('^!', '-aim-shot')):
                key = f'{folder2}{suffix}.png'
                pose = find(base, f'hero/{key}')
                if not pose or key not in mark_of:
                    continue
                m = mark_of[key]
                opts = dict(row, kind='rusty', tall=table.HERO, painted=True, feet=m['feet'], body=m['body'], lens=m['lens'], muzzle=[m['x'], m['y']])
                if tag:
                    opts['optional'] = True
                if tag == '^' and look in ('mythic-nix', 'mythic-bram'):
                    opts['wind'] = True
                painted[tag] = pose, opts

        # A painting wins for the entire look, including paintings available only in the old sheets.
        name = f'rusty/{look}'
        cached = [old[name + tag] for tag in (*painted, '@menu') if name + tag in old]
        use_parts = not any(p for p, _ in painted.values()) and all(e['data'].get('parts') for e in cached)
        states = painted
        if use_parts:
            outfit, weapon, _ = table.LOOKS[look]
            part = table.WEAPON_PARTS[weapon]
            layers = parts.poses(folder, available, outfit, part) if available else {}
            states = {tag: (layers.get(tag), dict(kind='rusty', tall=table.HERO, optional=bool(tag),
                          wind=tag == '^' and part['grip'] in ('throw', 'swing'))) for tag in painted}
        # A set with only a firing or raised master still needs a rest picture to be selectable.
        rest_cached = name in old and bool(old[name]['data'].get('parts')) == use_parts
        if not states[''][0] and not rest_cached:
            nearest = next(((p, opts) for p, opts in states.values() if p), None)
            if nearest:
                states[''] = nearest
        rest, opts = states['']
        states['@menu'] = rest, dict(opts, tall=table.HERO_MENU)
        for tag, (source, options) in states.items():
            was = old.get(name + tag)
            if not source and was and bool(was['data'].get('parts')) != use_parts:
                continue  # Never bring a composed state across to a painting.
            yield name + tag, source, 'menu' if tag == '@menu' else 'rusty', options


def jobs(base, old=None, folder=None):
    """(name, source, sheet, options) for everything in the table."""
    yield from heroes(base, old or {}, folder)
    for at, (boss, row) in enumerate(table.BOSSES.items()):
        sheet, file = f'boss-{at // 8}', row.get('file', boss)
        path = find(base, file, 'bosses/16bit')
        hurt = find(base, [f'{f}-hurt' for f in ([file] if isinstance(file, str) else [boss, *file])], 'bosses/16bit')
        big = row.get('size', table.BOSS)
        for tag, size in (('', big), ('@small', round(big * table.BOSS_SMALL / table.BOSS))):
            yield f'boss/{boss}{tag}', path, sheet, dict(row, kind='boss', wide=size)
            strike = find(base, path.stem + '-attack', path.parent) if path else None
            yield f'boss/{boss}!{tag}', strike, sheet, dict(row, kind='boss', wide=size, like=str(path) if path else None, optional=True)
            # The second picture of its standing about, marked with a plus.
            yield f'boss/{boss}+{tag}', find(base, path.stem + '-move', path.parent) if path else None, sheet, dict(row, kind='boss', wide=size, like=str(path) if path else None, optional=True)
            yield f'boss/{boss}-hurt{tag}', hurt, sheet, dict(row, kind='boss', wide=size, like=str(path) if path else None, optional=True)
    for machine, radius in table.MACHINES.items():
        for coat in ('', *table.COATS):
            path = find(base, table.DRAWN_AS.get(machine, machine), f'machines/{coat}'.rstrip('/'))
            for big in (1, table.BIG):
                for slant in table.SLANTS if machine in table.NOSE_FIRST else (0,):
                    name = f'machine/{machine}' + (f'@{coat}' if coat else '') + ('!' if big > 1 else '') + (f'#{slant}' if slant else '')
                    yield name, path, 'battle', dict(kind='machine', side=round(radius * big * table.MACHINE, 1), slant=slant, lean=table.NOSE_FIRST.get(machine, 0), optional=bool(coat or slant or big > 1))
                if path and machine not in table.NOSE_FIRST:
                    yield f'{name}+', find(base, path.stem + '-move', path.parent), 'battle', dict(kind='machine', side=round(radius * big * table.MACHINE, 1), slant=0, lean=0, like=str(path), optional=True)
    for name, (radius, widest) in table.MISSILES.items():
        path = find(base, name.removesuffix('-small'), 'machines/falling')
        for slant in table.SLANTS:
            yield f'machine/{name}' + (f'#{slant}' if slant else ''), path, 'battle', dict(kind='machine', side=round(radius * table.MACHINE, 1), slant=slant, lean=0, widest=widest, optional=slant > 0)
    for name, radius in table.STONES.items():
        path = find(base, name, 'machines/falling')
        for big in (1, table.BIG) if radius > 8 else (1,):
            tag, size = f'machine/{name}' + ('!' if big > 1 else ''), dict(kind='machine', side=round(radius * big * table.MACHINE, 1), slant=0, lean=0)
            yield tag, path, 'battle', dict(size, optional=big > 1)
            if path:
                yield f'{tag}+', find(base, f'{name}-move', 'machines/falling'), 'battle', dict(size, like=str(path), optional=True)
    for bit, wide in table.BITS.items():
        path = find(base, bit, 'bits')
        yield f'bit/{bit}', path, 'battle', dict(kind='bit', wide=wide)
        if path:
            yield f'bit/{bit}+', find(base, bit + '-move', 'bits'), 'battle', dict(kind='bit', wide=wide, like=str(path), optional=True)
    for sheet, prefix, folder, name, side in table.THINGS:
        size = dict(whole=side) if isinstance(side, tuple) else dict(longest=side)
        yield f'{prefix}/{name}', find(base, name, folder), sheet, dict(size, kind='thing', optional=prefix in ('icon-plain', 'icon-grand'))
    for name, side in table.FRAMES.items():
        yield f'frame/{name}', find(base, name, 'items/frames'), 'frames', dict(kind='thing', longest=side, **({'ramp': table.RAMPS[name]} if name in table.RAMPS else {}))


def stamp(path, options):
    h = hashlib.sha256(ENGINE.encode())
    if isinstance(path, parts.Layers):
        h.update(Path(parts.__file__).read_bytes())
        for png in path.files:
            h.update(png.read_bytes())
        h.update(json.dumps([path.body, path.weapon, path.standing], sort_keys=True).encode())
    else:
        h.update(path.read_bytes())
    if options.get('like'):
        h.update(Path(options['like']).read_bytes())
    h.update(json.dumps({k: v for k, v in options.items() if k not in ('like', 'file', 'optional', 'fire')}, sort_keys=True).encode())
    return h.hexdigest()[:16]


def opened(path):
    image = path if isinstance(path, Image.Image) else Image.open(path)
    if image.mode == 'RGBA':
        # What was cut out already goes back onto plain paper, so that every master is read alike.
        ground = Image.new('RGBA', image.size, (242, 242, 242, 255))
        ground.alpha_composite(image)
        image = ground
    return image.convert('RGB')


def bounds(path):
    rgb = np.array(opened(path) if isinstance(path, (str, Path)) else path)
    return pixel.box(~pixel.paper(rgb))


def around(m):
    """Like grow, and the corners too."""
    wide = m | pixel.shift(m, 0, 1) | pixel.shift(m, 0, -1)
    return wide | pixel.shift(wide, 1, 0) | pixel.shift(wide, -1, 0)


def tail(sprite, faces):
    """Splits the loose end of the red scarf from the rest, so that it can wave alone. Returns (body, tail or None, x, y, side it blows to)."""
    a = np.array(sprite)
    none = (sprite, None, 0, 0, 0)
    solid = a[..., 3] > 0
    L = pixel.lab(a[..., :3])
    h, w = solid.shape
    red = solid & (L[..., 1] > .1) & (L[..., 2] > .02) & (L[..., 2] < L[..., 1] * .95) & (L[..., 0] > .2)
    # Its dark folds and ragged ends too.
    red |= solid & around(red) & (L[..., 1] > .045) & (L[..., 2] > 0) & (L[..., 0] < .62) & (L[..., 1] > L[..., 2])
    red[int(h * .47):] = False
    parts = [p for p in pixel.islands(red) if p[0] > h * .8]
    if not parts:
        return none
    part = max(parts, key=lambda p: np.ptp(np.where(p[1].any(0))[0]))[1]
    xs = np.where(part.any(0))[0]
    feet = np.where(solid[int(h * .9):].any(0))[0]
    middle = (feet[0] + feet[-1]) / 2
    side = -1 if middle - xs[0] > xs[-1] - middle else 1
    end = xs[0] if side < 0 else xs[-1]
    tip = np.zeros_like(part)
    tip[:, end] = part[:, end]
    # Try straight cuts, upright and level, and take the shortest that leaves nearly all of it loose.
    best = None
    def attempt(cut):
        nonlocal best
        loose = pixel.flood(tip & ~cut, part & ~cut)
        size = int(loose.sum())
        if size < h * .7:
            return
        rest = part & ~loose
        ys, cols = np.where(rest)
        # What stays is the knot: low, under the helmet.
        astray = int((rest & (np.arange(h)[:, None] < h * .22)).sum()) + int((np.abs(cols - middle) > h * .2).sum())
        seam = int((pixel.grow(loose) & rest).sum())
        # And not so deep that the knot goes along: it carries his head.
        rows, cols = np.where(loose)
        deep = int(((rows > h * .2) & (side * (cols - middle) < h * .06)).sum())
        cost = seam + astray * .5 + deep * .6 - size * .02
        if best is None or cost < best[0]:
            best = (cost, loose, seam, astray)
    for step in range(int(h * .04), int(h * .24)):
        x = int(round(middle + side * step))
        cut = np.zeros_like(part)
        if side < 0:
            cut[int(h * .22):, max(0, x):] = True
        else:
            cut[int(h * .22):, :x] = True
        attempt(cut)
    for y in range(int(h * .12), int(h * .4)):
        cut = np.zeros_like(part)
        cut[y:] = True
        attempt(cut)
    if best is None or best[3] > h * .12 or best[2] > h * .24:
        return none
    loose = best[1]
    dark = solid & ~red & (L[..., 0] < .36)
    other = solid & ~dark & ~loose
    keep = loose | (around(loose) & dark & ~pixel.grow(other))
    # Crumbs of its edge and bright tips that hang on nothing else go along.
    whole = pixel.islands(solid)[0][1]
    for size, piece in pixel.islands(whole & ~keep)[1:]:
        if size < h * .7 and np.where(piece.any(1))[0][-1] < h * .5 and (around(piece) & keep).any():
            keep = keep | piece
    y0, y1, x0, x1 = pixel.box(keep)
    body = a.copy()
    body[keep] = 0
    out = np.zeros_like(a)
    out[keep] = a[keep]
    return Image.fromarray(body), Image.fromarray(out[y0:y1, x0:x1]), int(x0), int(y0), side


def again(job):
    """Puts the scarf back and cuts it off anew."""
    name, sprite, data, scarf = job
    whole = sprite.copy()
    whole.alpha_composite(scarf, (data['scarf'][0], data['scarf'][1]))
    whole, loose, x, y, side = tail(whole, data['faces'])
    data = {k: v for k, v in data.items() if k != 'scarf'}
    return name, whole, dict(data, scarf=[x, y, side]) if loose else data, loose


def lantern(a):
    """The brightest warm spot near the middle: what lights up when nobody said which lamp."""
    L = pixel.lab(a[..., :3])
    hot = (a[..., 3] > 0) & (L[..., 0] > .8) & (L[..., 2] > .04)
    parts = [p for p in pixel.islands(hot)[:12] if p[0] > 3]
    if not parts:
        return None
    h, w = hot.shape
    def rank(p):
        ys, xs = np.where(p[1])
        return p[0] ** .5 - abs(xs.mean() - w / 2) / w * 6 - abs(ys.mean() - h / 2) / h * 4
    ys, xs = np.where(max(parts, key=rank)[1])
    return [int(round(xs.mean())), int(round(ys.mean()))]


def ramp(sprite, colours):
    """The same light and shade in other colours: the darkest pixel gets the first one, the lightest the last."""
    a, steps = np.array(sprite), np.array([[c >> 16, c >> 8 & 255, c & 255] for c in colours], float)
    on = a[..., 3] > 0
    light = pixel.lab(a[on][:, :3])[:, 0]
    order = (light - light.min()) / max(float(np.ptp(light)), 1e-6) * (len(steps) - 1)
    a[on, :3] = steps[np.round(order).astype(int)]
    return Image.fromarray(a)


def make(job):
    name, path, sheet, o = job
    if isinstance(path, parts.Layers):
        path, marks = parts.compose(path)
        o = dict(o, **marks)
    image = opened(path)
    if o['kind'] == 'machine':
        whole = pixel.straight(image, -o['lean']) if o['lean'] else image
        y0, y1, x0, x1 = bounds(o.get('like') or whole)
        # Measured upright, so it does not grow when it leans.
        pitch = max(((y1 - y0) * (x1 - x0)) ** .5 / o['side'], (x1 - x0) / o.get('widest', 1e6))
        if o['lean'] or o['slant']:
            image = pixel.straight(image, o['slant'] - o['lean'])
    elif o['kind'] != 'rusty' or 'body' not in o:
        y0, y1, x0, x1 = bounds(o.get('like') or image)
    if o['kind'] == 'rusty':
        crown, sole = o['body'] if 'body' in o else (y0, y1)
        pitch = (sole - crown) / o['tall']
    elif o['kind'] == 'thing':
        pitch = max(y1 - y0, x1 - x0) / o['longest'] if 'longest' in o else o['whole'][0] / o['whole'][1]
    elif o['kind'] in ('boss', 'bit'):
        pitch = (x1 - x0) / o['wide']
    sprite, (left, top, px, py) = pixel.cut(image, pitch)
    at = lambda p: [int(round((p[0] - left) / px - .5)), int(round((p[1] - top) / py - .5))]
    data = {}
    if o['kind'] == 'rusty':
        a = np.array(sprite)[..., 3] > 0
        if 'feet' in o:
            if not o.get('painted'):
                data['parts'] = True
            data['pivot'] = [int(round((o['feet'][0] - left) / px)), int(round((o['feet'][1] - top) / py))]
            if 'held' in o:
                data['grip'] = max(0, min(sprite.width - 1, int(round((o['held'] - left) / px))))
        elif o.get('like'):
            # Both poses share the feet of the first, so nothing jumps.
            first = ~pixel.paper(np.array(opened(o['like'])))
            low = np.where(first[int(sole - (sole - crown) * .07):int(sole)].any(0))[0]
            data['pivot'] = [at(((low[0] + low[-1]) / 2, 0))[0], min(sprite.height, at((0, sole))[1] + 1)]
        else:
            feet = np.where(a[int(a.shape[0] * .93):].any(0))[0]
            data['pivot'] = [int((feet[0] + feet[-1] + 1) // 2), sprite.height]
        data['faces'] = -1 if o.get('faces', 'left') == 'left' else 1
        if o.get('wind'):
            data['wind'] = True
        # The waist, where the upper half slides over the lower one.
        feet_y = data['pivot'][1] if 'feet' in o else sprite.height
        data['belt'] = int(round(feet_y - o['tall'] * .42))
        if 'lens' in o:
            data['lens'] = at(o['lens'])
        if 'muzzle' in o:
            data['muzzle'] = at(o['muzzle'])
        elif '^' in name:
            # While a mark is missing, look along the top of the raised weapon.
            data['guess'] = True
            rows, cols = np.where(a)
            side = (cols - data['pivot'][0]) * data['faces'] > 5
            if side.any():
                rows, cols = rows[side], cols[side]
            tip = rows <= rows.min() + 2
            data['muzzle'] = [int(np.median(cols[tip])), int(np.median(rows[tip]))]
        else:
            data['guess'] = True
            column = 0 if data['faces'] < 0 else sprite.width - 1
            data['muzzle'] = [column, int(np.where(a[:, column])[0].mean())]
        sprite, scarf, sx, sy, side = tail(sprite, data['faces'])
        if scarf:
            data['scarf'] = [sx, sy, side]
        return name, sprite, data, scarf
    centre = o.get('centre', ((x0 + x1) / 2, (y0 + y1) / 2))
    data['pivot'] = at(centre) if o['kind'] == 'boss' or o.get('like') else [sprite.width // 2, sprite.height // 2]
    if o.get('mirror'):
        # Only the picture turns: its middle stays where it was measured.
        sprite, data['pivot'][0] = sprite.transpose(Image.Transpose.FLIP_LEFT_RIGHT), sprite.width - 1 - data['pivot'][0]
    if 'shift' in o:
        scale = o['wide'] / o.get('size', table.BOSS)   # the small one keeps its marks in the same places
        data['pivot'] = [round(data['pivot'][k] - o['shift'][k] / UNIT * scale) for k in (0, 1)]
    if o['kind'] == 'boss' and '+' not in name:
        lamp = at(o['lamp'][path.stem]) if path.stem in o.get('lamp', {}) else lantern(np.array(sprite))
        if lamp:
            data['lamp'] = lamp
        data['soot'] = pixel.soot(sprite)
    if 'ramp' in o:
        sprite = ramp(sprite, o['ramp'])
    return name, sprite, data, None


def lens(sprite, data, tall):
    """The middle between his eyes: a little under the crown, in the middle of the helmet, which is found by its round top."""
    solid = np.array(sprite)[..., 3] > 0
    crown, k = data['pivot'][1] - tall, tall / 70
    first = np.where(solid.any(0), solid.argmax(0), 999)
    for reach in (4, 3, 2, 1):
        # Columns that begin with the helmet, not with a barrel or a scarf above it.
        near = (np.abs(first - crown) <= reach * k) & (np.abs(np.arange(sprite.width) - data['pivot'][0]) < 16 * k)
        runs, start = [], None
        for x in range(len(near) + 1):
            if x < len(near) and near[x]:
                start = x if start is None else start
            elif start is not None:
                runs.append((x - start, start + x - 1))
                start = None
        if runs and 4 * k <= max(runs)[0] <= 21 * k:
            return [int(round(max(runs)[1] / 2)), int(round(crown + 9 * k))]
    return None


def pack(pictures):
    """Shelves, tallest first, one clear pixel between neighbours. Returns pages of (name, x, y) with their size."""
    pages, page, x, y, shelf = [], [], 0, 0, 0
    wide = SIDE if sum(p.width * p.height for _, p in pictures) > 200_000 else 512
    for name, p in sorted(pictures, key=lambda q: (-q[1].height, q[0])):
        if x + p.width > wide:
            x, y, shelf = 0, y + shelf + 1, 0
        if y + p.height > 2 * SIDE:
            pages.append(page)
            page, x, y, shelf = [], 0, 0, 0
        page.append((name, x, y, p))
        x += p.width + 1
        shelf = max(shelf, p.height)
    pages.append(page)
    return pages


def worlds(base, missing, old, lock):
    """Soft backgrounds stay soft: one JPEG for each world. Returns the lines for the manifest."""
    folder, lines = OUT / 'worlds', []
    folder.mkdir(parents=True, exist_ok=True)
    wide, quality = table.WORLD
    for number, row in table.WORLDS.items():
        path, to = find(base, row['file'], 'worlds'), folder / f"{row['file']}.jpg"
        mark = stamp(path, dict(size=table.WORLD)) if path else old.get(f'world/{number}')
        lock[f'world/{number}'] = mark
        if path and (not to.is_file() or '--force' in sys.argv or mark != old.get(f'world/{number}')):
            image = Image.open(path).convert('RGB')
            image.resize((wide, round(image.height * wide / image.width)), Image.Resampling.LANCZOS).save(to, quality=quality, optimize=True, progressive=True)
            print(f'  world {number}: {to.stat().st_size // 1024} kB')
        if to.is_file():
            lines.append(f"  {number}: {{ image: '{row['file']}', floor: {row['floor']}, dim: {row.get('dim', 0)}, shade: 0x{row['shade']:06x}, light: 0x{row['light']:06x}, from: [{row['sun'][0]}, {row['sun'][1]}], motes: '{row['motes']}' }},")
        else:
            missing.append(f'world {number}')
    return lines


def compare(done, fresh):
    """Warns when the second pose stands somewhere else than the first: the figure would jump. One that is new and nearly right is moved onto it."""
    for name, (_, sprite, data, *_rest) in sorted(done.items()):
        first = done.get(name.replace('+', '')) if '+' in name else done.get(name.replace('!', '')) if '!' in name and name.startswith(('rusty/', 'boss/')) else None
        if not first or ('+' in name and name not in fresh):
            continue
        # Lay one over the other and move it about: where do most pixels agree?
        side = 2 * max(sprite.width, sprite.height, first[1].width, first[1].height) + 20
        def laid(s, d):
            a = np.zeros((side, side, 4), int)
            x, y = side // 2 - d['pivot'][0], side // 2 - d['pivot'][1]
            a[y:y + s.height, x:x + s.width] = np.array(s)
            return a
        one, two = laid(first[1], first[2]), laid(sprite, data)
        def agree(dx, dy):
            moved = np.roll(two, (dy, dx), (0, 1))
            return int(((np.abs(moved - one).sum(2) < 60) & (one[..., 3] > 0)).sum())
        dx, dy = max(((x, y) for x in range(-6, 7) for y in range(-6, 7)), key=lambda at: agree(*at))
        if max(abs(dx), abs(dy)) > 2:
            print(f'  {name}: the second pose stands {-dx}, {-dy} sprite pixels off')
        elif '+' in name:
            data['pivot'] = [data['pivot'][0] - dx, data['pivot'][1] - dy]


def digest(path):
    return hashlib.sha1(path.read_bytes()).hexdigest()


def traits(name, data):
    """Also annotate paintings reused from a lock written before the kit existed."""
    state = name.removeprefix('rusty/')
    look = state.removesuffix('@menu').rstrip('!^')
    weapon = table.LOOKS[look][1]
    grip = table.WEAPON_PARTS[weapon]['grip']
    width = data.get('grip', 0) if data.get('parts') else table.PAINTED_GRIP.get(state, 0)
    return dict(data, throws=grip == 'throw', strikes=grip == 'swing', grip=width)


def main():
    # Local parts may arrive while the paintings are still in the other masters directory.
    kit = masters('hero/parts')
    base, force = masters() or kit, '--force' in sys.argv
    old = json.loads(LOCK.read_text()) if LOCK.is_file() else {}
    # Sheets and lists of two versions do not fit together after a merge: what is taken over would be scraps of other pictures.
    mixed = [p.stem for p in sorted((OUT / 'sheets').glob('*.png')) if old.get(f'sheet/{p.stem}') != digest(p)]
    if mixed and not force:
        print(f"Not the sheets this list was written for: {', '.join(mixed)}. Everything is cut again.")
        force = True
    held = {}
    def before(entry):
        if entry['sheet'] == 'frames':
            return Image.open(OUT / 'frames' / f"{next(k for k, v in old.items() if v is entry).split('/')[1]}.png").convert('RGBA')
        if entry['sheet'] not in held:
            held[entry['sheet']] = Image.open(OUT / 'sheets' / f"{entry['sheet']}.png").convert('RGBA')
        x, y, w, h = entry['box']
        return held[entry['sheet']].crop((x, y, x + w, y + h))
    todo, done, missing = [], {}, []
    for name, path, sheet, options in jobs(base, old, kit / 'hero/parts' if kit else None):
        was = old.get(name)
        if path is None:
            if was:
                done[name] = (sheet, before(was), was['data'], before(was['scarf']) if 'scarf' in was else None, was['stamp'])
            elif not options.get('optional') and not name.endswith(('@menu', '@small')):
                missing.append(name)
            continue
        mark = stamp(path, options)
        if was and was['stamp'] == mark and not force:
            done[name] = (sheet, before(was), was['data'], before(was['scarf']) if 'scarf' in was else None, mark)
        else:
            todo.append((name, path, sheet, options, mark))
    print(f'{len(todo)} to cut, {len(done)} unchanged, {len(missing)} without a picture yet')
    with Pool(4) as pool:
        for (name, _, sheet, _, mark), (_, sprite, data, scarf) in zip(todo, pool.imap(make, [t[:4] for t in todo], 4)):
            colours = len(np.unique(np.array(sprite)[np.array(sprite)[..., 3] > 0][:, :3], axis=0))
            print(f"  {name}: {sprite.width} x {sprite.height}, {colours} colours{', muzzle guessed: add it to the table' if data.pop('guess', False) else ''}")
            done[name] = (sheet, sprite, data, scarf, mark)
    if '--scarves' in sys.argv:
        # After a change of `tail`: nothing is cut out of the masters again.
        with Pool(4) as pool:
            for name, sprite, data, scarf in pool.imap(again, [(n, d[1], d[2], d[3]) for n, d in done.items() if d[3]], 8):
                done[name] = (done[name][0], sprite, data, scarf, done[name][4])
    seen, lock, sheets = {}, {}, {}
    grounds = worlds(base, missing, old, seen)
    for name, (sheet, sprite, data, scarf, mark) in done.items():
        sheets.setdefault(sheet, []).append((name, sprite))
        if scarf:
            sheets[sheet].append((f'{name}~scarf', scarf))
        if name.startswith('rusty/'):
            data = traits(name, data)
        lock[name] = dict(stamp=mark, data=data)
    (OUT / 'sheets').mkdir(parents=True, exist_ok=True)
    wanted = set()
    compare(done, {t[0] for t in todo})
    # Frames become files of their own, so that a style sheet can use them as borders.
    (OUT / 'frames').mkdir(exist_ok=True)
    for name, sprite in sheets.pop('frames', []):
        sprite.save(OUT / 'frames' / f"{name.split('/')[1]}.png", optimize=True)
        lock[name].update(sheet='frames', box=[0, 0, sprite.width, sprite.height])
    for sheet, pictures in sorted(sheets.items()):
        for n, page in enumerate(pack(pictures)):
            title = sheet if n == 0 else f'{sheet}-{n + 1}'
            wanted.add(title)
            canvas = Image.new('RGBA', (max(x + p.width for _, x, _, p in page), max(y + p.height for _, _, y, p in page)))
            for name, x, y, p in page:
                canvas.paste(p, (x, y))
                place = dict(sheet=title, box=[x, y, p.width, p.height])
                if name.endswith('~scarf'):
                    lock[name[:-6]]['scarf'] = place
                else:
                    lock[name].update(place)
            canvas.save(OUT / 'sheets' / f'{title}.png', optimize=True)
            seen[f'sheet/{title}'] = digest(OUT / 'sheets' / f'{title}.png')
            sheets[sheet] = pictures
    for stale in (OUT / 'sheets').glob('*.png'):
        if stale.stem not in wanted:
            stale.unlink()
    LOCK.write_text(json.dumps({**lock, **seen}, indent=0, sort_keys=True) + '\n')
    lines = []
    for name, e in sorted(lock.items()):
        if e['sheet'] == 'frames':
            continue
        d = e['data']
        # In the raised pictures his helmet is anywhere, so only a marked place counts.
        if name.startswith('rusty/') and 'lens' not in d and '^' not in name:
            place = lens(done[name][1], d, table.HERO_MENU if name.endswith('@menu') else table.HERO)
            d = dict(d, **({'lens': place} if place else {}))
        extra = ''.join(f", {k}: {json.dumps(d[k])}" for k in ('faces', 'belt', 'muzzle', 'wind', 'lens', 'throws', 'strikes', 'grip', 'lamp', 'soot') if k in d)
        if 'scarf' in e:
            extra += f", scarf: {{ sheet: '{e['scarf']['sheet']}', box: {json.dumps(e['scarf']['box'])}, at: {json.dumps(d['scarf'][:2])}, side: {d['scarf'][2]} }}"
        lines.append(f"  '{name}': {{ sheet: '{e['sheet']}', box: {json.dumps(e['box'])}, pivot: {json.dumps(d['pivot'])}{extra} }},")
    (OUT / 'manifest.ts').write_text(
        "// Written by tools/sprites/build.py. Do not edit: change tools/sprites/table.py and run it again.\n"
        "import type { PixelSprite, World } from './types';\n\n"
        f"export const WEAPONS: Readonly<Record<string, Readonly<Record<number, string>>>> = {json.dumps(table.WEAPONS)};\n\n"
        "export const SPRITES: Readonly<Record<string, PixelSprite>> = {\n" + '\n'.join(lines) + '\n};\n\n'
        "/** The soft background of each world, five stages each. */\n"
        "export const WORLDS: Readonly<Record<number, World>> = {\n" + '\n'.join(grounds) + '\n};\n')
    print('No picture yet: ' + ', '.join(missing) if missing else 'Everything in the table has a picture.')


if __name__ == '__main__':
    main()
