import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import { createHash } from 'node:crypto';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(import.meta.dirname, 'dist');
          const srcAssets = path.resolve(import.meta.dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
          const pdfPackage = path.resolve(import.meta.dirname, 'node_modules/pdfjs-dist');
          for (const directory of ['cmaps', 'standard_fonts', 'iccs', 'wasm']) {
            fs.cpSync(path.join(pdfPackage, directory), path.join(distDir, 'pdf-resources', directory), { recursive: true });
          }
          const assets = [
            '/index.html',
            ...fs.readdirSync(path.join(distDir, 'assets')).map(name => `/assets/${name}`),
            ...fs.readdirSync(path.join(distAssets, 'images')).filter(name => name.endsWith('.webp')).map(name => `/src/assets/images/${name}`),
            '/nexshelf-mark.webp',
            '/nexshelf-icon.png',
            '/manifest.webmanifest',
            ...fs.readdirSync(path.join(distDir, 'pdf-resources'), { recursive: true, encoding: 'utf8' })
              .filter(name => fs.statSync(path.join(distDir, 'pdf-resources', name)).isFile())
              .map(name => `/pdf-resources/${name.split(path.sep).join('/')}`),
            '/icons/nexshelf-192.png',
            '/icons/nexshelf-512.png',
            '/icons/nexshelf-maskable-512.png',
          ].sort();
          const hash = createHash('sha256');
          for (const asset of assets) hash.update(fs.readFileSync(path.join(distDir, asset)));
          const workerPath = path.join(distDir, 'sw.js');
          const worker = fs.readFileSync(workerPath, 'utf8');
          const version = hash.update(worker).digest('hex').slice(0, 16);
          fs.writeFileSync(workerPath,
            `self.NEXSHELF_SHELL_VERSION = "${version}";\nself.NEXSHELF_SHELL_ASSETS = ${JSON.stringify(assets)};\n${worker}`);
        },
      },
    ],
    worker: { format: 'es' as const },
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
