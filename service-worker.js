const CACHE_PREFIX = 'central-chanda-';
const SHELL_CACHE = CACHE_PREFIX + 'shell-v6';
const DATA_CACHE = CACHE_PREFIX + 'boundaries-v4';
const VENDOR_CACHE = CACHE_PREFIX + 'vendor-v4';
const TILE_CACHE = CACHE_PREFIX + 'tiles-v1';
const CACHE_NAMES = [SHELL_CACHE, DATA_CACHE, VENDOR_CACHE, TILE_CACHE];
const MAX_TILE_CACHE_ENTRIES = 650;

const APP_BASE = new URL(self.registration.scope);
const INDEX_URL = new URL('index.html', APP_BASE);

const BOUNDARY_FILES = [
  'data/boundaries/Division_outer.geojson',
  'data/boundaries/Range_Json.geojson',
  'data/boundaries/Round_File.geojson',
  'data/boundaries/Beat_Boundary.geojson',
  'data/boundaries/Comparment_Modify1.geojson',
  'data/boundaries/Central_Chanda_Village.geojson'
];

const SHELL_FILES = [
  'index.html',
  'manifest.webmanifest',
  'css/style.css',
  'js/app.js',
  'js/auth.js',
  'js/pwa.js',
  'assets/images/pwa-192.png',
  'assets/images/pwa-512.png',
  'assets/images/Maha_Logo.jpeg',
  'assets/images/tiger_logo.jpg'
];

const VENDOR_URLS = [
  'https://unpkg.com/proj4@2.8.1/dist/proj4.js',
  'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js',
  'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css',
  'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
  'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png',
  'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
  'https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.2/css/all.min.css',
  'https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.2/webfonts/fa-solid-900.woff2',
  'https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.2/webfonts/fa-regular-400.woff2',
  'https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.2/webfonts/fa-brands-400.woff2'
];
const VENDOR_URL_SET = new Set(VENDOR_URLS);

function isBasemapTileUrl(url) {
  const host = url.hostname.toLowerCase();
  return (
    host.endsWith('.tile.openstreetmap.org') ||
    host.endsWith('.basemaps.cartocdn.com') ||
    host === 'server.arcgisonline.com' ||
    /^mt[0-3]\.google\.com$/.test(host)
  );
}

