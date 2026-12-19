// Idle Swarm's service worker for the web version (copied over Godot's by tools\publish_web.ps1).
// Godot's own worker serves the game from its saved copy first and only switches to a new version once every
// tab of the game is closed, so players kept getting old versions. This one always asks the server first
// (a cheap "not modified" check when nothing changed) and only falls back to the saved copy when offline.

const CACHE = 'idleswarm-network-first';

self.addEventListener('install', () => self.skipWaiting());   // take over at once, no waiting for tabs to close

self.addEventListener('activate', (event) => {
	event.waitUntil((async () => {
		// clear Godot's old cache-first copies; if there were any, this page was an old version: reload it once
		const keys = await caches.keys();
		const old = keys.filter((k) => k !== CACHE);
		await Promise.all(old.map((k) => caches.delete(k)));
		await self.clients.claim();
		if (old.length > 0) {
			const pages = await self.clients.matchAll({ type: 'window' });
			pages.forEach((p) => p.navigate(p.url));
		}
	})());
});

self.addEventListener('fetch', (event) => {
	const req = event.request;
	if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) {
		return;   // other sites (Supabase, Google) and uploads go straight through
	}
	event.respondWith((async () => {
		// always revalidate with the server, so a new version is used as soon as it's published
		const fresh = req.mode === 'navigate' ? new Request(req.url, { cache: 'no-cache', credentials: 'same-origin' }) : new Request(req, { cache: 'no-cache' });
		try {
			const res = await fetch(fresh);
			if (res.ok) {
				const copy = res.clone();
				caches.open(CACHE).then((c) => c.put(req, copy));
			}
			return res;
		} catch (err) {
			const saved = await caches.match(req, { ignoreSearch: req.mode === 'navigate' });
			if (saved) {
				return saved;   // offline: the last copy we had
			}
			throw err;
		}
	})());
});
