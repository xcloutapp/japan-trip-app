// Keeps the whole app on the phone so it works with no signal.
// tools/release.mjs refreshes VERSION and FILES before each release.
const VERSION = '202612220537';
const CACHE = `japan-${VERSION}`;
const FILES = [
  "./",
  "css/app.css",
  "css/disney-map.css",
  "data/files/cm-qr-b8b7ae10.enc",
  "data/files/cm-v1-1407747e.enc",
  "data/files/cm-v2-fc2841a0.enc",
  "data/files/in-5b19e56b.enc",
  "data/files/in-c6f59388.enc",
  "data/files/jasumo-23-paid.enc",
  "data/files/jasumo-journeys.enc",
  "data/files/parking-p7.enc",
  "data/files/parking-qr.enc",
  "data/files/pc-22d506aa.enc",
  "data/files/pc-3457b5f7.enc",
  "data/files/pc-3778d436.enc",
  "data/files/pc-3a9aa38b.enc",
  "data/files/pc-ac667c0b.enc",
  "data/files/pc-e98338e9.enc",
  "data/files/pc-f2f49a93.enc",
  "data/files/pc-fb6ee610.enc",
  "data/files/rc-780a786a.enc",
  "data/files/rc-8fd8ba48.enc",
  "data/files/rc-fuji-E12395.enc",
  "data/files/rc-fuji-E51552.enc",
  "data/files/rc-fuji-bank.enc",
  "data/files/rc-jasumo-14-paid.enc",
  "data/files/rc-jasumo-14.enc",
  "data/files/rc-jasumo.enc",
  "data/files/rc-karaoke-bank.enc",
  "data/files/rc-kyoto-bank.enc",
  "data/files/rc-osaka-bank.enc",
  "data/files/rc-rakuten-bank.enc",
  "data/files/rc-tb-e4497fb9.enc",
  "data/files/t17-11A.enc",
  "data/files/t17-11B.enc",
  "data/files/t17-11C.enc",
  "data/files/t17-11D.enc",
  "data/files/t17-11E.enc",
  "data/files/t17-12A.enc",
  "data/files/t17-12B.enc",
  "data/files/t17-12C.enc",
  "data/files/t18-5A.enc",
  "data/files/t18-5B.enc",
  "data/files/t18-5C.enc",
  "data/files/t18-5D.enc",
  "data/files/t18-6A.enc",
  "data/files/t18-6B.enc",
  "data/files/t18-6C.enc",
  "data/files/t18-6D.enc",
  "data/files/t19-5C.enc",
  "data/files/t19-5D.enc",
  "data/files/t19-6C.enc",
  "data/files/t19-6D.enc",
  "data/files/t19-7C.enc",
  "data/files/t19-7D.enc",
  "data/files/t19-8C.enc",
  "data/files/t19-8D.enc",
  "data/files/t19-pe-85129dcc.enc",
  "data/files/t19-pe-e9568a89.enc",
  "data/files/t19-pm-923312a2.enc",
  "data/files/t19-pm-e9c9c951.enc",
  "data/files/t19-pq-066bfc40.enc",
  "data/files/t19-pq-1444f6cb.enc",
  "data/files/tb-cf-c841a460.enc",
  "data/files/tb-em-d9c64150.enc",
  "data/files/tb-qr-a9f230a5.enc",
  "data/files/usj-1.enc",
  "data/files/vj-334086834ff8.enc",
  "data/files/vj-70dd2d3387e1.enc",
  "data/files/vj-9ab1b03508de.enc",
  "data/files/vj-cae1ee6f8d42.enc",
  "data/files/vj-cdbf6029dfa8.enc",
  "data/files/vj-ce4d8c3e4f57.enc",
  "data/files/vj-f4a60c3a3553.enc",
  "data/files/vj-fc5954b81300.enc",
  "data/tdl.json",
  "data/tds.json",
  "data/trip.enc.json",
  "fonts/inter.woff2",
  "fonts/nunito.woff2",
  "img/hotels/fuji.jpg",
  "img/hotels/hiroshima.jpg",
  "img/hotels/kyoto.jpg",
  "img/hotels/osaka.jpg",
  "img/hotels/shinjuku.jpg",
  "img/hotels/tokyobay.jpg",
  "img/icons/apple-touch-icon.png",
  "img/icons/icon-192.png",
  "img/icons/icon-512.png",
  "img/icons/icon-maskable-512.png",
  "img/japan-map.json",
  "img/map-asia.json",
  "img/map-nsw.json",
  "img/park-forest.jpg",
  "img/park-landmarks.png",
  "img/park-surfaces.jpg",
  "img/places/hz-boatmen.jpg",
  "img/places/hz-train.jpg",
  "img/places/p-disneyland.jpg",
  "img/places/p-disneysea.jpg",
  "img/places/p-dotonbori.jpg",
  "img/places/p-fushimi.jpg",
  "img/places/p-hozugawa.jpg",
  "img/places/p-kawaguchiko.jpg",
  "img/places/p-miyajima.jpg",
  "img/places/p-nintendo.jpg",
  "img/places/p-omoide.jpg",
  "img/places/p-peace.jpg",
  "img/places/p-ropeway.jpg",
  "img/rides/tdl-baymax.jpg",
  "img/rides/tdl-beast.jpg",
  "img/rides/tdl-bigthunder.jpg",
  "img/rides/tdl-canoes.jpg",
  "img/rides/tdl-electrical.jpg",
  "img/rides/tdl-fireworks.jpg",
  "img/rides/tdl-gadget.jpg",
  "img/rides/tdl-harmony.jpg",
  "img/rides/tdl-haunted.jpg",
  "img/rides/tdl-jungle.jpg",
  "img/rides/tdl-monsters.jpg",
  "img/rides/tdl-peterpan.jpg",
  "img/rides/tdl-pirates.jpg",
  "img/rides/tdl-pooh.jpg",
  "img/rides/tdl-popcorn.jpg",
  "img/rides/tdl-smallworld.jpg",
  "img/rides/tdl-splash.jpg",
  "img/rides/tdl-startours.jpg",
  "img/rides/tdl-xmasparade.jpg",
  "img/rides/tds-believe.jpg",
  "img/rides/tds-christmas.jpg",
  "img/rides/tds-frozen.jpg",
  "img/rides/tds-gyoza.jpg",
  "img/rides/tds-indy.jpg",
  "img/rides/tds-journey.jpg",
  "img/rides/tds-jubilee.jpg",
  "img/rides/tds-leagues.jpg",
  "img/rides/tds-nemo.jpg",
  "img/rides/tds-peterpan.jpg",
  "img/rides/tds-raging.jpg",
  "img/rides/tds-rapunzel.jpg",
  "img/rides/tds-sindbad.jpg",
  "img/rides/tds-soaring.jpg",
  "img/rides/tds-tinkerbell.jpg",
  "img/rides/tds-tower.jpg",
  "img/rides/tds-toystory.jpg",
  "img/suica/1-transit-card.jpg",
  "img/suica/2-suica.jpg",
  "img/suica/3-add-new-card.jpg",
  "img/suica/4-amount.jpg",
  "img/suica/5-agree.jpg",
  "img/suica/6-adding.jpg",
  "img/suica/7-done.jpg",
  "img/suica/8-in-wallet.jpg",
  "img/suica/card.jpg",
  "img/transport/nk-1-jr-station.jpg",
  "img/transport/nk-2-jr-gates.jpg",
  "img/transport/nk-3-hanshin-sign.jpg",
  "img/transport/nk-4-hanshin-escalator.jpg",
  "img/transport/nk-5-side-by-side.jpg",
  "img/transport/nk-6-hanshin-entrance.jpg",
  "img/transport/nk-7-namba-sign.jpg",
  "img/transport/t-fuji-excursion.jpg",
  "img/transport/t-fujikyu-bus.jpg",
  "img/transport/t-kix.jpg",
  "img/transport/t-shinkansen.jpg",
  "index.html",
  "js/addtix.js",
  "js/app.js",
  "js/budget.js",
  "js/cloud.js",
  "js/days.js",
  "js/disney-art.js",
  "js/disney-catalog.js",
  "js/disney-explorer.js",
  "js/disney-fastpass.js",
  "js/disney-paths.js",
  "js/disney-toilets.js",
  "js/disney.js",
  "js/icons.js",
  "js/ideas.js",
  "js/live.js",
  "js/lock.js",
  "js/map.js",
  "js/money.js",
  "js/park.js",
  "js/shared.js",
  "js/stepmap.js",
  "js/store.js",
  "js/weather.js",
  "manifest.webmanifest"
];

