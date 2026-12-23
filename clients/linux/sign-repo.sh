#!/bin/sh
set -eu
bundle=$1
output=$2
site=$3
key=$4
case "$key" in *[!A-Fa-f0-9]*|'') echo "Tam GPG parmak izi gerekli." >&2; exit 1;; esac
test "${#key}" -eq 40 || test "${#key}" -eq 64
test ! -e "$site/flatpak"
mkdir -p "$output" "$site"
ostree init --repo="$site/flatpak" --mode=archive-z2
flatpak build-import-bundle "$site/flatpak" "$bundle"
flatpak build-sign --gpg-sign="$key" "$site/flatpak" io.github.brkcvnt.sesli stable
flatpak build-update-repo --gpg-sign="$key" "$site/flatpak"
gpg --export "$key" > "$site/public-key.gpg"
flatpak build-bundle "$site/flatpak" "$output/Sesli-Linux-signed.flatpak" io.github.brkcvnt.sesli stable \
  --repo-url=https://brkcvnt.github.io/sesli/flatpak \
  --runtime-repo=https://flathub.org/repo/flathub.flatpakrepo --gpg-keys="$site/public-key.gpg"
mv "$output/Sesli-Linux-signed.flatpak" "$output/Sesli-Linux.flatpak"
printf '[Flatpak Ref]\nName=io.github.brkcvnt.sesli\nBranch=stable\nTitle=Sesli\nUrl=https://brkcvnt.github.io/sesli/flatpak\nRuntimeRepo=https://flathub.org/repo/flathub.flatpakrepo\nGPGKey=%s\n' \
  "$(base64 -w0 "$site/public-key.gpg")" > "$output/Sesli.flatpakref"
chmod -R a+rX "$site"
