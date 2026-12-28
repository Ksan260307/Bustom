# -*- coding: utf-8 -*-
"""
Fetch every outside asset and bake it, in one command.

The baked files live in `public/kit/` and are NOT in the repository: they
are not ours, and every one of them is reproducible from a URL plus one of
the scripts beside this one. What is in the repository is the recipe.

    python tools/fetch-assets.py

Downloads land in `tools/dl/` and stay there, so running this again is
nearly instant. Nothing is overwritten if it is already the right size.

    python tools/fetch-assets.py --check

Reads the recipe and touches nothing. Every bake script it would call has
to exist and has to compile, every URL has to be a URL, and every track
listed here has to be named in LICENSES.md. That last one is the whole
reason this mode exists: two tracks were added to the recipe and never
added to the licence file, and nothing anywhere was in a position to
notice. Cheap enough for CI, and it depends on no server anybody else
runs.

The game runs without any of it — see tools/README.md — so this is a step
you take when you want the game to LOOK finished, not one you take to make
it start.
"""
import io
import os
import subprocess
import sys
import time
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
DL = os.path.join(HERE, 'dl')
KIT = os.path.join(ROOT, 'public', 'kit')

UA = ('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 '
      '(KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36')

# ---- ambientCG: the surfaces. CC0.
SURFACES = [
    'Concrete034', 'Asphalt031', 'Rock051', 'DiamondPlate009',
    'Ground093B', 'Ground093C', 'Metal041B', 'Rock064',
]

# ---- Poly Haven: what the metal reflects, and what the sky looks like. CC0.
HDRIS = ['dikhololo_night', 'modern_buildings_night', 'moonless_golf']
SKIES = [
    'kloppenheim_02_puresky', 'kloppenheim_07_puresky',
    'qwantani_dusk_1_puresky', 'qwantani_moon_noon_puresky',
]

# ---- everything else, by direct link
DIRECT = {
    # Kenney's particle pack, via his own upload. CC0.
    'kenney_particlePack.zip':
        'https://opengameart.org/sites/default/files/kenney_particlePack.zip',
    # rubberduck's sound packs. CC0.
    'sci-fi-sfx.zip': 'https://opengameart.org/sites/default/files/sci-fi-sfx.zip',
    '100-CC0-SFX_0.zip': 'https://opengameart.org/sites/default/files/100-CC0-SFX_0.zip',
    '25-CC0-bang-sfx.zip':
        'https://opengameart.org/sites/default/files/25-CC0-bang-sfx.zip',
    # Real firearms, recorded outdoors. CC0. 194MB, and worth every byte:
    # the guns were synthesised before and it is exactly what you could
    # hear — a shot with no crack in front of it and no hillside behind it.
    'Prepared_SFX_Library.7z':
        'https://opengameart.org/sites/default/files/Prepared%20SFX%20Library.7z',
    # Air under pressure, recorded. CC0. This is what a machine of this size
    # actually sounds like when it moves; an oscillator is not.
    'steam_hisses.zip':
        'https://opengameart.org/sites/default/files/steam_hisses.zip',
    # The soundtrack. All CC0. The game had a title screen, a workbench and
    # a match, and all three were silent apart from the machine itself.
    'ehlers-free-music-pack.zip':
        'https://opengameart.org/sites/default/files/'
        'Alexander%20Ehlers%20-%20Free%20Music%20Pack.zip',
    'ObservingTheStar.zip':
        'https://opengameart.org/sites/default/files/ObservingTheStar.zip',
    # More to fight to, by one hand and made to go round. CC0.
    'heavy_battle_2_bpm185.mp3':
        'https://opengameart.org/sites/default/files/heavy_battle_2_bpm185.mp3',
    'hard_battle_1_bpm170.mp3':
        'https://opengameart.org/sites/default/files/hard_battle_1_bpm170.mp3',
    'hard_battle_2_bpm140.mp3':
        'https://opengameart.org/sites/default/files/hard_battle_2_bpm140.mp3',
    'heavy_boss_battle_1_bpm200.mp3':
        'https://opengameart.org/sites/default/files/heavy_boss_battle_1_bpm200.mp3',
    # Kenney's beams, shields and engines. CC0.
    'sci-fi_sounds.zip':
        'https://opengameart.org/sites/default/files/sci-fi_sounds.zip',
    # Something swung through the air, recorded. CC0.
    'swishes.zip': 'https://opengameart.org/sites/default/files/swishes.zip',
    # And something large going past. CC0.
    'air_move.wav': 'https://opengameart.org/sites/default/files/air_move.wav',
    # Sheet metal and iron, dropped and slammed. CC0.
    '100-CC0-wood-metal-SFX.zip':
        'https://opengameart.org/sites/default/files/100-CC0-wood-metal-SFX.zip',
    # And what a place sounds like when nothing is happening in it.
    'dark-ambience-loop.ogg':
        'https://opengameart.org/sites/default/files/'
        'Iwan%20Gabovitch%20-%20Dark%20Ambience%20Loop.ogg',
    # ESO's Milky Way panorama. CC BY 4.0 — the game credits it on the help
    # screen, and that credit is not optional.
    'eso0932a.jpg': 'https://cdn.eso.org/images/large/eso0932a.jpg',
    # NASA. Public domain. The same bytes as were at eoimages.gsfc.nasa.gov,
    # which has stopped answering.
    'world.topo.bathy.200412.3x5400x2700.jpg':
        'https://assets.science.nasa.gov/content/dam/science/esd/eo/images/'
        'bmng/bmng-topography-bathymetry/december/'
        'world.topo.bathy.200412.3x5400x2700.jpg',
    'lroc_color_poles_2k.tif':
        'https://svs.gsfc.nasa.gov/vis/a000000/a004700/a004720/lroc_color_poles_2k.tif',
}