async function fetchWithTimeout(request, timeoutMs) {
  if (!timeoutMs || typeof AbortController === 'undefined') {
    return fetch(request);
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(request, { signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function trimTileCache(cache) {
  const keys = await cache.keys();
  if (keys.length <= MAX_TILE_CACHE_ENTRIES) return;
  const excess = keys.length - MAX_TILE_CACHE_ENTRIES;
  for (let i = 0; i < excess; i++) {
    await cache.delete(keys[i]);
  }
}

async function cacheLocalFile(cacheName, path) {
  const request = new Request(new URL(path, APP_BASE), { cache: 'reload' });
  const cache = await caches.open(cacheName);
  const response = await fetch(request);
  if (!response.ok) throw new Error('Failed to cache ' + path + ': HTTP ' + response.status);
  await cache.put(request, response);
}

async function cacheBoundary(file) {
  const request = new Request(new URL(file, APP_BASE), { cache: 'reload' });
  const cache = await caches.open(DATA_CACHE);
  const legacyRequest = getLegacyBoundaryRequest(request);
  if (await cache.match(request) || await cache.match(legacyRequest)) return;
  let response = await fetch(request);
  if (response.status === 404) {
    const apiUrl = new URL('/api/geojson', self.location.origin);
    apiUrl.searchParams.set('file', file);
    response = await fetch(apiUrl);
  }
  if (!response.ok) throw new Error('Failed to cache ' + file + ': HTTP ' + response.status);
  await cache.put(request, response);
}

async function cacheVendor(url) {
  const isFont = /\.(woff2?|ttf|otf)(\?|$)/i.test(url);
  const request = new Request(url, { mode: isFont ? 'cors' : 'no-cors', cache: 'reload' });
  const cache = await caches.open(VENDOR_CACHE);
  const cached = await cache.match(request);
  if (cached && (!isFont || cached.type !== 'opaque')) return;
  const response = await fetch(request);
  if (!response.ok && response.type !== 'opaque') {
    throw new Error('Failed to cache offline library: ' + url + ' (' + response.status + ')');
  }
  await cache.put(request, response);
}

async function fetchBoundary(request, timeoutMs) {
  let response = await fetchWithTimeout(new Request(request, { cache: 'no-cache' }), timeoutMs);
  if (response.status === 404) {
    const requestUrl = new URL(request.url);
    const scopePath = new URL(APP_BASE).pathname;
    const file = decodeURIComponent(requestUrl.pathname.startsWith(scopePath)
      ? requestUrl.pathname.slice(scopePath.length)
      : requestUrl.pathname.split('/').pop());
    const apiUrl = new URL('/api/geojson', self.location.origin);
    apiUrl.searchParams.set('file', file);
    response = await fetchWithTimeout(apiUrl, timeoutMs);
  }
  return response;
}

function getLegacyBoundaryRequest(request) {
  const file = decodeURIComponent(new URL(request.url).pathname.split('/').pop());
  return new Request(new URL(file, APP_BASE));
}

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    await Promise.all([
      ...SHELL_FILES.map(path => cacheLocalFile(SHELL_CACHE, path)),
      ...BOUNDARY_FILES.map(cacheBoundary),
      ...VENDOR_URLS.map(cacheVendor)
    ]);
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const cacheNames = await caches.keys();
    await Promise.all(cacheNames
      .filter(name => name.startsWith(CACHE_PREFIX) && !CACHE_NAMES.includes(name))
      .map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', event => {
  const data = event.data || {};
  const port = event.ports && event.ports[0];

  if (data.type === 'SKIP_WAITING') {
    self.skipWaiting();
    return;
  }

  if (data.type === 'GET_OFFLINE_STATS') {
    event.waitUntil((async () => {
      const [shellCache, dataCache, tileCache] = await Promise.all([
        caches.open(SHELL_CACHE),
        caches.open(DATA_CACHE),
        caches.open(TILE_CACHE)
      ]);
      const [shellKeys, dataKeys, tileKeys] = await Promise.all([
        shellCache.keys(),
        dataCache.keys(),
        tileCache.keys()
      ]);
      const payload = {
        shellCount: shellKeys.length,
        dataCount: dataKeys.length,
        tileCount: tileKeys.length
      };
      if (port) port.postMessage(payload);
    })());
    return;
  }

  if (data.type === 'CLEAR_TILE_CACHE') {
    event.waitUntil((async () => {
      await caches.delete(TILE_CACHE);
      if (port) port.postMessage({ ok: true, tileCount: 0 });
    })());
    return;
  }

  if (data.type === 'CACHE_TILE_URLS') {
    const urls = Array.isArray(data.urls) ? data.urls : [];
    event.waitUntil((async () => {
      const cache = await caches.open(TILE_CACHE);
      let cachedNew = 0;
      let alreadyCached = 0;
      let failed = 0;
      const batchSize = 6;

      for (let i = 0; i < urls.length; i += batchSize) {
        const batch = urls.slice(i, i + batchSize);
        await Promise.all(batch.map(async tileUrl => {
          try {
            const req = new Request(tileUrl, { mode: 'cors' });
            const existing = await cache.match(req, { ignoreVary: true }) || await cache.match(tileUrl);
            if (existing) {
              alreadyCached++;
              return;
            }
            let res;
            try {
              res = await fetchWithTimeout(new Request(tileUrl, { mode: 'cors' }), 6000);
            } catch (err) {
              res = await fetchWithTimeout(new Request(tileUrl, { mode: 'no-cors' }), 6000);
            }
            if (res && (res.ok || res.type === 'opaque')) {
              await cache.put(tileUrl, res);
              cachedNew++;
            } else {
              failed++;
            }
          } catch (err) {
            failed++;
          }
        }));
      }

      await trimTileCache(cache);
      const tileKeys = await cache.keys();
      if (port) {
        port.postMessage({
          ok: true,
          cachedNew,
          alreadyCached,
          failed,
          tileCount: tileKeys.length
        });
      }
    })());
  }
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // Never cache authentication endpoints or user datasheet paths
  if (
    url.origin === self.location.origin &&
    (url.pathname.startsWith('/api/auth/') || decodeURIComponent(url.pathname).toLowerCase().includes('user login datasheet'))
  ) {
    return;
  }

  // External origins: vendor libraries & basemap tiles
  if (url.origin !== self.location.origin) {
    if (VENDOR_URL_SET.has(url.href)) {
      event.respondWith((async () => {
        const cache = await caches.open(VENDOR_CACHE);
        const cached = await cache.match(request);
        if (cached) return cached;
        const response = await fetch(request);
        if (response.ok || response.type === 'opaque') await cache.put(request, response.clone());
        return response;
      })());
      return;
    }

    if (isBasemapTileUrl(url)) {
      event.respondWith((async () => {
        const cache = await caches.open(TILE_CACHE);
        const cached = await cache.match(request, { ignoreVary: true }) || await cache.match(url.href);
        if (cached) {
          event.waitUntil((async () => {
            try {
              const fresh = await fetchWithTimeout(request, 5000);
              if (fresh && (fresh.ok || fresh.type === 'opaque')) {
                await cache.put(url.href, fresh);
                await trimTileCache(cache);
              }
            } catch (e) { /* offline */ }
          })());
          return cached;
        }
        try {
          const response = await fetchWithTimeout(request, 6000);
          if (response && (response.ok || response.type === 'opaque')) {
            await cache.put(url.href, response.clone());
            await trimTileCache(cache);
          }
          return response;
        } catch (err) {
          return new Response('', { status: 504, statusText: 'Tile unavailable offline' });
        }
      })());
      return;
    }

    return;
  }

  // Navigation requests: network-first so deployed HTML updates are always picked up immediately
  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      const cache = await caches.open(SHELL_CACHE);
      const cached = await cache.match(INDEX_URL) || await cache.match(request, { ignoreSearch: true });
      try {
        const response = await fetchWithTimeout(new Request(request, { cache: 'no-cache' }), cached ? 3500 : 8000);
        if (response.ok) await cache.put(INDEX_URL, response.clone());
        return response;
      } catch (error) {
        if (cached) return cached;
        throw error;
      }
    })());
    return;
  }

  // GeoJSON layers (supports both direct static files and /api/geojson)
  if (url.pathname.toLowerCase().endsWith('.geojson') || url.pathname === '/api/geojson') {
    event.respondWith((async () => {
      const cache = await caches.open(DATA_CACHE);
      const legacyRequest = getLegacyBoundaryRequest(request);
      const legacyCached = await cache.match(legacyRequest);
      const cached = await cache.match(request) || legacyCached;
      try {
        const response = await fetchBoundary(request, cached ? 3000 : 12000);
        if (response.ok) {
          const cacheKey = legacyCached ? legacyRequest : request;
          await cache.put(cacheKey, response.clone());
          if (legacyCached && request.url !== legacyRequest.url) await cache.delete(request);
          return response;
        }
        if (cached) return cached;
        return response;
      } catch (error) {
        if (cached) return cached;
        throw error;
      }
    })());
    return;
  }

  // Same-origin shell assets (HTML, JS, CSS, manifest): network-first so versions never mismatch
  const isCodeOrManifest = /\.(html?|js|css|webmanifest)$/i.test(url.pathname);
  event.respondWith((async () => {
    const cache = await caches.open(SHELL_CACHE);
    const cached = await cache.match(request, { ignoreSearch: true });
    if (isCodeOrManifest) {
      try {
        const fresh = await fetchWithTimeout(new Request(request, { cache: 'no-cache' }), cached ? 3500 : 8000);
        if (fresh && fresh.ok) await cache.put(request, fresh.clone());
        return fresh;
      } catch (err) {
        if (cached) return cached;
        throw err;
      }
    }
    if (cached) return cached;
    const response = await fetch(request);
    if (response.ok) await cache.put(request, response.clone());
    return response;
  })());
});
