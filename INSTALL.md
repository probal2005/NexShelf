# Install NexShelf

Open [NexShelf](https://nexshelf.vercel.app/) in the browser profile where you keep your library. The app uses browser storage. When moving to a different profile or device, use **Settings → Download backup**, then **Restore backup** on the destination.

## Android

1. Open NexShelf in Chrome.
2. Tap **⋮ → Install app** or **Add to Home screen**.
3. Choose **Install** or **Add** when prompted.

## iPhone and iPad

1. Open NexShelf in Safari.
2. Tap **Share → Add to Home Screen**.
3. If shown, turn on **Open as Web App**, then tap **Add**.

Android and iOS use the browser's install controls. These are web app installs.

## Windows

For a persistent app, open NexShelf in Edge and choose **⋯ → Apps → Install this site as an app**, or use the install option in Chrome.

For a portable launcher, use PowerShell:

```powershell
curl.exe -fL "https://nexshelf.vercel.app/downloads/nexshelf-windows.cmd" -o "nexshelf-windows.cmd"
.\nexshelf-windows.cmd
```

The launcher uses Edge, Chrome, or Brave in app mode when found. Otherwise it opens NexShelf in the default browser.

## macOS

In Safari on macOS Sonoma or later, open NexShelf and select **File → Add to Dock**. On supported versions of Chrome, use its install option.

For a Terminal launcher:

```sh
curl -fLO https://nexshelf.vercel.app/downloads/nexshelf-macos.sh && sh ./nexshelf-macos.sh
```

It opens Chrome, Edge, Brave, or Chromium in app mode when installed in an Applications folder. Safari is the fallback.

## Ubuntu, Debian, Linux Mint and Pop!_OS

```sh
curl -fLO https://nexshelf.vercel.app/downloads/nexshelf_1.0.0_all.deb &&
sudo apt install ./nexshelf_1.0.0_all.deb
```

Open **NexShelf** from the applications menu or run `nexshelf`.

## Fedora, RHEL, openSUSE, Arch and other Linux desktops

The portable installer adds NexShelf to your current user's app menu. It requires standard GNU utilities and unzip and a freedesktop-compatible desktop environment.

```sh
curl -fLO https://nexshelf.vercel.app/downloads/nexshelf-linux-1.0.0.zip &&
unzip -o nexshelf-linux-1.0.0.zip &&
sh ./nexshelf-linux-1.0.0/install.sh
```

Open **NexShelf** from the applications menu or run `~/.local/bin/nexshelf`. The Linux launchers use Chromium, Chrome, Edge or Brave. If you prefer a browser-managed install, use the install option in Chrome or Edge.

## Remove NexShelf

- **Browser-installed web app:** Remove it using the browser's app manager or the system's app menu. On Android or iOS you can also remove it from the home screen.
- **Debian package:** Run `sudo apt remove nexshelf`.
- **Portable Linux launcher:** Run the following in a shell.

  ```sh
  rm -- "$HOME/.local/bin/nexshelf" \
    "${XDG_DATA_HOME:-$HOME/.local/share}/applications/org.nexshelf.NexShelf.desktop" \
    "${XDG_DATA_HOME:-$HOME/.local/share}/icons/hicolor/192x192/apps/org.nexshelf.NexShelf.png"
  ```

- **Portable Windows or macOS launcher:** Delete the downloaded launcher file.