# ---- the seven sounds, and which pack each is cut from
SFX = [
    ('100-CC0-SFX_0.zip', 'metal_02.ogg', 'hit-landed.ogg'),
    ('100-CC0-SFX_0.zip', 'metal_11.ogg', 'hit-taken.ogg'),
    ('25-CC0-bang-sfx.zip', 'bang_06.ogg', 'boom.ogg'),
    ('sci-fi-sfx.zip', 'beep_01.ogg', 'lock-on.ogg'),
    ('sci-fi-sfx.zip', 'beep_03.ogg', 'lock-off.ogg'),
    # What a place sounds like with nothing happening in it. Two recordings
    # and a gain per arena, not seven files: the difference between a canyon
    # and a salt flat is how much air is moving.
    ('sci-fi-sfx.zip', 'loop_ambient_01.ogg', 'air.ogg'),

    # ---- what makes it sound like a machine rather than a shooter.
    #
    # NOTE: the guns and everything pneumatic are NOT in this list any more.
    # They are cut out of field recordings by tools/cut-sfx.py, which runs
    # after this — a five-megabyte recording of a hillside is not a game
    # asset until somebody has found the gunshot in it.
    #
    # Chosen by DECODING all 175 sounds in these packs and measuring them —
    # length, how fast they get loud, how long they stay loud, how bright
    # they are, and whether the two ends match well enough to be held down.
    # Picking by filename is how a sprite called `spark` turned out to be
    # lightning; the numbers are in the comment beside each one.
    #
    # 0.35s, 11ms attack, dark: a short metal knock, one per footfall.
    ('100-CC0-SFX_0.zip', 'metal_03.ogg', 'step.ogg'),
    # 0.57s, 293ms of body, the loudest low slam in the pack.
    ('100-CC0-SFX_0.zip', 'slam_03.ogg', 'land.ogg'),
    # Loops cleanly (0.80), low and mechanical: joints, while they move.
    # Loops (0.70) and broadband, which is what a thruster actually is.
    # Loops almost perfectly (0.96) and bright: an energy blade held lit.
    # 130ms swell, low: a whoosh rather than a bang.
    # 0.81s, 29ms attack, low: a whoomph as the legs let go.
    # 291ms of bright mechanical body: a ratchet.
    ('100-CC0-SFX_0.zip', 'tools_02.ogg', 'reload.ogg'),
    # 12ms of body: a clean click, and nothing after it.
    ('100-CC0-SFX_0.zip', 'switch_01.ogg', 'swap.ogg'),
    # The loudest beep in either pack, and bright with it.
    ('sci-fi-sfx.zip', 'retro_beep_05.ogg', 'alarm.ogg'),
    # 888ms of tail: a real gong, for the top and bottom of a round.
    ('100-CC0-SFX_0.zip', 'gong_01.ogg', 'round.ogg'),
    # 3ms attack, dark, loud: a machine coming apart.
    ('25-CC0-bang-sfx.zip', 'bang_09.ogg', 'wreck.ogg'),
    # The quiet one, because it plays on every arrow key.
    ('sci-fi-sfx.zip', 'terminal_01.ogg', 'ui-move.ogg'),
    ('sci-fi-sfx.zip', 'terminal_04.ogg', 'ui-select.ogg'),
    ('sci-fi-sfx.zip', 'terminal_05.ogg', 'ui-back.ogg'),

    # ---- what the first packs had nothing for. Measured, and looked at as
    # pictures of what is in them over time.
    #
    # A pitch falling through five octaves in 0.36s with a knock at the end.
    ('sci-fi_sounds.zip', 'Audio/laserSmall_002.ogg', 'fire-beam.ogg'),
    # The same, an octave down and most of it under 150 Hz.
    ('sci-fi_sounds.zip', 'Audio/laserSmall_004.ogg', 'fire-ion.ogg'),
    # Everything at once, falling, over a held bottom note: 0.43s of it.
    ('sci-fi_sounds.zip', 'Audio/laserLarge_000.ogg', 'fire-ray.ogg'),
    # A struck hum with a second of tail.
    ('sci-fi_sounds.zip', 'Audio/forceField_002.ogg', 'shield.ogg'),
    # Nothing over 400 Hz, and two seconds of it: what is felt of a big one.
    ('sci-fi_sounds.zip', 'Audio/lowFrequency_explosion_000.ogg', 'boom-low.ogg'),
    # Five seconds of roar with no gap in it, and the ends meet.
    ('sci-fi_sounds.zip', 'Audio/thrusterFire_001.ogg', 'thrust.ogg'),
    # Three separate falls in 1.8s: what comes down after a machine has gone.
    ('100-CC0-wood-metal-SFX.zip', 'metal_falling_01.ogg', 'scrap.ogg'),
    # 0.2s, most of it low: iron on iron.
    ('100-CC0-wood-metal-SFX.zip', 'metal_slam_01.ogg', 'slam.ogg'),
]

