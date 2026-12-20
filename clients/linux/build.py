import io
import tarfile
import json
from pathlib import Path, PurePosixPath

root = Path(__file__).resolve().parents[2]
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
            data = text.encode()
            info = tarfile.TarInfo('./' + path)
            info.size = len(data)
            info.mode = mode
            tar.addfile(info, io.BytesIO(data))
    return output.getvalue()

control = f'Package: sesli\nVersion: {version}\nArchitecture: all\nSection: net\nPriority: optional\nInstalled-Size: 8\nMaintainer: Brkcvnt\nDepends: chromium | chromium-browser | google-chrome-stable | microsoft-edge-stable\nDescription: Sesli voice and text client\n'
launcher = '#!/bin/sh\nprofile="${XDG_CONFIG_HOME:-$HOME/.config}/sesli"\nfor browser in chromium chromium-browser google-chrome-stable microsoft-edge-stable; do\n if command -v "$browser" >/dev/null; then exec "$browser" --user-data-dir="$profile" --class=Sesli --app=https://sesli-brkcvnt.onrender.com/ "$@"; fi\ndone\nexit 1\n'
desktop = '[Desktop Entry]\nType=Application\nName=Sesli\nExec=sesli\nIcon=audio-input-microphone\nStartupWMClass=Sesli\nCategories=Network;Chat;\n'
(root/'packages').mkdir(exist_ok=True)
with (root/'packages/Sesli-Linux.deb').open('wb') as package:
    package.write(b'!<arch>\n')
    for name, data in [('debian-binary', b'2.0\n'), ('control.tar.gz', archive([('control', 0o644, control)])), ('data.tar.gz', archive([('usr/bin/sesli', 0o755, launcher), ('usr/share/applications/sesli.desktop', 0o644, desktop)]))]:
        package.write(f'{name+"/":<16}{0:<12}{0:<6}{0:<6}{"100644":<8}{len(data):<10}`\n'.encode())
        package.write(data)
        if len(data)%2: package.write(b'\n')

