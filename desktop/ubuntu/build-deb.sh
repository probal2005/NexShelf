#!/bin/sh
set -eu
umask 022

version=1.0.0
source_dir=$(CDPATH='' cd -- "$(dirname -- "$0")" && pwd)
repo=$(CDPATH='' cd -- "$source_dir/../.." && pwd)
output_dir=${1:-"$repo/public/downloads"}
staging=$(mktemp -d)
chmod 755 "$staging"
trap 'rm -rf -- "$staging"' EXIT

mkdir -p -- "$output_dir" "$staging/DEBIAN"
install -Dm755 "$source_dir/nexshelf" "$staging/usr/bin/nexshelf"
install -Dm644 "$source_dir/org.nexshelf.NexShelf.desktop" \
    "$staging/usr/share/applications/org.nexshelf.NexShelf.desktop"
install -Dm644 "$repo/public/nexshelf-icon.png" \
    "$staging/usr/share/pixmaps/org.nexshelf.NexShelf.png"

cat > "$staging/DEBIAN/control" <<EOF_CONTROL
Package: nexshelf
Version: $version
Section: education
Priority: optional
Architecture: all
Maintainer: NexShelf <197221117+probal2005@users.noreply.github.com>
Homepage: https://nexshelf.vercel.app/
Description: NexShelf personal library desktop launcher
 Opens the NexShelf library in a standalone window using an installed
 Chromium, Chrome, Edge, or Brave browser.
EOF_CONTROL

dpkg-deb --root-owner-group --build "$staging" "$output_dir/nexshelf_${version}_all.deb"
