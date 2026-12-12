# Central Chanda Forest Map

## Project layout

- `index.html` - page markup
- `css/style.css` - page styles
- `js/app.js` - map, live GPS accuracy report, and interface behavior
- `js/auth.js` - authorized mobile number + OTP login (online & offline session)
- `js/pwa.js` - service worker registration and install-first mobile prompt
- `api/` - Vercel serverless functions for datasheet mobile OTP auth and GeoJSON
- `vercel.json` - Vercel routing, datasheet protection, and cache headers
- `User login datasheet/` - authorized mobile number sheet(s) (`.csv`, `.xlsx`, or `.json`) synced to `data/users_auth.db`
- `js/legacy-app.js` - preserved, unused earlier script
- `python/server.py` - Python HTTP server and GeoJSON API
- `data/boundaries/` - boundary GeoJSON files and QGIS metadata
- `assets/images/` - logos and PWA icons
- `service-worker.js` and `manifest.webmanifest` - offline/PWA setup

## Run locally

From the project root, run `python server.py` and open `http://localhost:3000/`.
For phone installation, deploy the site over HTTPS. The first online load caches
the boundary data; basemap tiles still require an internet connection.
