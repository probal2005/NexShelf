/* The build supplies the version and static assets before this script. */
const cacheName = `nexshelf-shell-${self.NEXSHELF_SHELL_VERSION}`;

self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(self.NEXSHELF_SHELL_ASSETS)));
});

self.addEventListener('message', event => {
  if (event.data === 'activate-update') event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', event => {
  event.waitUntil(Promise.all([
    self.clients.claim(),
    caches.keys().then(names => {
      const previous = names.filter(name => name.startsWith('nexshelf-shell-') && name !== cacheName);
      // Existing tabs can still request lazy assets from the previous version.
      return Promise.all(previous.slice(0, -1).map(name => caches.delete(name)));
    }),
  ]));
});

self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;

  if (request.mode === 'navigate' && url.pathname === '/') {
    // Serve HTML and hashed modules from the same version until the reader accepts the update.
    event.respondWith(caches.open(cacheName).then(async cache => await cache.match('/index.html') || fetch(request)));
  } else if (url.pathname.startsWith('/assets/') || url.pathname.startsWith('/src/assets/images/') || url.pathname.startsWith('/pdf-resources/') ||
             (self.NEXSHELF_SHELL_ASSETS.includes(url.pathname) && url.pathname !== '/index.html')) {
    event.respondWith(caches.open(cacheName).then(async cache => {
      // Precache and module-preload requests can send different Origin headers.
      // These same-origin static files have identical bytes across request modes.
      const options = { ignoreVary: true };
      const cached = await cache.match(request, options) ||
        (url.pathname.startsWith('/assets/') && await caches.match(request, options));
      if (cached) return cached;
      const response = await fetch(request);
      if (response.ok) await cache.put(request, response.clone()).catch(() => {});
      return response;
    }));
  }
});
