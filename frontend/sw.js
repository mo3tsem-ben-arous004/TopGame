const CACHE_NAME = 'top-game-v1';
const ASSETS = [
    '/',
    '/order',
    '/menu',
    '/games',
    '/assets/logo.jpg',
    '/customer/styles.css',
    '/customer/app.js',
    '/customer/games.css',
    '/customer/games.js',
    '/manifest.json'
];

self.addEventListener('install', (event) => {
    event.waitUntil(
        caches.open(CACHE_NAME).then((cache) => {
            return cache.addAll(ASSETS);
        })
    );
});

self.addEventListener('fetch', (event) => {
    event.respondWith(
        caches.match(event.request).then((response) => {
            return response || fetch(event.request);
        })
    );
});
