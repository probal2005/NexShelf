/* The build supplies the version and static assets before this script. */
const cacheName = `nexshelf-shell-${self.NEXSHELF_SHELL_VERSION}`;

self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(self.NEXSHELF_SHELL_ASSETS)));
});

self.addEventListener('activate', event => {
  event.waitUntil(Promise.all([
    self.clients.claim(),
    caches.keys().then(names => Promise.all(names
      .filter(name => name.startsWith('nexshelf-shell-') && name !== cacheName)
      .map(name => caches.delete(name)))),
  ]));
});

self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;

  if (request.mode === 'navigate' && url.pathname === '/') {
    event.respondWith(fetch(request).catch(() => caches.open(cacheName).then(cache => cache.match('/index.html'))));
  } else if (self.NEXSHELF_SHELL_ASSETS.includes(url.pathname) && url.pathname !== '/index.html') {
    event.respondWith(caches.open(cacheName).then(async cache => await cache.match(url.pathname) || fetch(request)));
  }
});