self.addEventListener('install', (e) => {
  // cache: 'reload' skips the phone's web cache, which can still hold the last version's files for 10 minutes
  // (that made an update save old code under the new version's name).
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('japan-') && !k.startsWith('japan-classic-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// The phone's own little database (the same one the app uses), to hand over messages that
// arrived with an alert, so they show the moment the app opens.
function kv(fn) {
  return new Promise((resolve) => {
    const req = indexedDB.open('japan-trip', 2);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('photos')) db.createObjectStore('photos', { keyPath: 'id', autoIncrement: true }).createIndex('item', 'item');
      if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv');
    };
    req.onsuccess = () => {
      const tx = req.result.transaction('kv', 'readwrite');
      fn(tx.objectStore('kv'));
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    };
    req.onerror = () => resolve();
  });
}
const keepMessage = (msg) => kv((s) => {
  const r = s.get('pushed');
  r.onsuccess = () => s.put([...(r.result || []).slice(-40), msg], 'pushed');
});

// Reminders and message alerts sent by the family's reminder sender.
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data.json(); } catch { d = { body: e.data ? e.data.text() : '' }; }
  const show = self.registration.showNotification(d.title || 'Japan 2026', {
    body: d.body || '', tag: d.tag, icon: 'img/icons/icon-192.png', data: { url: d.url || '#/home' }
  });
  e.waitUntil(Promise.all([show, d.msg && d.msg.id ? keepMessage(d.msg) : null,
    // If the app is open, tell it to check for the new message straight away.
    self.clients.matchAll({ type: 'window' }).then((list) => list.forEach((c) => c.postMessage({ pushed: true })))]));
});
// Tapping an alert: if the app is already open, just switch screens (no reload); otherwise open it.
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const hash = (e.notification.data && e.notification.data.url) || '';
  const url = new URL(`./${hash}`, self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    const c = list.find((x) => x.url.startsWith(self.registration.scope)) || list[0];
    if (c) {
      c.postMessage({ go: hash });
      return c.focus().catch(() => c.navigate(url));
    }
    return self.clients.openWindow(url);
  }));
});

