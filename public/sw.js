const CACHE_NAME = "caelune-account-v2";
const PRECACHE_URLS = [
	"/",
	"/manifest.webmanifest",
	"/favicon.svg",
	"/icons/icon-192.png",
	"/icons/icon-512.png",
	"/icons/icon-maskable-512.png",
	"/icons/apple-touch-icon.png",
];

function skipPath(pathname) {
	return (
		pathname.startsWith("/api/") ||
		pathname.startsWith("/oauth/") ||
		pathname.startsWith("/.well-known/") ||
		pathname.startsWith("/sdk") ||
		pathname.startsWith("/media/")
	);
}

self.addEventListener("install", (event) => {
	event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE_URLS)));
});

self.addEventListener("activate", (event) => {
	event.waitUntil(
		caches
			.keys()
			.then((keys) => Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))))
			.then(() => self.clients.claim()),
	);
});

self.addEventListener("message", (event) => {
	if (event.data && event.data.type === "SKIP_WAITING") {
		self.skipWaiting();
	}
});

self.addEventListener("fetch", (event) => {
	const req = event.request;
	if (req.method !== "GET") return;

	const url = new URL(req.url);
	if (url.origin !== self.location.origin) return;
	if (skipPath(url.pathname)) return;

	if (req.mode === "navigate") {
		event.respondWith(
			fetch(req)
				.then((res) => {
					if (res.ok) {
						const copy = res.clone();
						caches.open(CACHE_NAME).then((cache) => cache.put("/", copy));
					}
					return res;
				})
				.catch(() => caches.match("/").then((cached) => cached || Response.error())),
		);
		return;
	}

	if (url.pathname.startsWith("/assets/")) {
		event.respondWith(
			caches.match(req).then(
				(cached) =>
					cached ||
					fetch(req).then((res) => {
						if (res.ok) {
							const copy = res.clone();
							caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
						}
						return res;
					}),
			),
		);
		return;
	}

	event.respondWith(
		caches.match(req).then((cached) => {
			const networkFetch = fetch(req)
				.then((res) => {
					if (res.ok) {
						const copy = res.clone();
						caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
					}
					return res;
				})
				.catch(() => cached);
			return cached || networkFetch;
		}),
	);
});
