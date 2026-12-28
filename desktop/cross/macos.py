"""Build and validate ad hoc test archives with Apple's native tools."""
import filecmp
import os
from pathlib import Path
import shutil
import stat
import subprocess
import tempfile

from build import VERSION, build_mac, entries, runtime, sha256


def run(*args):
    subprocess.run(args, check=True)


def macho(path):
    if path.is_symlink() or not path.is_file():
        return False
    with path.open('rb') as f:
        return f.read(4) in (b'\xcf\xfa\xed\xfe', b'\xca\xfe\xba\xbe', b'\xca\xfe\xba\xbf')


def combine(arm, intel, dest):
    """Only Mach-O files and the two CPU-specific V8 snapshots may differ."""
    members = lambda root: {p.relative_to(root) for p in root.rglob('*')}
    arm_files, intel_files = members(arm), members(intel)
    snapshots = Path('Contents/Frameworks/Electron Framework.framework/Versions/A/Resources')
    if (arm_files - intel_files != {snapshots / 'v8_context_snapshot.arm64.bin'} or
            intel_files - arm_files != {snapshots / 'v8_context_snapshot.x86_64.bin'}):
        raise ValueError('Unexpected platform-specific resources')
    shutil.copytree(arm, dest, symlinks=True)
    shutil.copy2(intel / snapshots / 'v8_context_snapshot.x86_64.bin', dest / snapshots)
    for name in sorted(arm_files & intel_files):
        a, x = arm / name, intel / name
        if a.lstat().st_mode != x.lstat().st_mode:
            raise ValueError(f'File types or permissions differ: {name}')
        if a.is_symlink():
            if os.readlink(a) != os.readlink(x):
                raise ValueError(f'Symlinks differ: {name}')
        elif macho(a):
            run('lipo', '-create', a, x, '-output', dest / name)
            (dest / name).chmod(stat.S_IMODE(a.stat().st_mode))
            run('lipo', dest / name, '-verify_arch', 'arm64', 'x86_64')
        elif a.is_file() and not filecmp.cmp(a, x, shallow=False):
            raise ValueError(f'Resources differ: {name}')


def verify(app):
    run('codesign', '--verify', '--deep', '--strict', '--verbose=2', app)
    for p in app.rglob('*'):
        if p.is_symlink():
            if not p.resolve(strict=True).is_relative_to(app.resolve()):
                raise ValueError(f'External link in app: {p}')
        elif macho(p):
            run('codesign', '--verify', '--strict', p)


def seal(app):
    # Sign child code first. The outer seal covers the final names, plists,
    # resources and nested signatures. Ad hoc signing does not establish trust.
    def sign(path):
        run('codesign', '--force', '--sign', '-', '--timestamp=none', path)

    bundles = []
    for path in sorted(app.rglob('*'), key=lambda p: -len(p.parts)):
        if path.is_symlink():
            continue
        if path.is_dir() and path.suffix in ('.app', '.framework'):
            bundles.append(path)
        elif macho(path):
            # codesign treats a bundle's main executable as the whole bundle.
            # Seal it only after every loose tool, including Contents/Helpers.
            if path.parent.name == 'MacOS' and path.parent.parent.name == 'Contents':
                continue
            if path.parents[1].name == 'Versions' and path.parents[2].name == path.name + '.framework':
                continue
            sign(path)
    for bundle in bundles:
        sign(bundle)
    sign(app)
    verify(app)


def package(arches, cache, out):
    with tempfile.TemporaryDirectory(dir=out) as temp:
        work = Path(temp).resolve()
        apps = {}
        for arch in ('arm64', 'x64'):
            if arch not in arches and 'universal' not in arches:
                continue
            raw = work / (arch + '.zip')
            with runtime(cache, 'darwin-' + arch) as source:
                build_mac(source, entries('darwin', arch), raw)
            run('ditto', '-x', '-k', raw, work / arch)
            apps[arch] = work / arch / 'ISKRA.app'
        if 'universal' in arches:
            apps['universal'] = work / 'universal' / 'ISKRA.app'
            combine(apps['arm64'], apps['x64'], apps['universal'])
        for arch in dict.fromkeys(arches):
            app = apps[arch]
            seal(app)
            zipfile = work / f'ISKRA-{VERSION}-macOS-{arch}.zip'
            run('ditto', '-c', '-k', '--norsrc', '--keepParent', app, zipfile)
            # Test the delivered bytes, including symlinks and file modes.
            expanded = work / ('unpacked-' + arch)
            run('ditto', '-x', '-k', zipfile, expanded)
            verify(expanded / 'ISKRA.app')
            print(zipfile.name, sha256(zipfile), flush=True)
        for arch in dict.fromkeys(arches):
            package_file = work / f'ISKRA-{VERSION}-macOS-{arch}.zip'
            package_file.replace(out / package_file.name)
