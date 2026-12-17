/*
 * Service worker : garde une copie des fichiers de l'app sur la tablette.
 * Grâce à lui, l'app démarre même sans internet.
 *
 * Stratégie « cache d'abord » : on sert la copie locale, et on ne va sur
 * internet que pour un fichier qui n'est pas encore en cache.
 *
 * IMPORTANT : à chaque nouvelle version publiée, augmenter VERSION.
 * Le navigateur détecte alors le changement et propose la mise à jour.
 */
const VERSION = 'v1.4.0';
const CACHE = `mon-camion-${VERSION}`;

// Tous les fichiers dont l'app a besoin pour fonctionner hors ligne
const FICHIERS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/style.css',
  './js/app.js',
  './js/db.js',
  './js/utils.js',
  './js/ui.js',
  './js/defaults.js',
  './js/camion.js',
  './js/backup.js',
  './js/pin.js',
  './js/alertes.js',
  './js/calendrier.js',
  './js/calculs.js',
  './js/periode.js',
  './js/stats.js',
  './js/graphiques.js',
  './js/xlsx.js',
  './js/compta.js',
  './js/partage.js',
  './js/views/accueil.js',
  './js/views/fiche-camion.js',
  './js/views/reglages.js',
  './js/views/entretien.js',
  './js/views/voyages.js',
  './js/views/depenses.js',
  './js/views/stats.js',
  './js/views/compta.js',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
];

// 1) Installation : on télécharge et range tous les fichiers dans le cache
self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FICHIERS)));
});

// 2) Activation : on supprime les caches des anciennes versions
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((noms) => Promise.all(noms.filter((n) => n !== CACHE).map((n) => caches.delete(n))))
      .then(() => self.clients.claim())
  );
});

// 3) Chaque requête : réponse depuis le cache si possible, sinon réseau
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  event.respondWith(
    caches.match(event.request, { ignoreSearch: true })
      .then((enCache) => enCache || fetch(event.request))
  );
});

// 4) L'app demande d'activer tout de suite la nouvelle version (bouton « Mettre à jour »)
self.addEventListener('message', (event) => {
  if (event.data === 'ACTIVER_NOUVELLE_VERSION') self.skipWaiting();
});
