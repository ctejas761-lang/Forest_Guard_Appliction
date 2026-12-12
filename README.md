# Central Chanda Forest Map

## Project layout

- `index_2.html` - page markup
- `css/style.css` - page styles
- `js/app.js` - map, live GPS accuracy report, and interface behavior
- `js/auth.js` - online and offline Forest Guard login/registration
- `js/pwa.js` - service worker registration and mobile install prompt
- `js/legacy-app.js` - preserved, unused earlier script
- `python/server.py` - Python HTTP server and GeoJSON API
- `data/boundaries/` - boundary GeoJSON files and QGIS metadata
- `assets/images/` - logos and PWA icons
- `service-worker.js` and `manifest.webmanifest` - offline/PWA setup

## Run locally

From the project root, run `python server.py` and open `http://localhost:3000/`.
For phone installation, deploy the site over HTTPS. The first online load caches
the boundary data; basemap tiles still require an internet connection.
