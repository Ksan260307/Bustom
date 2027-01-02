# -*- coding: utf-8 -*-
"""
The game as an Android app.

    python android/build.py             build android/out/blostom.apk
    python android/build.py --new-key   make the signing key. Once, ever
    python android/build.py --debug     the same app, open to a browser's tools

No Gradle and nothing to install with it: the app is one class round the
page that `npm run build` already makes, so the SDK's own four programs are
the whole of the build.

Needs Node.js (`npm install` done), the baked assets (`python
tools/fetch-assets.py`), Python with Pillow, a JDK of 17 or later, and an
Android SDK with build-tools and a platform in it. Say where the last two
are with JAVA_HOME and ANDROID_HOME; failing that, `tools/android` of a
folder beside this one is looked at.

The key is kept OUTSIDE the repository (`APK_KEYS` says where) and is not
ours to print. Android takes a new version over an old one only from the
same key: lose it and everybody has to delete the game, and with it every
machine they built, to have the next one.
"""
import argparse
import importlib.util
import json
import os
import secrets
import shutil
import subprocess
import tempfile
import time
import xml.etree.ElementTree as ElementTree
import zipfile
from pathlib import Path

NAME = 'blostom'
HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
OUT = HERE / 'out'
KEYS = Path(os.environ.get('APK_KEYS') or (Path(ROOT.anchor) / 'git' if os.name == 'nt' else Path.home()) / 'AndroidKeys') / NAME

# These are squeezed already. Left as they are they can also be read from the
# middle, which is how music is played.
PLAIN = {'.ogg', '.mp3', '.png', '.jpg', '.webp', '.woff2'}

# The version number Android compares: ten-minute steps since this. It only
# ever goes up, and nobody has to remember to raise it.
SINCE = 1767225600     # 2026-01-01


def run(*command, cwd=ROOT):
    done = subprocess.run([str(part) for part in command], capture_output=True, text=True,
                          encoding='utf-8', errors='replace', cwd=cwd)
    if done.returncode:
        raise SystemExit(f'{Path(str(command[0])).name} failed\n{done.stdout}{done.stderr}'[-6000:])
    return done.stdout


def newest(folder, need):
    def number(place):
        return [int(p) if p.isdigit() else 0 for p in place.name.removeprefix('android-').split('.')]
    return max((p for p in folder.glob('*') if (p / need).exists()), key=number, default=None)


def sdk():
    """build-tools, android.jar and the JDK's bin."""
    homes = [os.environ.get('ANDROID_HOME'), os.environ.get('ANDROID_SDK_ROOT'),
             *sorted(ROOT.parent.glob('*/tools/android')),
             Path(os.environ.get('LOCALAPPDATA', '')) / 'Android/Sdk']
    for home in (Path(h) for h in homes if h):
        tools, platform = newest(home / 'build-tools', 'lib/d8.jar'), newest(home / 'platforms', 'android.jar')
        if tools and platform:
            jdk = os.environ.get('JAVA_HOME')
            javac = shutil.which('javac', path=str(Path(jdk) / 'bin' if jdk else home / 'jdk/bin')) or shutil.which('javac')
            if not javac:
                raise SystemExit('There is no JDK. Say where it is with JAVA_HOME.')
            return tools, platform / 'android.jar', Path(javac).parent
    raise SystemExit('There is no Android SDK. Say where it is with ANDROID_HOME.')


def key(java, new):
    store, word = KEYS / 'key.p12', KEYS / 'password.txt'
    if store.is_file():
        if new:
            raise SystemExit(f'There is a key already: {store}')
    elif not new:
        raise SystemExit(f'There is no key: {store}\nPut back the one made before. Only if there has never been one: --new-key')
    else:
        KEYS.mkdir(parents=True, exist_ok=True)
        word.write_text(secrets.token_hex(24), 'utf-8')
        run(java / 'keytool', '-genkeypair', '-keystore', store, '-storetype', 'PKCS12', '-storepass:file', word,
            '-alias', 'app', '-keyalg', 'RSA', '-keysize', '3072', '-validity', '18250', '-dname', f'CN={NAME}')
        print(f'made the key: {store}')
    return store, word


def page(to):
    """The game itself, built fresh and somewhere of its own."""
    if not (ROOT / 'public/kit').is_dir():
        raise SystemExit('There are no assets. First: python tools/fetch-assets.py')
    vite = ROOT / 'node_modules/vite/bin/vite.js'
    if not vite.is_file():
        raise SystemExit('First: npm install')
    run(shutil.which('node') or 'node', vite, 'build', '--mode', 'release', '--outDir', to, '--emptyOutDir')
    return [f for f in sorted(to.rglob('*')) if f.is_file() and f.suffix != '.map']


