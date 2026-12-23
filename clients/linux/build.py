import hashlib
import io
import json
import tarfile
import tempfile
import urllib.request
import zipfile
from pathlib import Path, PurePosixPath

root = Path(__file__).resolve().parents[2]
local = Path(__file__).parent
version = json.loads((root/'package.json').read_text(encoding='utf-8-sig'))['version']

def archive(entries):
    output = io.BytesIO()
    with tarfile.open(fileobj=output, mode='w:gz') as tar:
        directories = {str(parent) for path, _, _ in entries for parent in PurePosixPath(path).parents}
        for directory in sorted(directories, key=lambda name: (name.count('/'), name)):
            info = tarfile.TarInfo('./' if directory == '.' else './' + directory + '/')
            info.type = tarfile.DIRTYPE
            info.mode = 0o755
            tar.addfile(info)
        for path, mode, text in entries:
            data = text.encode() if isinstance(text, str) else text
            info = tarfile.TarInfo('./' + path)
            info.size = len(data)
            info.mode = mode
            tar.addfile(info, io.BytesIO(data))
    return output.getvalue()

manifest = json.loads((local/'io.github.brkcvnt.sesli.json').read_text())
source = manifest['modules'][0]['sources'][0]
cached = Path(tempfile.gettempdir())/Path(source['url']).name
if not cached.exists():
    with urllib.request.urlopen(source['url'], timeout=60) as response, cached.with_suffix('.part').open('wb') as target:
        while data := response.read(1024*1024):
            target.write(data)
    cached.with_suffix('.part').replace(cached)
if hashlib.sha256(cached.read_bytes()).hexdigest() != source['sha256']:
    raise SystemExit('Electron SHA256 doğrulanamadı.')
assert json.loads((local/'app/package.json').read_text())['version'] == version, 'Linux ve sunucu sürümleri aynı olmalı.'
entries = []
with zipfile.ZipFile(cached) as electron:
    for item in electron.infolist():
        if item.is_dir():
            continue
        path = PurePosixPath(item.filename)
        assert not path.is_absolute() and '..' not in path.parts
        mode = (item.external_attr >> 16) & 0o777 or 0o644
        entries.append(('usr/lib/sesli/'+str(path), 0o4755 if str(path)=='chrome-sandbox' else mode, electron.read(item)))
for file in (local/'app').iterdir():
    if file.is_file():
        entries.append(('usr/lib/sesli/resources/app/'+file.name, 0o644, file.read_bytes()))
entries += [
    ('usr/bin/sesli', 0o755, '#!/bin/sh\nexec /usr/lib/sesli/electron "$@"\n'),
    ('usr/share/applications/io.github.brkcvnt.sesli.desktop', 0o644, (local/'io.github.brkcvnt.sesli.desktop').read_bytes()),
    ('usr/share/icons/hicolor/scalable/apps/io.github.brkcvnt.sesli.svg', 0o644, (local/'io.github.brkcvnt.sesli.svg').read_bytes()),
    ('usr/share/metainfo/io.github.brkcvnt.sesli.metainfo.xml', 0o644, (local/'io.github.brkcvnt.sesli.metainfo.xml').read_bytes()),
    ('usr/share/doc/sesli/copyright', 0o644, (root/'LICENSE').read_bytes()),
]
installed_size = sum(len(text.encode() if isinstance(text,str) else text) for _,_,text in entries)//1024+1
control = f'Package: sesli\nVersion: {version}\nArchitecture: amd64\nSection: net\nPriority: optional\nInstalled-Size: {installed_size}\nMaintainer: Brkcvnt\nDepends: libnss3, libatk1.0-0t64 | libatk1.0-0, libatk-bridge2.0-0t64 | libatk-bridge2.0-0, libcups2t64 | libcups2, libdrm2, libxkbcommon0, libxcomposite1, libxdamage1, libxrandr2, libgbm1, libasound2t64 | libasound2, libgtk-3-0t64 | libgtk-3-0, libnotify4, libsecret-1-0, packagekit, xdg-utils, xdg-desktop-portal\nDescription: Sesli voice and text client\n'
(root/'packages').mkdir(exist_ok=True)
with (root/'packages/Sesli-Linux.deb').open('wb') as package:
    package.write(b'!<arch>\n')
    for name, data in [('debian-binary', b'2.0\n'), ('control.tar.gz', archive([('control', 0o644, control)])), ('data.tar.gz', archive(entries))]:
        header = f'{name+"/":<16}{0:<12}{0:<6}{0:<6}{"100644":<8}{len(data):<10}'
        package.write(header.encode() + bytes((96,10)))
        package.write(data)
        if len(data)%2:
            package.write(b'\n')