// Network first, but don't keep someone waiting on a slow phone signal: after a short wait,
// use the copy saved on the phone (the network answer still updates it for next time).
function fresh(req, key, wait) {
  const net = fetch(req.mode === 'navigate' ? key : req, { cache: 'no-cache' }).then((res) => {
    if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(key, copy)); }
    return res;
  });
  const saved = new Promise((resolve) => setTimeout(() => caches.match(key, { ignoreSearch: true }).then(resolve), wait));
  return new Promise((resolve, reject) => {
    let done = false;
    const win = (r) => { if (!done && r) { done = true; resolve(r); } };
    net.then(win, () => caches.match(key, { ignoreSearch: true }).then((r) => (r ? win(r) : done || reject(new Error('offline')))));
    saved.then(win);
  });
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  // Street map tiles for the step maps: keep every one we have seen, so a map opened once works offline.
  if (req.method === 'GET' && new URL(req.url).hostname === 'tile.openstreetmap.org') {
    e.respondWith(caches.open('tiles-osm').then((c) => c.match(req).then((hit) => hit || fetch(req).then((res) => {
      if (res.ok || res.type === 'opaque') c.put(req, res.clone());
      return res;
    }))));
    return;
  }
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  const url = new URL(req.url);
  // The "what's new" note shown with an update: always from the internet, never saved.
  if (url.pathname.endsWith('/whatsnew.txt')) return;
  // The classic app in /classic/ looks after itself.
  if (url.pathname.includes('/classic/')) return;
  // Trip details and the page itself: try the internet first so changes arrive, else use the saved copy.
  if (req.mode === 'navigate' || url.pathname.endsWith('/data/trip.enc.json')) {
    e.respondWith(fresh(req, req.mode === 'navigate' ? './' : req, 1500));
    return;
  }
  // Everything else (pictures, fonts, code): use the saved copy, fetch and save if missing.
  e.respondWith(
    caches.match(req, { ignoreSearch: true }).then((hit) => hit || fetch(req).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
      return res;
    }))
  );
});
