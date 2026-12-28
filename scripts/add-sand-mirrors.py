"""Register the Sand rooms whose finished picture is a flipped copy of a scanned room.

Their pictures were delivered, but no flipped 3D file was ever made, so the site
showed them as empty. This writes one flipped GLB and one picture per layout,
then adds the rooms to renderPacks.json and towerModels.json.

  python3 scripts/add-sand-mirrors.py <sand-picture-root> <room-file-root>

<sand-picture-root> holds ".../Sand 1104/.../Sand_1104_Dollhouse_3D.jpg".
<room-file-root> holds "renders/sand-1103/Sand_1103_Clean.glb".
Needs Pillow. Stops if a picture is not the flipped picture of its master.
"""
import glob, json, os, shutil, struct, sys
from PIL import Image, ImageChops, ImageOps, ImageStat

pictures, files = sys.argv[1:3]
here = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
OUT = '/renders/sand-mirrored'
VERSION = 'v=20261227'
MIRRORS = {
    '1101': ['1109', '1121', '1209', '1309', '1321', '1409'],
    '1103': ['1104', '1105', '1106', '1126', '1129', '1130', '1133', '1204', '1205', '1206', '1226', '1229', '1230', '1233', '1234',
             '1304', '1305', '1326', '1329', '1330', '1333', '1404', '1426', '1429', '1430', '1433'],
    '1113': ['1112', '1117'],
    '1125': ['1107', '1307', '1312', '1317', '1337', '1407', '1412', '1417', '1437'],
    '1127': ['1306'],
}


def picture(room):
    found = [f for f in glob.glob(f'{pictures}/**/Sand {room}/**/Sand_{room}_Dollhouse_3D.jpg', recursive=True) if 'Old' not in f and 'eplaced' not in f]
    return max(found, key=os.path.getmtime)


def small(path, flip=False):
    im = Image.open(path).convert('L').resize((64, 48))
    return ImageOps.mirror(im) if flip else im


def flip_glb(source, target, middle):
    """Wrap the scene in a node that flips x about the middle of the room, so its box stays put."""
    data = open(source, 'rb').read()
    size, kind = struct.unpack_from('<II', data, 12)
    assert data[:4] == b'glTF' and kind == 0x4E4F534A
    doc = json.loads(data[20:20 + size])
    scene = doc['scenes'][doc.get('scene', 0)]
    doc['nodes'].append({'name': 'Mirrored', 'scale': [-1, 1, 1], 'translation': [round(2 * middle, 5), 0, 0], 'children': scene['nodes']})
    scene['nodes'] = [len(doc['nodes']) - 1]
    text = json.dumps(doc, separators=(',', ':')).encode()
    text += b' ' * (-len(text) % 4)
    rest = data[20 + size:]
    with open(target, 'wb') as f:
        f.write(b'glTF' + struct.pack('<II', 2, 20 + len(text) + len(rest)) + struct.pack('<II', len(text), kind) + text + rest)


packs_path, tower_path = (os.path.join(here, 'src/data', n) for n in ('renderPacks.json', 'towerModels.json'))
packs, tower = json.load(open(packs_path)), json.load(open(tower_path))
os.makedirs(os.path.join(here, 'public' + OUT), exist_ok=True)
for master, rooms in MIRRORS.items():
    flipped = small(picture(master), True)
    for room in rooms:
        off = ImageStat.Stat(ImageChops.difference(flipped, small(picture(room)))).mean[0]
        assert off < 1, f'{room} is not a flipped {master} (difference {off:.1f})'
    kind = tower['types'][master]
    middle = (kind['min'][0] + kind['max'][0]) / 2
    name = f'Sand_{master}_Mirrored'
    flip_glb(f'{files}/renders/sand-{master}/Sand_{master}_Clean.glb', os.path.join(here, f'public{OUT}/{name}.glb'), middle)
    shutil.copyfile(picture(rooms[0]), os.path.join(here, f'public{OUT}/{name}.jpg'))
    for room in rooms:
        packs[room] = {'code': room, 'dir': OUT, 'v': VERSION, 'dollhouseFile': f'{name}.jpg', 'glbFile': f'{name}.glb', 'glbPath': f'{OUT}/{name}.glb', 'mirrorOf': master}
    # The tower draws the master's own baked mesh, flipped, so nothing extra is downloaded.
    tower['types'][f'{master}-mirrored'] = {
        **kind, 'rooms': rooms, 'mirrored': True,
        'door': [round(2 * middle - kind['door'][0], 3), kind['door'][1]] if kind['door'] else None,
    }
    print(master, len(rooms), 'rooms')
for path, value, indent in ((packs_path, packs, 2), (tower_path, tower, 1)):
    with open(path, 'w') as f:
        f.write(json.dumps(value, indent=indent, ensure_ascii=False) + '\n')
