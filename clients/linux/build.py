import io
import tarfile
from pathlib import Path

root = Path(__file__).resolve().parents[2]
def archive(entries):
    output = io.BytesIO()
    with tarfile.open(fileobj=output, mode='w:gz') as tar:
        for path, mode, text in entries:
            data = text.encode()
            info = tarfile.TarInfo(path)
            info.size = len(data)
            info.mode = mode
            tar.addfile(info, io.BytesIO(data))
    return output.getvalue()

control = 'Package: sesli\nVersion: 0.1.0\nArchitecture: all\nMaintainer: Brkcvnt\nDepends: chromium | google-chrome-stable | microsoft-edge-stable\nDescription: Sesli voice and text client\n'
launcher = '#!/bin/sh\nfor browser in chromium google-chrome-stable microsoft-edge-stable; do\n if command -v "$browser" >/dev/null; then exec "$browser" --app=https://sesli-brkcvnt.onrender.com/; fi\ndone\nexit 1\n'
desktop = '[Desktop Entry]\nType=Application\nName=Sesli\nExec=sesli\nIcon=audio-input-microphone\nCategories=Network;Chat;\n'
with (root/'packages/sesli_0.1.0_all.deb').open('wb') as package:
    package.write(b'!<arch>\n')
    for name, data in [('debian-binary', b'2.0\n'), ('control.tar.gz', archive([('control', 0o644, control)])), ('data.tar.gz', archive([('usr/bin/sesli', 0o755, launcher), ('usr/share/applications/sesli.desktop', 0o644, desktop)]))]:
        package.write(f'{name+"/":<16}{0:<12}{0:<6}{0:<6}{"100644":<8}{len(data):<10}`\n'.encode())
        package.write(data)
        if len(data)%2: package.write(b'\n')