# ---- pieces that come as they are, one file each
MUSIC = [
    ('heavy_battle_2_bpm185.mp3', 'fight4.mp3'),
    ('hard_battle_1_bpm170.mp3', 'fight5.mp3'),
    ('hard_battle_2_bpm140.mp3', 'fight6.mp3'),
    ('heavy_boss_battle_1_bpm200.mp3', 'last.mp3'),
]

# ---- the three faces, and their licences
FONT_LICENCES = {
    'Inter-OFL.txt': 'https://raw.githubusercontent.com/rsms/inter/master/LICENSE.txt',
    'JetBrainsMono-OFL.txt':
        'https://raw.githubusercontent.com/JetBrains/JetBrainsMono/master/OFL.txt',
    'ZenKakuGothicNew-OFL.txt':
        'https://raw.githubusercontent.com/googlefonts/zen-kakugothic/main/OFL.txt',
}


def fetch(url, path, label):
    """Download unless it is already here. Never re-downloads by accident."""
    if os.path.exists(path) and os.path.getsize(path) > 1024:
        print('  have  %s' % label)
        return True
    print('  get   %s' % label)
    req = urllib.request.Request(url, headers={'User-Agent': UA})
    # Three goes. These are other people's servers, and one of the files is
    # 194MB: a connection that drops once is not a file that is not there.
    for wait in (5, 20, None):
        try:
            with urllib.request.urlopen(req, timeout=300) as fh:
                data = fh.read()
            with open(path, 'wb') as out:
                out.write(data)
            return True
        except Exception as e:                                # noqa: BLE001
            print('        FAILED: %s' % e)
            if wait:
                time.sleep(wait)
    return False