def icons(res):
    """The mark, as the two pictures a phone wants.

    Android cuts the corners off an icon itself and shows only the middle two
    thirds of it, so the mark goes in that middle with its own ground round it.
    """
    from PIL import Image
    spec = importlib.util.spec_from_file_location('bake_icon', ROOT / 'tools/bake-icon.py')
    bake = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(bake)
    size, inner = 432, 300
    mark = Image.new('RGBA', (size, size), bake.rgb(bake.palette()['bg']) + (255,))
    mark.alpha_composite(bake.draw(inner), ((size - inner) // 2,) * 2)
    for folder, name, picture in (('drawable-xxxhdpi', 'ic_mark', mark), ('mipmap-xxxhdpi', 'ic_launcher', bake.tile(192))):
        (res / folder).mkdir(parents=True, exist_ok=True)
        picture.save(res / folder / f'{name}.png')


def main():
    parser = argparse.ArgumentParser(description='Build the game as an Android app.')
    parser.add_argument('--new-key', action='store_true', help='make the signing key (once, ever)')
    parser.add_argument('--debug', action='store_true', help="let a browser's tools look inside it")
    options = parser.parse_args()
    tools, jar, java = sdk()
    store, word = key(java, options.new_key)

    def tool(name):
        return shutil.which(name, path=str(tools)) or tools / name

    def jars(name, main_class, *rest):
        return run(java / 'java', '-cp', tools / 'lib' / name, main_class, *rest)

    oldest = ElementTree.parse(HERE / 'AndroidManifest.xml').getroot().find('uses-sdk').get(
        '{http://schemas.android.com/apk/res/android}minSdkVersion')
    version = json.loads((ROOT / 'package.json').read_text('utf-8'))['version']
    now = time.time()
    with tempfile.TemporaryDirectory(prefix='apk-') as place:
        work = Path(place)
        for part in ('www', 'gen', 'classes', 'dex'):
            (work / part).mkdir()
        files = page(work / 'www')
        shutil.copytree(HERE / 'res', work / 'res')
        icons(work / 'res')
        run(tool('aapt2'), 'compile', '--dir', work / 'res', '-o', work / 'res.zip')
        run(tool('aapt2'), 'link', '-o', work / 'bare.apk', '-I', jar, '--manifest', HERE / 'AndroidManifest.xml',
            '--version-code', int((now - SINCE) // 600), '--version-name', f'{version}-{time.strftime("%Y%m%d", time.localtime(now))}',
            *(['--debug-mode'] if options.debug else []), '--java', work / 'gen', work / 'res.zip')
        run(java / 'javac', '-encoding', 'UTF-8', '-source', '8', '-target', '8', '-nowarn',
            '-bootclasspath', os.pathsep.join((str(jar), str(tools / 'core-lambda-stubs.jar'))), '-d', work / 'classes',
            *(HERE / 'java').rglob('*.java'), *(work / 'gen').rglob('*.java'))
        jars('d8.jar', 'com.android.tools.r8.D8', '--release', '--min-api', oldest, '--lib', jar,
             '--output', work / 'dex', *(work / 'classes').rglob('*.class'))
        with zipfile.ZipFile(work / 'bare.apk', 'a', zipfile.ZIP_DEFLATED) as apk:
            apk.write(work / 'dex/classes.dex', 'classes.dex')
            for file in files:
                apk.write(file, 'assets/www/' + file.relative_to(work / 'www').as_posix(),
                          zipfile.ZIP_STORED if file.suffix in PLAIN else zipfile.ZIP_DEFLATED)
        run(tool('zipalign'), '-f', '-p', '4', work / 'bare.apk', work / 'aligned.apk')
        signer = 'com.android.apksigner.ApkSignerTool'
        jars('apksigner.jar', signer, 'sign', '--ks', store, '--ks-pass', f'file:{word}', '--ks-key-alias', 'app',
             '--min-sdk-version', oldest, '--v1-signing-enabled', 'false', '--v2-signing-enabled', 'true',
             '--v3-signing-enabled', 'true', '--v4-signing-enabled', 'false', '--out', work / 'done.apk', work / 'aligned.apk')
        jars('apksigner.jar', signer, 'verify', '--min-sdk-version', oldest, work / 'done.apk')
        OUT.mkdir(exist_ok=True)
        out = OUT / (f'{NAME}-debug.apk' if options.debug else f'{NAME}.apk')
        shutil.copyfile(work / 'done.apk', out)
    print(f'{out.relative_to(ROOT).as_posix()}  {out.stat().st_size / 1e6:.1f} MB, {len(files)} files')


if __name__ == '__main__':
    main()
