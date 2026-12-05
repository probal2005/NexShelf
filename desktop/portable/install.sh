#!/bin/sh
set -eu
umask 022

source_dir=$(CDPATH='' cd -- "$(dirname -- "$0")" && pwd)
data_dir=${XDG_DATA_HOME:-"$HOME/.local/share"}
bin_dir="$HOME/.local/bin"
app_dir="$data_dir/applications"
icon_dir="$data_dir/icons/hicolor/192x192/apps"
launcher="$bin_dir/nexshelf"

install -Dm755 "$source_dir/nexshelf" "$launcher"
install -Dm644 "$source_dir/nexshelf.png" "$icon_dir/org.nexshelf.NexShelf.png"
mkdir -p -- "$app_dir"
# Desktop entry Exec strings take a second round of escaping after value unescaping.
escaped_launcher=$(printf '%s' "$launcher" | sed 's/\\/\\\\\\\\/g; s/["`$]/\\\\&/g; s/%/%%/g')
sed '/^Exec=/d' "$source_dir/org.nexshelf.NexShelf.desktop" > "$app_dir/org.nexshelf.NexShelf.desktop"
printf 'Exec="%s"\n' "$escaped_launcher" >> "$app_dir/org.nexshelf.NexShelf.desktop"
printf 'NexShelf installed. Open it from your app menu or run "%s".\n' "$launcher"
