/* Offline keeper for the phone edition. Everything it stores is either a painting or already encrypted. */
const VERSION = 'e96f68a3714a';
const CACHE = 'field-guide-' + VERSION;   /* the page and the trip data: replaced on every publish */
const KEEP = 'field-guide-files';         /* paintings, receipts, places, place photos, films and sound: a name never changes its content, so these are kept */
const CORE = ['./', 'trip.bin', 'icon-180.png'];
const kept = path => /\/(a|d|p|f|t|v|s)\/[^/]+$/.test(path);
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil((async () => {
  const keep = await caches.open(KEEP);
  for (const k of await caches.keys()) {
    if (!k.startsWith('field-guide-') || k === CACHE || k === KEEP) continue;
    try {   /* carry the files an older version already downloaded, so a new version costs no data */
      const old = await caches.open(k);
      for (const req of await old.keys()) if (kept(new URL(req.url).pathname) && !(await keep.match(req))) { const r = await old.match(req); if (r) await keep.put(req, r); }
    } catch {}
    await caches.delete(k);
  }
  await self.clients.claim();
})()));
const fresh = async (req, ms) => {
  const cache = await caches.open(CACHE);
  try {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), ms);
    const res = await fetch(req, {signal: ctl.signal, cache: 'no-cache'}); clearTimeout(t);
    if (!res.ok) throw 0;   /* an error page from the host must never stand in for the saved guide */
    cache.put(req, res.clone());
    return res;
  } catch { return (await cache.match(req, {ignoreSearch: true})) || Response.error(); }
};
/* One place list is enough: whenever the page asks for its list, drop the lists older versions left behind. */
const tidy = async (c, keepUrl) => { try { for (const k of await c.keys()) if (/\/p\/[^/]+$/.test(new URL(k.url).pathname) && k.url !== keepUrl) await c.delete(k); } catch {} };
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  const name = url.pathname.split('/').pop();
  if (name === '' || name === 'index.html' || name === 'trip.bin' || name === 'sw.js' || name === 'version.txt') return e.respondWith(fresh(e.request, 3500));
  const list = /\/p\/[^/]+$/.test(url.pathname);
  e.respondWith(caches.open(kept(url.pathname) ? KEEP : CACHE).then(async c => {
    const hit = await c.match(e.request);
    if (hit) { if (list) tidy(c, e.request.url); return hit; }
    return fetch(e.request).then(r => { if (r.ok) { c.put(e.request, r.clone()); if (list) tidy(c, e.request.url); } return r; });
  }));
});