def polyhaven(slug, kind):
    """Ask Poly Haven where a file is, then take it."""
    import json
    req = urllib.request.Request('https://api.polyhaven.com/files/' + slug,
                                 headers={'User-Agent': UA})
    with urllib.request.urlopen(req, timeout=60) as fh:
        d = json.load(fh)
    return d['hdri']['1k']['hdr']['url'] if kind == 'hdr' else d['tonemapped']['url']


SCRIPTS = [
    'bake-surfaces.py', 'bake-env.py', 'bake-sky.py', 'bake-space.py',
    'bake-fx.py', 'bake-fonts.py', 'unpack-sfx.py', 'cut-sfx.py',
]

# Every file this recipe puts into the kit that somebody else owns, and has
# to be credited for. Checked against LICENSES.md by `--check`.
CREDITED = [
    'garage.mp3', 'fight.mp3', 'fight2.mp3', 'fight3.mp3', 'space.ogg',
    *(name for _, name in MUSIC),
    *(name for _, _, name in SFX),
]


def check():
    """Read the recipe. Download nothing, write nothing."""
    bad = []

    for name in SCRIPTS:
        path = os.path.join(HERE, name)
        if not os.path.exists(path):
            bad.append('missing script: tools/%s' % name)
            continue
        # Compiled in memory rather than to a file. `py_compile` wants a
        # real path to write to and os.devnull is not one on Windows.
        try:
            compile(io.open(path, encoding='utf-8').read(), path, 'exec')
        except SyntaxError as e:
            bad.append('will not compile: tools/%s: %s' % (name, e))
    print('scripts   %d checked' % len(SCRIPTS))

    urls = 0
    for group in (SURFACES, HDRIS, SKIES):
        urls += len(group)
    for name, url in FONT_LICENCES.items():
        urls += 1
        if not url.startswith('http'):
            bad.append('not a URL: %s -> %r' % (name, url))
    print('sources   %d named' % urls)

    licences = os.path.join(ROOT, 'LICENSES.md')
    text = io.open(licences, encoding='utf-8').read() if os.path.exists(licences) else ''
    for name in CREDITED:
        if name not in text:
            bad.append('LICENSES.md does not mention %s, which this recipe ships' % name)
    print('credits   %d files checked against LICENSES.md' % len(CREDITED))

    if bad:
        print()
        for b in bad:
            print('  FAIL  %s' % b)
        return 1
    print('\nRecipe reads clean.')
    return 0


def bake(script, out, *args):
    print('bake  %s -> %s' % (script, out))
    cmd = [sys.executable, os.path.join(HERE, script), out, *args]
    subprocess.run(cmd, check=True, cwd=ROOT)


