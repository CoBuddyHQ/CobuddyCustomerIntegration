"""Collect signed Android beta APKs without assuming Gradle's output filenames."""
import hashlib
import os
from pathlib import Path
import shutil
import subprocess
import zipfile

APP = 'CoBuddy-Customer'
UNIVERSAL = frozenset({'armeabi-v7a', 'arm64-v8a', 'x86', 'x86_64'})
SPLITS = ('arm64-v8a', 'x86_64')


def native_abis(apk):
    with zipfile.ZipFile(apk) as bundle:
        return frozenset(name.split('/')[1] for name in bundle.namelist()
                         if name.startswith('lib/') and name.endswith('.so'))


def collect(source, output, tools, version):
    tag = 'v' + version
    # Older clients choose the first APP-*.apk. Reserve that prefix for universal.
    wanted = {UNIVERSAL: f'{APP}-{tag}.apk'}
    for abi in SPLITS:
        wanted[frozenset([abi])] = f'{APP}_{tag}-{abi}.apk'

    found = {}
    for apk in source.glob('*.apk'):
        abis = native_abis(apk)
        if abis not in wanted:
            continue
        if abis in found:
            raise ValueError(f'Duplicate APKs for {sorted(abis)}')
        found[abis] = apk
    missing = [name for abis, name in wanted.items() if abis not in found]
    if missing:
        raise ValueError(f'Missing expected native builds: {missing}')

    output.mkdir(parents=True, exist_ok=False)
    for abis, name in wanted.items():
        apk = found[abis]
        subprocess.run([tools / 'apksigner', 'verify', apk], check=True)
        subprocess.run([tools / 'zipalign', '-c', '-P', '16', '4', apk], check=True)
        dest = output / name
        shutil.copyfile(apk, dest)
        digest = hashlib.sha256()
        with dest.open('rb') as handle:
            for chunk in iter(lambda: handle.read(1024 * 1024), b''):
                digest.update(chunk)
        (output / (name + '.sha256')).write_text(f'{digest.hexdigest()}  {name}\n')
        print(f'{name}  {dest.stat().st_size / 1_000_000:.2f} MB')


if __name__ == '__main__':
    collect(Path('android/app/build/outputs/apk/release'), Path('dist/android-beta'),
            Path(os.environ['ANDROID_HOME']) / 'build-tools' / '36.0.0',
            os.environ['COBUDDY_VERSION_NAME'])
