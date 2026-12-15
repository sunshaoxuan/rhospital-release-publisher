"""One-shot Linux gateway worker. Request is supplied over authenticated SSH stdin."""
import base64
import gzip
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import stat
import tempfile

LIMIT = 64 * 1024 * 1024


def require(condition, message):
    if not condition:
        raise ValueError(message)


def directory(folder, create=False):
    require(folder.is_absolute() and '..' not in folder.parts, 'unsafe root')
    for part in [*reversed(folder.parents), folder]:
        if create:
            part.mkdir(exist_ok=True)
        try:
            mode = part.lstat().st_mode
        except FileNotFoundError:
            return False
        require(stat.S_ISDIR(mode), f'unsafe directory {part}')
    return True


def regular(file):
    info = file.lstat()
    require(stat.S_ISREG(info.st_mode) and info.st_nlink == 1, f'unsafe file {file}')
    return info


def digest(file):
    regular(file)
    h = hashlib.sha256()
    with file.open('rb') as stream:
        for block in iter(lambda: stream.read(262144), b''):
            h.update(block)
    return h.hexdigest()


def safe_name(name):
    require(name.startswith('/') and '..' not in name and
            not re.search(r'[\\%?#:\x00-\x1f\x7f]', name) and
            all(p not in ('', '.') for p in name[1:].split('/')), 'unsafe asset path')
    return name


def rows(file):
    require(0 < regular(file).st_size <= LIMIT, 'invalid manifest length')
    lines = file.read_bytes().decode().replace('\r\n', '\n').removesuffix('\n').split('\n')
    result = {}
    for line in lines:
        prefix, sha, size, name = line.split('\t')
        require(re.fullmatch('[a-f0-9]{64}', sha) and prefix == sha[:20]
                and re.fullmatch('0|[1-9][0-9]*', size) and int(size) < 2**53
                and safe_name(name) not in result, 'invalid manifest row')
        result[name] = (sha, int(size))
    return result


def target(root, prefix, name):
    require(re.fullmatch('[a-f0-9]{20}', prefix), 'unsafe object key')
    return root / 'objects' / prefix / 'assets' / safe_name(name)[1:]


def inventory(root):
    versions = root / 'manifests'
    latest = {}
    if directory(versions):
        files = [(regular(f).st_mtime_ns, f) for f in versions.iterdir() if f.suffix == '.tsv']
        if files:
            latest = rows(max(files)[1])
    objects = root / 'objects'
    actual = []
    if directory(objects):
        # Path.rglob may silently skip unreadable directories.
        def fail(error):
            raise error
        for parent, folders, files in os.walk(objects, onerror=fail):
            for folder in folders:
                require(stat.S_ISDIR((Path(parent) / folder).lstat().st_mode), 'unsafe link')
            for leaf in files:
                file = Path(parent) / leaf
                prefix, assets, name = file.relative_to(objects).as_posix().split('/', 2)
                require(target(root, prefix, '/' + name) == file, 'invalid object layout')
                actual.append([prefix, '/' + name, digest(file), regular(file).st_size])
    data = json.dumps([latest, actual], separators=(',', ':')).encode()
    require(len(data) <= LIMIT, 'inventory too large')
    print(base64.b64encode(gzip.compress(data, compresslevel=1)).decode())


def install_file(destination, stream, size, sha):
    directory(destination.parent, True)
    with tempfile.NamedTemporaryFile(dir=destination.parent, delete=False) as tmp:
        try:
            remaining = size
            while remaining:
                chunk = stream.read(min(remaining, 262144))
                require(chunk, 'short body')
                tmp.write(chunk)
                remaining -= len(chunk)
            tmp.close()
            file = Path(tmp.name)
            require(digest(file) == sha, 'body SHA256 mismatch')
            file.chmod(0o644)
            os.link(file, destination)  # Atomic create, never replace an existing object.
        finally:
            os.unlink(tmp.name)


def install(root, work, request):
    manifest = work / 'manifest.tsv'
    require(digest(manifest) == request['manifest'], 'manifest SHA256 mismatch')
    entries = rows(manifest)
    versions = root / 'manifests'
    directory(versions, True)
    final = versions / (request['tag'] + '.tsv')
    if os.path.lexists(final):
        require(digest(final) == request['manifest'], 'immutable version conflict')
    # Frames are ordered by the candidate manifest. No archive paths or links.
    missing = set(request['missing'])
    sources = {}
    for name, (sha, size) in entries.items():
        if sha in request['reuse']:
            source = target(root, sha[:20], request['reuse'][sha])
            require(directory(source.parent), 'lost source')
            sources[sha] = source
    if missing:
        archive = work / 'body.gz'
        require(digest(archive) == request['package'], 'package SHA256 mismatch')
        with gzip.open(archive, 'rb') as stream:
            for name, (sha, size) in entries.items():
                if sha in missing:
                    source = target(root, sha[:20], name)
                    install_file(source, stream, size, sha)
                    sources[sha] = source
                    missing.remove(sha)
            require(not missing and not stream.read(1), 'invalid package contents')
    for name, (sha, size) in entries.items():
        dest = target(root, sha[:20], name)
        if not directory(dest.parent) or not os.path.lexists(dest):
            source = sources[sha]
            regular(source)
            with source.open('rb') as stream:
                install_file(dest, stream, size, sha)
    for name, (sha, size) in entries.items():
        dest = target(root, sha[:20], name)
        require(regular(dest).st_size == size and digest(dest) == sha, f'immutable conflict {name}')
    with tempfile.NamedTemporaryFile(dir=versions, delete=False) as tmp:
        try:
            tmp.write(manifest.read_bytes())
            tmp.close()
            version = Path(tmp.name)
            require(digest(version) == request['manifest'], 'version SHA256 mismatch')
            version.chmod(0o644)
            if os.path.lexists(final):
                require(digest(final) == request['manifest'], 'immutable version conflict')
                os.utime(final, follow_symlinks=False)
            else:
                os.link(version, final)
        finally:
            os.unlink(tmp.name)
    print('verified', len(entries), request['manifest'])


def main(request):
    root = Path(request['root'])
    require(root != Path('/') and re.fullmatch('[A-Za-z0-9][A-Za-z0-9._-]{0,63}', request['tag']), 'unsafe request')
    directory(root)
    if request['action'] == 'inventory':
        inventory(root)
    elif request['action'] == 'prepare':
        directory(root, True)
        print(tempfile.mkdtemp(prefix='.delta-', dir=root))
    else:
        work = Path(request['work'])
        require(work.parent == root and re.fullmatch(r'\.delta-[a-z0-9_]+', work.name)
                and directory(work) and work.stat().st_uid == os.geteuid(), 'unsafe workspace')
        try:
            install(root, work, request)
        finally:
            shutil.rmtree(work)
