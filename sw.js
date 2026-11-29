// Service Worker: Netzwerk zuerst, Cache als Fallback (Offline-Spielen)
const CACHE = 'shiroi-kage-v3';
const ASSETS = ['./', './index.html', './css/style.css', './vendor/three.module.min.js', './js/main.js', './js/world.js', './js/rooms.js', './js/battle.js', './js/data.js', './js/toon.js', './js/models.js', './js/characters.js', './js/char-design.js', './js/sdf.js', './js/model-worker.js', './js/ui.js', './js/input.js', './js/audio.js', './js/save.js', './manifest.webmanifest'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith(fetch(e.request).then(r => { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); return r; }).catch(() => caches.match(e.request)));
});
