// VicMusic · service worker v2
// - El HTML se pide SIEMPRE primero a la red (así las actualizaciones llegan al móvil).
// - Los iconos y el manifest se sirven desde caché.
// - El audio nunca se cachea (es streaming en directo).
const CACHE = 'vicradio-v6-b2701022000';
const ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './fondo.webp',
  './vm-192.png',
  './vm-512.png',
  './icon-192.png',
  './icon-512.png',
  './apple-touch-icon.png',
  './favicon-32.png'
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE)
      .then((c) => Promise.allSettled(ASSETS.map((a) => c.add(a))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;

  // «Compartir» un mp3 con VicMusic desde Gmail, WhatsApp o Archivos.
  if (req.method === 'POST' && new URL(req.url).pathname.endsWith('/compartir')) {
    e.respondWith((async () => {
      let n = 0;
      try {
        const fd = await req.formData();
        n = await guarda(fd.getAll('audio').filter((x) => x && x.size));
      } catch (err) { n = -1; }
      return Response.redirect('./?musica=1&nuevas=' + n, 303);
    })());
    return;
  }

  if (req.method !== 'GET') return;

  const url = new URL(req.url);

  // Nunca tocar los streams de audio ni nada de otro dominio.
  if (req.destination === 'audio') return;
  if (/\.(mp3|aac|m3u8|m3u|ts)(\?|$)/i.test(url.pathname)) return;
  if (url.origin !== self.location.origin) return;

  const isHTML = req.mode === 'navigate' || req.destination === 'document';

  if (isHTML) {
    // Red primero, caché como respaldo sin conexión.
    e.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put('./index.html', copy));
          return res;
        })
        .catch(() => caches.match('./index.html'))
    );
    return;
  }

  // Resto de recursos: caché primero.
  e.respondWith(
    caches.match(req).then((cached) => cached || fetch(req).catch(() => cached))
  );
});

// Misma base de datos que usa la página.
function abre() {
  return new Promise((ok, mal) => {
    const r = indexedDB.open('vicradio', 1);
    r.onupgradeneeded = () => {
      r.result.createObjectStore('pistas', { keyPath: 'id', autoIncrement: true });
      r.result.createObjectStore('audio', { keyPath: 'id' });
    };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => mal(r.error);
  });
}
async function guarda(files) {
  const db = await abre();
  return new Promise((ok, mal) => {
    const t = db.transaction(['pistas', 'audio'], 'readwrite');
    files.forEach((f) => {
      const p = { name: f.name || 'audio.mp3', title: '', artist: '', size: f.size, src: 'movil', leer: true, added: Date.now() };
      t.objectStore('pistas').add(p).onsuccess = (ev) => t.objectStore('audio').put({ id: ev.target.result, blob: f });
    });
    t.oncomplete = () => { db.close(); ok(files.length); };
    t.onerror = t.onabort = () => { db.close(); mal(t.error); };
  });
}
