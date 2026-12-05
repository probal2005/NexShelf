<div align="center">
  <img src="./public/nexshelf-icon.png" alt="NexShelf logo" width="112" height="112" />
  <h1>NexShelf</h1>
  <p>A personal digital library for discovering, organizing, and reading books.</p>
  <p>
    <a href="https://nexshelf.vercel.app/">Open the library</a> ·
    <a href="https://nexshelf.vercel.app/?install=1">Install or download</a> ·
    <a href="./public/downloads/INSTALL.md">Installation guide</a>
  </p>
</div>

## What you can do

- **Build your library.** Search the built-in shelves and public catalogs such as Project Gutenberg, Open Library, Internet Archive, and Google Books. Add your own files with **Upload Book**.
- **Read in the original layout.** PDFs display page by page. Fixed-layout EPUBs retain their authored page dimensions. Reflowable EPUBs retain their reading order and styles, with line wrapping that follows the screen width. The NexShelf logo stays in the reader header, and original file downloads preserve the uploaded bytes.
- **Keep your place.** Use bookmarks, page notes, reading progress, collections, and reading goals. The interface supports English and বাংলা.
- **Read offline.** After the app has been opened online, you can reopen your imported documents and previously downloaded editions. Use **Settings → Download backup** and **Restore backup** to move your personal library and reading data between browser profiles or devices.

**Upload formats.** PDF, EPUB, DOCX, ODT, RTF, Markdown, HTML, FB2, CSV/TSV, and plain-text or structured files such as JSON and XML. Older DOC files and Apple Pages files may offer an extracted-text or embedded PDF preview when available. The upload form lists additional extensions. Files can be up to 20 MiB, and PDFs can contain up to 800 pages.

## Install on your device

Open [NexShelf](https://nexshelf.vercel.app/) in the browser profile where you keep your library. Uploads and reading data stay in that browser profile.

| Device | Browser installation |
| --- | --- |
| Android | Chrome → menu → **Install app** or **Add to Home screen** |
| iPhone and iPad | Safari → **Share → Add to Home Screen**. Enable **Open as Web App** if shown. |
| Windows | Edge → **Apps → Install this site as an app**, or use Chrome's install option. |
| macOS | Safari on macOS Sonoma or later → **File → Add to Dock**, or use Chrome's install option. |
| Linux | Use Chrome or Edge's install option, or use the launcher packages below. |

### Ubuntu, Debian, Linux Mint and Pop!_OS

```sh
curl -fLO https://nexshelf.vercel.app/downloads/nexshelf_1.0.0_all.deb &&
sudo apt install ./nexshelf_1.0.0_all.deb
```

Open **NexShelf** from the applications menu or run `nexshelf`.

### Fedora, RHEL, openSUSE, Arch and other Linux desktops

The portable ZIP requires `unzip` and standard GNU utilities. It installs for the current user without `sudo`.

```sh
curl -fLO https://nexshelf.vercel.app/downloads/nexshelf-linux-1.0.0.zip &&
unzip -o nexshelf-linux-1.0.0.zip &&
sh ./nexshelf-linux-1.0.0/install.sh
```

Open **NexShelf** from the applications menu or run `~/.local/bin/nexshelf`. Linux launchers use an installed Chromium, Chrome, Edge, or Brave browser.

### Windows portable launcher

Run in PowerShell.

```powershell
curl.exe -fL "https://nexshelf.vercel.app/downloads/nexshelf-windows.cmd" -o "nexshelf-windows.cmd"
.\nexshelf-windows.cmd
```

### macOS Terminal launcher

```sh
curl -fLO https://nexshelf.vercel.app/downloads/nexshelf-macos.sh &&
sh ./nexshelf-macos.sh
```

For browser requirements, fallbacks, and uninstall steps, see the [complete installation guide](./public/downloads/INSTALL.md).

## Develop locally

Use **Node.js 24 LTS**, **Bun**, and **Git**. Basic library features require no API credentials.

```sh
git clone https://github.com/probal2005/NexShelf.git
cd NexShelf
bun install --frozen-lockfile
bun run dev
```

Open [http://localhost:3000](http://localhost:3000). To use a different port, run `PORT=3001 bun run dev`.

```sh
bun run lint              # TypeScript check
bun test                  # Project tests
bun run build             # Production files in dist/
NODE_ENV=production bun run start  # Serve the build and local API routes
```

The frontend uses React, TypeScript, Vite, and Tailwind CSS. PDF.js renders PDF pages, and JSZip reads EPUB packages. IndexedDB stores the personal library, and a service worker caches the app for offline use.

| Path | Purpose |
| --- | --- |
| [`src/components/`](./src/components/) | Shelves, readers, settings, and the install page |
| [`src/services/`](./src/services/) and [`src/utils/`](./src/utils/) | Catalogs, persistence, and document handling |
| [`api/`](./api/) and [`server.ts`](./server.ts) | Vercel endpoints and the local Express server |
| [`desktop/`](./desktop/) and [`public/downloads/`](./public/downloads/) | Launcher sources, packages, and installation guide |

## Deploy

Import the GitHub repository into Vercel as a **Vite** project. Use `bun install --frozen-lockfile` to install, `bun run build` to build, and `dist` as the output directory. Vercel serves the functions under `api/` alongside the frontend.

## Feedback

Report bugs or request features in [GitHub Issues](https://github.com/probal2005/NexShelf/issues). For reader issues, include the file format, browser, and steps to reproduce.
