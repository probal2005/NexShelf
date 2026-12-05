#!/bin/sh
set -eu

url='https://nexshelf.vercel.app/'
for browser in 'Google Chrome' 'Microsoft Edge' 'Brave Browser' Chromium; do
    for applications in /Applications "$HOME/Applications"; do
        executable="$applications/$browser.app/Contents/MacOS/$browser"
        if [ -x "$executable" ]; then
            exec "$executable" "--app=$url"
        fi
    done
done
exec /usr/bin/open -a Safari "$url"