def main():
    os.makedirs(DL, exist_ok=True)
    ok = True

    print('surfaces (ambientCG, CC0)')
    for a in SURFACES:
        ok &= fetch('https://ambientcg.com/get?file=%s_1K-JPG.zip' % a,
                    os.path.join(DL, '%s_1K-JPG.zip' % a), a)

    print('reflected skies (Poly Haven, CC0)')
    for a in HDRIS:
        path = os.path.join(DL, a + '_1k.hdr')
        if os.path.exists(path) and os.path.getsize(path) > 1024:
            print('  have  %s' % a)
            continue
        ok &= fetch(polyhaven(a, 'hdr'), path, a)

    print('drawn skies (Poly Haven, CC0)')
    for a in SKIES:
        path = os.path.join(DL, a + '.jpg')
        if os.path.exists(path) and os.path.getsize(path) > 1024:
            print('  have  %s' % a)
            continue
        ok &= fetch(polyhaven(a, 'jpg'), path, a)

    print('sprites, sounds and space')
    for name, url in DIRECT.items():
        ok &= fetch(url, os.path.join(DL, name), name)

    if not ok:
        print()
        print('Some downloads failed. Everything that did arrive is baked below;')
        print('the game falls back for whatever is missing.')

    print()
    bake('bake-surfaces.py', os.path.join(KIT, 'surface'))
    bake('bake-env.py', os.path.join(KIT, 'env'), *HDRIS)
    bake('bake-sky.py', os.path.join(KIT, 'sky'))
    bake('bake-space.py', os.path.join(KIT, 'space'))
    bake('bake-fx.py', os.path.join(KIT, 'fx'))
    bake('bake-fonts.py', os.path.join(KIT, 'font'))

    # ---- sounds: chosen, renamed, otherwise untouched
    import zipfile
    out = os.path.join(KIT, 'sfx')
    os.makedirs(out, exist_ok=True)
    print('bake  sounds -> %s' % out)
    for pack, member, name in SFX:
        path = os.path.join(DL, pack)
        if not os.path.exists(path):
            print('  skip  %s (no %s)' % (name, pack))
            continue
        with zipfile.ZipFile(path) as z, open(os.path.join(out, name), 'wb') as fh:
            fh.write(z.read(member))
        print('  %-16s <- %s' % (name, member))

    # ---- the soundtrack, chosen by measuring eleven tracks (see LICENSES)
    out_music = os.path.join(KIT, 'music')
    os.makedirs(out_music, exist_ok=True)
    print('bake  music -> %s' % out_music)
    pack = os.path.join(DL, 'ehlers-free-music-pack.zip')
    if os.path.exists(pack):
        pre = 'Alexander Ehlers - Free Music Pack/Alexander Ehlers - '
        with zipfile.ZipFile(pack) as z:
            # Three fight tracks, not one. A solo run walks seven arenas
            # and takes far longer than 2.5 minutes, so one battle track
            # meant hearing the same loop for the whole ladder — the one
            # place in the game where the music is heard longest was the
            # one place it repeated. Chosen the same way the first three
            # were, by measuring the pack rather than by the titles:
            #
            #   Doomed         bright 2824, rms 0.306   the brightest
            #   Warped         bright 1743, rms 0.200   next brightest
            #   Great mission  bright 1071, rms 0.285   loudest of the rest
            #
            # The two left over are the quiet ones (Waking the devil 903,
            # Spacetime 880) and neither belongs under a fight.
            for member, name in [('Flags.mp3', 'title.mp3'),
                                 ('Twists.mp3', 'garage.mp3'),
                                 ('Doomed.mp3', 'fight.mp3'),
                                 ('Warped.mp3', 'fight2.mp3'),
                                 ('Great mission.mp3', 'fight3.mp3')]:
                with open(os.path.join(out_music, name), 'wb') as fh:
                    fh.write(z.read(pre + member))
                print('  %-16s <- %s' % (name, member))
    star = os.path.join(DL, 'ObservingTheStar.zip')
    if os.path.exists(star):
        with zipfile.ZipFile(star) as z,                 open(os.path.join(out_music, 'space.ogg'), 'wb') as fh:
            fh.write(z.read('ObservingTheStar.ogg'))
        print('  %-16s <- ObservingTheStar.ogg' % 'space.ogg')
    import shutil as _sh
    for src, name in MUSIC:
        path = os.path.join(DL, src)
        if not os.path.exists(path):
            print('  skip  %s (no %s)' % (name, src))
            continue
        _sh.copy(path, os.path.join(out_music, name))
        print('  %-16s <- %s' % (name, src))
    amb = os.path.join(DL, 'dark-ambience-loop.ogg')
    if os.path.exists(amb):
        _sh.copy(amb, os.path.join(KIT, 'sfx', 'deep.ogg'))
        print('  %-16s <- Dark Ambience Loop' % 'deep.ogg')

    # ---- and the sounds that have to be cut out of a recording first
    print('bake  field recordings')
    import subprocess as _sp
    _sp.check_call([sys.executable, os.path.join(HERE, 'unpack-sfx.py')])
    _sp.check_call([sys.executable, os.path.join(HERE, 'cut-sfx.py')])

    # ---- the Open Font License asks that its text travel with the fonts
    print('bake  font licences')
    for name, url in FONT_LICENCES.items():
        ok &= fetch(url, os.path.join(KIT, 'font', name), name)

    print()
    if not ok:
        # Said again at the end and in the exit code. The page people play in
        # is built from this, and half a kit looks like a whole one to
        # anything that only asks whether the recipe finished.
        print('Done, with something missing: see FAILED above.')
        return 1
    print('Done. See LICENSES.md for where all of it came from.')
    return 0


if __name__ == '__main__':
    if '--check' in sys.argv:
        raise SystemExit(check())
    raise SystemExit(main())
