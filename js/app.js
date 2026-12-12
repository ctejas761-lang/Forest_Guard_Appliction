
/* ===============================
   TOAST NOTIFICATION SYSTEM
   =============================== */
function showToast(message, type = 'info', duration = 3000) {
  var container = document.getElementById('toastContainer');
  var toast = document.createElement('div');
  toast.className = 'toast ' + type;
  var icons = { info: 'fa-circle-info', success: 'fa-circle-check', error: 'fa-circle-exclamation' };
  toast.innerHTML = '<i class="fa-solid ' + (icons[type] || icons.info) + '"></i> ' + message;
  container.appendChild(toast);
  setTimeout(function() {
    toast.style.opacity = '0';
    toast.style.transform = 'translateY(-10px)';
    setTimeout(function() { toast.remove(); }, 300);
  }, duration);
}

/* ===============================
   LOADING OVERLAY
   =============================== */
function showLoading() {
  document.getElementById('loadingOverlay').classList.add('active');
}

function hideLoading() {
  document.getElementById('loadingOverlay').classList.remove('active');
}

/* ===============================
   SIDEBAR TOGGLE
   =============================== */
var sidebar = document.getElementById('sidebar');
var sidebarToggle = document.getElementById('sidebarToggle');
var sidebarClose = document.getElementById('sidebarClose');

function setSidebarCollapsed(isCollapsed) {
  sidebar.classList.toggle('collapsed', isCollapsed);
  sidebarToggle.setAttribute('aria-expanded', String(!isCollapsed));
}

function toggleSidebar() {
  setSidebarCollapsed(!sidebar.classList.contains('collapsed'));
}

var mobileLayoutQuery = window.matchMedia('(max-width: 768px), (max-width: 900px) and (max-height: 500px)');
setSidebarCollapsed(mobileLayoutQuery.matches);
mobileLayoutQuery.addEventListener('change', function(event) {
  setSidebarCollapsed(event.matches);
});

sidebarToggle.addEventListener('click', toggleSidebar);
sidebarClose.addEventListener('click', function() {
  setSidebarCollapsed(true);
});

/* ===============================
   ACCORDION SECTIONS
   =============================== */
document.querySelectorAll('.layer-section-header').forEach(function(header) {
  header.addEventListener('click', function() {
    var section = this.parentElement;
    var isOpen = section.classList.contains('open');

    // Close all sections
    document.querySelectorAll('.layer-section').forEach(function(s) {
      s.classList.remove('open');
      s.querySelector('.layer-section-header').setAttribute('aria-expanded', 'false');
    });

    // Open clicked section if it was closed
    if (!isOpen) {
      section.classList.add('open');
      this.setAttribute('aria-expanded', 'true');
    }
  });

  // Keyboard support
  header.addEventListener('keydown', function(e) {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      this.click();
    }
  });
});

/* ===============================
   SEARCH FUNCTIONALITY
   =============================== */
var searchData = [
  { name: 'Google Hybrid (Basemap)', type: 'basemap', action: function() { document.querySelector('input[name="basemap"][value="googleHybrid"]').checked = true; document.querySelector('input[name="basemap"][value="googleHybrid"]').dispatchEvent(new Event('change')); } },
  { name: 'Google Streets (Basemap)', type: 'basemap', action: function() { document.querySelector('input[name="basemap"][value="googleStreets"]').checked = true; document.querySelector('input[name="basemap"][value="googleStreets"]').dispatchEvent(new Event('change')); } },
  { name: 'Satellite Esri (Basemap)', type: 'basemap', action: function() { document.querySelector('input[name="basemap"][value="satellite"]').checked = true; document.querySelector('input[name="basemap"][value="satellite"]').dispatchEvent(new Event('change')); } },
  { name: 'OpenStreetMap (Basemap)', type: 'basemap', action: function() { document.querySelector('input[name="basemap"][value="osm"]').checked = true; document.querySelector('input[name="basemap"][value="osm"]').dispatchEvent(new Event('change')); } },
  { name: 'Dark Map (Basemap)', type: 'basemap', action: function() { document.querySelector('input[name="basemap"][value="dark"]').checked = true; document.querySelector('input[name="basemap"][value="dark"]').dispatchEvent(new Event('change')); } },
  { name: 'Division Boundary', type: 'boundary', action: function() { toggleLayer(divisionLayer, true); document.getElementById('chkDivision').checked = true; } },
  { name: 'Range Boundary', type: 'boundary', action: function() { toggleLayer(rangeLayer, true); document.getElementById('chkRange').checked = true; } },
  { name: 'Round Boundary', type: 'boundary', action: function() { toggleLayer(roundLayer, true); document.getElementById('chkRound').checked = true; } },
  { name: 'Beat Boundary', type: 'boundary', action: function() { toggleLayer(beatLayer, true); document.getElementById('chkBeat').checked = true; } },
  { name: 'Compartment Boundary', type: 'boundary', action: function() { toggleLayer(compartmentLayer, true); document.getElementById('chkCompartment').checked = true; } },
  { name: 'Central Chanda Village Boundary', type: 'boundary', action: function() { document.getElementById('chkCentralChandaVillage').checked = true; toggleLazyLayer('chkCentralChandaVillage', true); } }
];

/* ===============================
   PANEL TOGGLE LOGIC
   =============================== */
function toggleUIPanel(panelId, isChecked) {
  /* Only toggle the measurePanel - dropdown panels are now inside
     accordion sections and their visibility is handled by the accordion */
  var el = document.getElementById(panelId);
  if (!el) return;

  if (isChecked) {
    el.style.display = 'block';
  } else {
    el.style.display = 'none';
    if (panelId === 'measurePanel' && typeof stopMeasure === 'function') stopMeasure();
  }
}

/* ===============================
   MAP INITIALIZATION
   =============================== */
var savedMapView = null;
var mapViewStorageKey = 'cc_map_view_v1';
try {
  var savedMapViewRaw = sessionStorage.getItem(mapViewStorageKey);
  if (savedMapViewRaw) {
    var parsedMapView = JSON.parse(savedMapViewRaw);
    if (parsedMapView && Number.isFinite(parsedMapView.lat) && Number.isFinite(parsedMapView.lng) &&
        Number.isFinite(parsedMapView.zoom) && parsedMapView.lat >= -90 && parsedMapView.lat <= 90 &&
        parsedMapView.lng >= -180 && parsedMapView.lng <= 180) {
      savedMapView = parsedMapView;
    }
  }
} catch (e) { /* use the default map view */ }

var map = L.map('map', {
  zoomControl: false,
  attributionControl: true,
  maxZoom: navigator.onLine ? 20 : 16
}).setView(
  savedMapView ? [savedMapView.lat, savedMapView.lng] : [19.732932, 79.399750],
  navigator.onLine && savedMapView ? savedMapView.zoom : (!navigator.onLine ? 16 : 10)
);

map.on('moveend', function() {
  try {
    var center = map.getCenter();
    sessionStorage.setItem(mapViewStorageKey, JSON.stringify({
      lat: center.lat,
      lng: center.lng,
      zoom: map.getZoom()
    }));
  } catch (e) { /* map view persistence is optional */ }
});

var liveLocationWatchId = null;
var liveLocationRefineWatchId = null;
var liveLocationRefineTimer = null;
var liveLocationMarker = null;
var liveLocationAccuracyCircle = null;
var liveLocationErrorShown = false;
var liveLocationFirstFix = false;
var liveLocationLastPosition = null;
var liveLocationBestPosition = null;
var liveLocationHistory = [];
var liveLocationStats = { samples: 0, accepted: 0, filteredOutliers: 0 };
var liveLocationAgeTimer = null;

var userLocationControl = L.control({ position: 'topright' });
userLocationControl.onAdd = function() {
  var container = L.DomUtil.create('div', 'user-location-control');
  container.innerHTML =
    '<div class="user-location-control-panel">' +
      '<button type="button" id="showMyLocationBtn" aria-label="Show my current location" title="Show my current location">' +
        '<i class="fa-solid fa-location-crosshairs" aria-hidden="true"></i>' +
      '</button>' +
      '<button type="button" id="toggleLiveLocationBtn" aria-label="Start live location" aria-pressed="false" title="Start live location updates">' +
        '<i class="fa-solid fa-satellite-dish" aria-hidden="true"></i>' +
      '</button>' +
      '<button type="button" id="toggleAccuracyReportBtn" aria-label="Live location accuracy report" aria-pressed="false" title="Open GPS Accuracy Report">' +
        '<i class="fa-solid fa-bullseye" aria-hidden="true"></i>' +
      '</button>' +
    '</div>' +
    '<div id="liveAccuracyPill" class="live-accuracy-pill" style="display:none;" role="button" tabindex="0" title="Tap to open accuracy report"></div>';

  L.DomEvent.disableClickPropagation(container);
  L.DomEvent.disableScrollPropagation(container);
  container.querySelector('#showMyLocationBtn').addEventListener('click', showMyCurrentLocation);
  container.querySelector('#toggleLiveLocationBtn').addEventListener('click', toggleLiveLocation);
  container.querySelector('#toggleAccuracyReportBtn').addEventListener('click', toggleAccuracyReportPanel);
  container.querySelector('#liveAccuracyPill').addEventListener('click', function() { openAccuracyReportPanel(); });
  return container;
};
userLocationControl.addTo(map);

function alignUserLocationControl() {
  var control = userLocationControl.getContainer();
  var northIndicator = document.querySelector('.north-indicator');
  if (!control || !northIndicator) return;

  control.style.transform = 'none';
  var controlBounds = control.getBoundingClientRect();
  var northBounds = northIndicator.getBoundingClientRect();
  var offsetX = northBounds.left - controlBounds.width - 8 - controlBounds.left;
  var offsetY = northBounds.top - controlBounds.top;
  control.style.transform = 'translate(' + offsetX + 'px, ' + offsetY + 'px)';
}

requestAnimationFrame(alignUserLocationControl);
window.addEventListener('resize', alignUserLocationControl);

function getLocationErrorMessage(error) {
  if (error.code === 1) return 'Location permission was denied. Allow location access in your browser settings to use this feature.';
  if (error.code === 2) return 'Your device could not determine a location. Check GPS/location settings and try again.';
  if (error.code === 3) return 'Location request timed out. Move to open sky and try again.';
  return 'Unable to get your location.';
}

function requestBrowserLocation(onSuccess) {
  if (!window.isSecureContext || !navigator.geolocation) {
    showToast('Location requires a supported browser and a secure connection (HTTPS or localhost).', 'error', 4500);
    return;
  }
  onSuccess();
}

function getAccuracyGrade(accuracy) {
  if (typeof accuracy !== 'number' || isNaN(accuracy)) {
    return { label: 'Unknown', color: '#607d8b', className: 'grade-fair', advice: 'Accuracy value unavailable from device.' };
  }
  if (accuracy <= 10) {
    return { label: 'Excellent', color: '#27ae60', className: 'grade-excellent', advice: 'High-precision GPS lock suitable for boundary & compartment checks.' };
  }
  if (accuracy <= 25) {
    return { label: 'Good', color: '#1976d2', className: 'grade-good', advice: 'Reliable field GPS fix.' };
  }
  if (accuracy <= 60) {
    return { label: 'Fair', color: '#f39c12', className: 'grade-fair', advice: 'Moderate accuracy. Hold steady in open sky to improve lock.' };
  }
  return { label: 'Low', color: '#e74c3c', className: 'grade-low', advice: 'Coarse signal (network/canopy interference). Tap Refine Fix in open sky.' };
}

function isPointInRing(lat, lng, ring) {
  var inside = false;
  for (var i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    var xi = ring[i][0], yi = ring[i][1];
    var xj = ring[j][0], yj = ring[j][1];
    var intersect = ((yi > lat) !== (yj > lat)) && (lng < (xj - xi) * (lat - yi) / ((yj - yi) || 1e-12) + xi);
    if (intersect) inside = !inside;
  }
  return inside;
}

function isPointInGeoJSONGeometry(lat, lng, geometry) {
  if (!geometry) return false;
  if (geometry.type === 'Polygon') {
    var rings = geometry.coordinates || [];
    if (!rings.length || !isPointInRing(lat, lng, rings[0])) return false;
    for (var h = 1; h < rings.length; h++) {
      if (isPointInRing(lat, lng, rings[h])) return false;
    }
    return true;
  }
  if (geometry.type === 'MultiPolygon') {
    var polys = geometry.coordinates || [];
    for (var p = 0; p < polys.length; p++) {
      var polyRings = polys[p] || [];
      if (polyRings.length && isPointInRing(lat, lng, polyRings[0])) {
        var inHole = false;
        for (var k = 1; k < polyRings.length; k++) {
          if (isPointInRing(lat, lng, polyRings[k])) { inHole = true; break; }
        }
        if (!inHole) return true;
      }
    }
  }
  return false;
}

function findFeatureMatchInLayerGroup(layerGroup, lat, lng, propNames) {
  if (!layerGroup || typeof layerGroup.eachLayer !== 'function') return null;
  var found = null;
  var pt = L.latLng(lat, lng);

  function inspectLayer(layer) {
    if (found) return;
    if (layer.feature && layer.feature.geometry) {
      if (typeof layer.getBounds === 'function') {
        var b = layer.getBounds();
        if (b && b.isValid && b.isValid() && !b.contains(pt)) return;
      }
      if (isPointInGeoJSONGeometry(lat, lng, layer.feature.geometry)) {
        var props = layer.feature.properties || {};
        for (var i = 0; i < propNames.length; i++) {
          var val = props[propNames[i]];
          if (val !== undefined && val !== null && String(val).trim() !== '') {
            found = String(val).trim();
            return;
          }
        }
        found = 'Matched';
      }
      return;
    }
    if (typeof layer.eachLayer === 'function') {
      layer.eachLayer(inspectLayer);
    }
  }

  layerGroup.eachLayer(inspectLayer);
  return found;
}

function detectForestLocation(lat, lng) {
  return {
    division: findFeatureMatchInLayerGroup(divisionLayer, lat, lng, ['Division_N', 'Division', 'NAME']),
    range: findFeatureMatchInLayerGroup(rangeLayer, lat, lng, ['Range_Name', 'Range', 'NAME']),
    round: findFeatureMatchInLayerGroup(roundLayer, lat, lng, ['Round_Name', 'Round', 'NAME']),
    beat: findFeatureMatchInLayerGroup(beatLayer, lat, lng, ['Beat_Name', 'Beat', 'NAME']),
    compartment: findFeatureMatchInLayerGroup(compartmentLayer, lat, lng, ['Old_ComptN', 'Compt_No', 'COMPT_NO', 'Name']),
    village: findFeatureMatchInLayerGroup(centralChandaVillageLayer, lat, lng, ['Name', 'Village_Na', 'VILLAGE'])
  };
}

function computePositionJitterMeters() {
  if (liveLocationHistory.length < 2) return null;
  var total = 0;
  for (var i = 1; i < liveLocationHistory.length; i++) {
    var prev = liveLocationHistory[i - 1];
    var curr = liveLocationHistory[i];
    total += L.latLng(prev.lat, prev.lng).distanceTo(L.latLng(curr.lat, curr.lng));
  }
  return total / (liveLocationHistory.length - 1);
}

function formatAgeSeconds(ts) {
  if (!ts) return '—';
  var sec = Math.max(0, Math.round((Date.now() - ts) / 1000));
  if (sec < 3) return 'Just now';
  if (sec < 60) return sec + 's ago';
  var mins = Math.floor(sec / 60);
  return mins + 'm ' + (sec % 60) + 's ago';
}

function buildLocationReportText(snapshot) {
  var c = snapshot.coords;
  var grade = getAccuracyGrade(c.accuracy);
  var boundary = detectForestLocation(c.latitude, c.longitude);
  var user = window.chandaAuth && window.chandaAuth.getCurrentUser ? window.chandaAuth.getCurrentUser() : null;
  var lines = [
    'CENTRAL CHANDA FOREST - LIVE GPS ACCURACY REPORT',
    '================================================',
    'Time: ' + new Date(snapshot.timestamp || Date.now()).toLocaleString(),
    'Network Mode: ' + (navigator.onLine ? 'Online' : 'Offline'),
    'Guard: ' + (user ? ((user.fullName || user.username) + ' (' + user.username + ')') : 'Guest'),
    'Coordinates (DD): ' + c.latitude.toFixed(6) + ', ' + c.longitude.toFixed(6),
    'Coordinates (DMS): ' + toDMS(c.latitude, true) + '  ' + toDMS(c.longitude, false),
    'Accuracy: ±' + (typeof c.accuracy === 'number' ? c.accuracy.toFixed(1) + ' m' : 'N/A') + ' (' + grade.label + ')',
    'Best Session Accuracy: ' + (liveLocationBestPosition ? '±' + liveLocationBestPosition.coords.accuracy.toFixed(1) + ' m' : 'N/A'),
    'Altitude: ' + (typeof c.altitude === 'number' ? c.altitude.toFixed(1) + ' m' : 'N/A'),
    'Speed: ' + (typeof c.speed === 'number' && !isNaN(c.speed) ? (c.speed * 3.6).toFixed(1) + ' km/h' : '0.0 km/h'),
    'Division: ' + (boundary.division || 'Outside / Not loaded'),
    'Range: ' + (boundary.range || 'Outside / Not loaded'),
    'Round: ' + (boundary.round || 'Outside / Not loaded'),
    'Beat: ' + (boundary.beat || 'Outside / Not loaded'),
    'Compartment: ' + (boundary.compartment || 'Outside / Not loaded')
  ];
  if (boundary.village) lines.push('Village: ' + boundary.village);
  lines.push('Samples: ' + liveLocationStats.accepted + ' accepted / ' + liveLocationStats.samples + ' total (' + liveLocationStats.filteredOutliers + ' coarse filtered)');
  return lines.join('\n');
}

function updateAccuracyReportPanel(snapshot) {
  var pos = snapshot || liveLocationLastPosition;
  var pill = document.getElementById('liveAccuracyPill');
  var panel = document.getElementById('locationReportPanel');
  if (!pos) return;

  var c = pos.coords;
  var acc = typeof c.accuracy === 'number' ? c.accuracy : null;
  var grade = getAccuracyGrade(acc);
  var boundary = detectForestLocation(c.latitude, c.longitude);
  var jitter = computePositionJitterMeters();

  if (pill) {
    pill.style.display = 'inline-flex';
    pill.className = 'live-accuracy-pill ' + grade.className;
    pill.innerHTML = '<span class="acc-dot"></span> GPS ' + (acc !== null ? '±' + Math.round(acc) + 'm' : 'Active') + ' &bull; ' + grade.label;
    requestAnimationFrame(alignUserLocationControl);
  }

  if (!panel) return;

  var gradeBadge = document.getElementById('repGradeBadge');
  if (gradeBadge) {
    gradeBadge.textContent = grade.label;
    gradeBadge.className = 'report-grade-badge ' + grade.className;
  }

  var setText = function(id, text) {
    var el = document.getElementById(id);
    if (el) el.textContent = text;
  };

  setText('repAccuracyValue', acc !== null ? '±' + acc.toFixed(1) + ' m' : '—');
  setText('repBestAccuracy', liveLocationBestPosition ? '±' + liveLocationBestPosition.coords.accuracy.toFixed(1) + ' m' : '—');
  setText('repStability', jitter !== null ? '±' + jitter.toFixed(1) + ' m avg drift' : 'Single fix');
  setText('repSamples', liveLocationStats.accepted + ' / ' + liveLocationStats.samples + (liveLocationStats.filteredOutliers ? ' (' + liveLocationStats.filteredOutliers + ' filtered)' : ''));
  setText('repLatDD', c.latitude.toFixed(6) + '°');
  setText('repLngDD', c.longitude.toFixed(6) + '°');
  setText('repDMS', toDMS(c.latitude, true) + '  ' + toDMS(c.longitude, false));
  setText('repAltitude', typeof c.altitude === 'number' ? c.altitude.toFixed(1) + ' m' + (typeof c.altitudeAccuracy === 'number' ? ' (±' + Math.round(c.altitudeAccuracy) + 'm)' : '') : '—');
  setText('repSpeed', typeof c.speed === 'number' && !isNaN(c.speed) ? (c.speed * 3.6).toFixed(1) + ' km/h' : '0.0 km/h');
  setText('repHeading', typeof c.heading === 'number' && !isNaN(c.heading) ? Math.round(c.heading) + '° ' + bearingToDirection(c.heading) : '—');
  setText('repTimestamp', new Date(pos.timestamp || Date.now()).toLocaleTimeString() + ' (' + formatAgeSeconds(pos.timestamp) + ')');
  setText('repAdvice', grade.advice);

  setText('repDivision', boundary.division || '—');
  setText('repRange', boundary.range || '—');
  setText('repRound', boundary.round || '—');
  setText('repBeat', boundary.beat || '—');
  setText('repCompartment', boundary.compartment || '—');
}

function openAccuracyReportPanel() {
  var panel = document.getElementById('locationReportPanel');
  var btn = document.getElementById('toggleAccuracyReportBtn');
  if (!panel) return;
  panel.style.display = 'block';
  if (btn) {
    btn.classList.add('is-active');
    btn.setAttribute('aria-pressed', 'true');
  }
  updateAccuracyReportPanel();
  if (!liveLocationAgeTimer) {
    liveLocationAgeTimer = setInterval(function() {
      var p = document.getElementById('locationReportPanel');
      if (p && p.style.display !== 'none' && liveLocationLastPosition) {
        var el = document.getElementById('repTimestamp');
        if (el) {
          el.textContent = new Date(liveLocationLastPosition.timestamp || Date.now()).toLocaleTimeString() + ' (' + formatAgeSeconds(liveLocationLastPosition.timestamp) + ')';
        }
      }
    }, 1000);
  }
}

function closeAccuracyReportPanel() {
  var panel = document.getElementById('locationReportPanel');
  var btn = document.getElementById('toggleAccuracyReportBtn');
  if (panel) panel.style.display = 'none';
  if (btn) {
    btn.classList.remove('is-active');
    btn.setAttribute('aria-pressed', 'false');
  }
}

function toggleAccuracyReportPanel() {
  var panel = document.getElementById('locationReportPanel');
  if (!panel) return;
  if (panel.style.display === 'none' || !panel.style.display) {
    openAccuracyReportPanel();
    if (!liveLocationLastPosition) showMyCurrentLocation();
  } else {
    closeAccuracyReportPanel();
  }
}

function snapshotPosition(position) {
  return {
    timestamp: position.timestamp || Date.now(),
    coords: {
      latitude: position.coords.latitude,
      longitude: position.coords.longitude,
      accuracy: position.coords.accuracy,
      altitude: position.coords.altitude,
      altitudeAccuracy: position.coords.altitudeAccuracy,
      heading: position.coords.heading,
      speed: position.coords.speed
    }
  };
}

function updateLiveLocation(position, shouldCenter, allowOutlierFilter) {
  var snap = snapshotPosition(position);
  var acc = typeof snap.coords.accuracy === 'number' ? snap.coords.accuracy : 999;
  liveLocationStats.samples++;

  // Filter out sudden coarse network jumps when we recently had a tight GPS lock
  if (allowOutlierFilter && liveLocationLastPosition) {
    var prevAcc = liveLocationLastPosition.coords.accuracy;
    var ageMs = snap.timestamp - liveLocationLastPosition.timestamp;
    if (typeof prevAcc === 'number' && prevAcc <= 25 && ageMs < 20000 && acc > 100 && acc > prevAcc * 3.5) {
      liveLocationStats.filteredOutliers++;
      updateAccuracyReportPanel(liveLocationLastPosition);
      return false;
    }
  }

  liveLocationStats.accepted++;
  liveLocationLastPosition = snap;
  if (!liveLocationBestPosition || acc < liveLocationBestPosition.coords.accuracy) {
    liveLocationBestPosition = snap;
  }
  liveLocationHistory.push({ lat: snap.coords.latitude, lng: snap.coords.longitude, acc: acc, ts: snap.timestamp });
  if (liveLocationHistory.length > 10) liveLocationHistory.shift();

  var lat = snap.coords.latitude;
  var lng = snap.coords.longitude;
  var latlng = L.latLng(lat, lng);
  var grade = getAccuracyGrade(acc);
  var boundary = detectForestLocation(lat, lng);

  var popupHtml =
    '<div class="attr-box">' +
      '<b>Live GPS Location</b><br>' +
      '<span>Coords: ' + lat.toFixed(6) + ', ' + lng.toFixed(6) + '</span><br>' +
      '<span>Accuracy: <b>±' + acc.toFixed(1) + ' m</b> (' + grade.label + ')</span>' +
      (boundary.beat ? '<br><span>Beat: ' + boundary.beat + '</span>' : '') +
      (boundary.compartment ? '<br><span>Compt: ' + boundary.compartment + '</span>' : '') +
      '<div style="margin-top:6px;"><button type="button" onclick="openAccuracyReportPanel()" style="padding:4px 8px;border:none;border-radius:4px;background:#1a5e35;color:#fff;font-size:11px;cursor:pointer;">Full Accuracy Report</button></div>' +
    '</div>';

  if (!liveLocationAccuracyCircle) {
    liveLocationAccuracyCircle = L.circle(latlng, {
      radius: Math.max(acc, 2),
      color: grade.color,
      weight: 1.5,
      opacity: 0.75,
      fillColor: grade.color,
      fillOpacity: 0.14,
      interactive: false
    }).addTo(map);
  } else {
    liveLocationAccuracyCircle.setLatLng(latlng);
    liveLocationAccuracyCircle.setRadius(Math.max(acc, 2));
    liveLocationAccuracyCircle.setStyle({ color: grade.color, fillColor: grade.color });
  }

  if (!liveLocationMarker) {
    liveLocationMarker = L.circleMarker(latlng, {
      radius: 7,
      color: '#ffffff',
      weight: 2.5,
      fillColor: grade.color,
      fillOpacity: 1
    }).addTo(map);
    liveLocationMarker.bindPopup(popupHtml);
  } else {
    liveLocationMarker.setLatLng(latlng);
    liveLocationMarker.setStyle({ fillColor: grade.color });
    liveLocationMarker.setPopupContent(popupHtml);
  }

  updateAccuracyReportPanel(snap);
  if (shouldCenter) map.setView(latlng, Math.max(map.getZoom(), 16));
  return true;
}

function showMyCurrentLocation() {
  requestBrowserLocation(function() {
    var button = document.getElementById('showMyLocationBtn');
    if (button) button.disabled = true;
    navigator.geolocation.getCurrentPosition(function(position) {
      if (button) button.disabled = false;
      updateLiveLocation(position, true, false);
      openAccuracyReportPanel();
      var acc = typeof position.coords.accuracy === 'number' ? ' (±' + Math.round(position.coords.accuracy) + 'm)' : '';
      showToast('Location updated' + acc, 'success');
    }, function(error) {
      if (button) button.disabled = false;
      showToast(getLocationErrorMessage(error), 'error', 4500);
    }, {
      enableHighAccuracy: true,
      timeout: 20000,
      maximumAge: 0
    });
  });
}

function stopRefineBurst() {
  if (liveLocationRefineWatchId !== null) {
    navigator.geolocation.clearWatch(liveLocationRefineWatchId);
    liveLocationRefineWatchId = null;
  }
  if (liveLocationRefineTimer) {
    clearTimeout(liveLocationRefineTimer);
    liveLocationRefineTimer = null;
  }
  var btn = document.getElementById('repRefineBtn');
  if (btn) {
    btn.disabled = false;
    btn.innerHTML = '<i class="fa-solid fa-crosshairs"></i> Refine Fix';
  }
}

function refineGpsFix() {
  requestBrowserLocation(function() {
    stopRefineBurst();
    var btn = document.getElementById('repRefineBtn');
    if (btn) {
      btn.disabled = true;
      btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Refining...';
    }
    var bestSample = null;
    liveLocationRefineWatchId = navigator.geolocation.watchPosition(function(position) {
      if (!bestSample || position.coords.accuracy < bestSample.coords.accuracy) {
        bestSample = position;
        updateLiveLocation(position, true, false);
      } else {
        liveLocationStats.samples++;
        updateAccuracyReportPanel();
      }
      if (position.coords.accuracy <= 6) {
        stopRefineBurst();
        showToast('High-accuracy lock achieved (±' + position.coords.accuracy.toFixed(1) + 'm)!', 'success', 3000);
      }
    }, function(error) {
      stopRefineBurst();
      showToast(getLocationErrorMessage(error), 'error', 4000);
    }, {
      enableHighAccuracy: true,
      timeout: 15000,
      maximumAge: 0
    });

    liveLocationRefineTimer = setTimeout(function() {
      stopRefineBurst();
      if (bestSample) {
        showToast('Refined fix: ±' + bestSample.coords.accuracy.toFixed(1) + ' m', 'success', 3000);
      }
    }, 8000);
  });
}

function setLiveLocationButtonState(isTracking) {
  var button = document.getElementById('toggleLiveLocationBtn');
  if (!button) return;
  button.classList.toggle('is-tracking', isTracking);
  button.setAttribute('aria-pressed', String(isTracking));
  button.setAttribute('aria-label', isTracking ? 'Stop live location' : 'Start live location');
  button.title = isTracking ? 'Stop live location updates' : 'Start live location updates';
  button.innerHTML = isTracking
    ? '<i class="fa-solid fa-stop" aria-hidden="true"></i>'
    : '<i class="fa-solid fa-satellite-dish" aria-hidden="true"></i>';
}

function stopLiveLocation() {
  if (liveLocationWatchId !== null) {
    navigator.geolocation.clearWatch(liveLocationWatchId);
    liveLocationWatchId = null;
  }
  stopRefineBurst();
  liveLocationFirstFix = false;
  setLiveLocationButtonState(false);
}
window.addEventListener('pagehide', stopLiveLocation);

function toggleLiveLocation() {
  if (liveLocationWatchId !== null) {
    stopLiveLocation();
    showToast('Live location stopped. Your last location remains visible on the map.', 'info');
    return;
  }

  requestBrowserLocation(function() {
    liveLocationFirstFix = true;
    liveLocationErrorShown = false;
    liveLocationStats = { samples: 0, accepted: 0, filteredOutliers: 0 };
    liveLocationHistory = [];
    liveLocationBestPosition = null;
    setLiveLocationButtonState(true);
    openAccuracyReportPanel();

    liveLocationWatchId = navigator.geolocation.watchPosition(function(position) {
      var shouldCenter = liveLocationFirstFix;
      liveLocationFirstFix = false;
      liveLocationErrorShown = false;
      updateLiveLocation(position, shouldCenter, true);
    }, function(error) {
      if (!liveLocationErrorShown) {
        showToast(getLocationErrorMessage(error), 'error', 4500);
        liveLocationErrorShown = true;
      }
      if (error.code === 1) stopLiveLocation();
    }, {
      enableHighAccuracy: true,
      timeout: 20000,
      maximumAge: 0
    });
    showToast('Live GPS tracking started with accuracy reporting.', 'info');
  });
}

function copyLocationReport() {
  var pos = liveLocationLastPosition;
  if (!pos) {
    showToast('Get a GPS fix first before copying report.', 'error');
    return;
  }
  var report = buildLocationReportText(pos);
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(report).then(function() {
      showToast('Accuracy report copied to clipboard!', 'success');
    }).catch(function() {
      window.prompt('Copy GPS Accuracy Report:', report);
    });
  } else {
    window.prompt('Copy GPS Accuracy Report:', report);
  }
}

function shareOrExportLocationReport() {
  var pos = liveLocationLastPosition;
  if (!pos) {
    showToast('Get a GPS fix first before sharing report.', 'error');
    return;
  }
  var report = buildLocationReportText(pos);
  if (navigator.share) {
    navigator.share({
      title: 'Central Chanda GPS Accuracy Report',
      text: report
    }).catch(function() { /* cancelled */ });
    return;
  }
  var blob = new Blob([report], { type: 'text/plain;charset=utf-8' });
  var url = URL.createObjectURL(blob);
  var link = document.createElement('a');
  link.href = url;
  link.download = 'gps_accuracy_report_' + Date.now() + '.txt';
  link.click();
  URL.revokeObjectURL(url);
  showToast('Accuracy report downloaded!', 'success');
}

function saveLocationCheckpoint() {
  var pos = liveLocationLastPosition;
  if (!pos) {
    showToast('Get a GPS fix first to save checkpoint.', 'error');
    return;
  }
  var c = pos.coords;
  var boundary = detectForestLocation(c.latitude, c.longitude);
  var user = window.chandaAuth && window.chandaAuth.getCurrentUser ? window.chandaAuth.getCurrentUser() : null;
  var entry = {
    id: Date.now(),
    lat: c.latitude,
    lng: c.longitude,
    accuracy: c.accuracy,
    beat: boundary.beat || '',
    compartment: boundary.compartment || '',
    range: boundary.range || '',
    guard: user ? user.username : 'guest',
    timestamp: pos.timestamp || Date.now()
  };

  try {
    var list = JSON.parse(localStorage.getItem('cc_saved_checkpoints_v1') || '[]');
    list.unshift(entry);
    if (list.length > 50) list = list.slice(0, 50);
    localStorage.setItem('cc_saved_checkpoints_v1', JSON.stringify(list));
  } catch (e) { /* ignore */ }

  L.circleMarker([c.latitude, c.longitude], {
    radius: 5,
    color: '#1a5e35',
    weight: 2,
    fillColor: '#f0a500',
    fillOpacity: 1
  }).addTo(measureLayer).bindPopup(
    '<b>Saved Checkpoint</b><br>' +
    c.latitude.toFixed(6) + ', ' + c.longitude.toFixed(6) +
    '<br>Accuracy: ±' + Math.round(c.accuracy || 0) + ' m' +
    (entry.beat ? '<br>Beat: ' + entry.beat : '')
  );

  showToast('Checkpoint saved offline (' + (entry.beat || 'GPS ±' + Math.round(c.accuracy || 0) + 'm') + ')', 'success');
}

/* ===============================
   ZOOM CONTROL (right side)
   =============================== */
/* Zoom control removed - use scroll wheel, pinch, or floating buttons instead */

/* ===============================
   SCALE BAR
   =============================== */
L.control.scale({
  position: 'bottomleft',
  imperial: false,
  maxWidth: 200
}).addTo(map);

/* ===============================
   BASEMAPS
   =============================== */
var osmMap = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
  attribution: '&copy; OpenStreetMap contributors',
  maxZoom: 19,
  crossOrigin: 'anonymous'
});

var darkMap = L.tileLayer(
  'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png',
  { attribution: '&copy; CARTO', maxZoom: 19, crossOrigin: 'anonymous' }
);

var satelliteMap = L.tileLayer(
  'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
  { attribution: '&copy; Esri', maxZoom: 19, crossOrigin: 'anonymous' }
);

var googleStreets = L.tileLayer('https://{s}.google.com/vt/lyrs=m&x={x}&y={y}&z={z}', {
  maxZoom: 20,
  subdomains: ['mt0', 'mt1', 'mt2', 'mt3'],
  crossOrigin: 'anonymous'
});

var googleHybrid = L.tileLayer('https://{s}.google.com/vt/lyrs=s,h&x={x}&y={y}&z={z}', {
  maxZoom: 20,
  subdomains: ['mt0', 'mt1', 'mt2', 'mt3'],
  crossOrigin: 'anonymous'
}).addTo(map);

/* Helper: DMS conversion (used by point info popup) */
function toDMS(deg, isLat) {
  var dir = isLat ? (deg >= 0 ? 'N' : 'S') : (deg >= 0 ? 'E' : 'W');
  deg = Math.abs(deg);
  var d = Math.floor(deg);
  var m = Math.floor((deg - d) * 60);
  var s = ((deg - d - m / 60) * 3600).toFixed(1);
  return d + '\u00B0' + m + "'" + s + '"' + dir;
}

/* ===============================
   LAYER GROUPS
   =============================== */
var chandrapurDistrictLayer = L.featureGroup();
var chandrapurTalukaLayer = L.featureGroup();
var chandrpurVillageLayer = L.featureGroup();
var centralChandaVillageLayer = L.featureGroup();
var divisionLayer = L.featureGroup();
var rangeLayer = L.featureGroup();
var roundLayer = L.featureGroup();
var beatLayer = L.featureGroup();
var compartmentLayer = L.featureGroup();
var waterbodyLayer = L.featureGroup();
var streamNetworkLayer = L.featureGroup();
var villageLayer = L.featureGroup();
var firewatchtowerLayer = L.featureGroup();
var fdcmLayer = L.featureGroup();
var kanhargaonWlsLayer = L.featureGroup();
var tenduUnitLayer = L.featureGroup();
var nurseryLayer = L.featureGroup();
var soilDepthLayer = L.featureGroup();
var soilErosionLayer = L.featureGroup();
var soilSlopeLayer = L.featureGroup();
var soilProductivityLayer = L.featureGroup();
var soilTextureLayer = L.featureGroup();
var rangeofficeLayer = L.featureGroup();
var roundofficeLayer = L.featureGroup();
var restHouseLayer = L.featureGroup();
var jogapursafariLayer = L.featureGroup();
var karwasafariLayer = L.featureGroup();
var rajuraDepotLayer = L.featureGroup();
var ballrashaDepotLayer = L.featureGroup();
var gondpipariDepotLayer = L.featureGroup();
var awcLayer = L.featureGroup();
var iwcLayer = L.featureGroup();
var fdwcLayer = L.featureGroup();
var sciLayer = L.featureGroup();
var otplLayer = L.featureGroup();

var streamOrderColors = {
  1: '#1f78b4', 2: '#33a02c', 3: '#ff7f00',
  4: '#e31a1c', 5: '#6a3d9a', 6: '#b15928', 7: '#17becf'
};

var soilStyleConfig = {
  "Soil Depth": {
    prop: "class",
    colors: {
      "Extremely shallow (< 10cm)": "#d73027",
      "Very shallow (10-25 cm)": "#fc8d59",
      "Shallow (25-50cm)": "#fee08b",
      "Deep,Moderately deep, slightly/moderately shallow (depth>50cm)": "#38a800"
    },
    defaultColor: "#f4a261"
  },
  "Soil Erosion": {
    prop: "descr",
    colors: {
      "Very severe, gullied": "#b10026", "Severe": "#e31a1c",
      "Moderate": "#fc8d59", "Slight": "#fdbb84", "Very slight": "#fed976"
    },
    defaultColor: "#fd8d3c"
  },
  "Soil Slope": {
    prop: "descr",
    colors: {
      "Level to very gently sl": "#ffffcc", "Gently sloping": "#a1dab4",
      "Moderately sloping": "#41b6c4", "Strongly sloping": "#2c7fb8",
      "Steeply sloping": "#253494"
    },
    defaultColor: "#74add1"
  },
  "Soil Productivity": {
    prop: "prod_class",
    colors: {
      "NON PRODUCTIVE": "#d73027", "LOW PRODUCTIVE": "#fc8d59",
      "MODERATELY LOW PRODUCTIVE": "#fee08b", "MODERATELY PRODUCTIVE": "#91cf60",
      "HIGHLY PRODUCTIVE": "#1a9850"
    },
    defaultColor: "#66c2a5"
  },
  "Soil Texture": {
    prop: "descr",
    colors: {
      "Fine texture": "#4575b4", "2. Medium texture": "#74add1",
      "Rocky and non soil": "#fdae61"
    },
    defaultColor: "#74a9cf"
  }
};

/* ===============================
   PROJECTION (UTM)
   =============================== */
proj4.defs("EPSG:32644", "+proj=utm +zone=44 +datum=WGS84 +units=m +no_defs");
proj4.defs("EPSG:32643", "+proj=utm +zone=43 +datum=WGS84 +units=m +no_defs");

/* ===============================
   BOUNDARY LAYER LOADER
   =============================== */
function fetchGeoJSON(url) {
  return window.offlineSupportReady.then(function() {
    var directRequest = fetch(encodeURI(url)).then(function(response) {
      if (response.ok) return response;
      if (response.status !== 404) throw new Error("HTTP " + response.status);
      return fetch('/api/geojson?file=' + encodeURIComponent(url));
    }, function() {
      return fetch('/api/geojson?file=' + encodeURIComponent(url));
    });

    return directRequest.then(function(response) {
      if (!response.ok) throw new Error("HTTP " + response.status);
      return response.json();
    });
  });
}

function loadBoundaryLayer(url, layerGroup, color, nameProp, labelTitle, isUTM, srcCrs, fillOpacity, showAllAttributes, labelPredicate, labelFallbackProp) {
  isUTM = isUTM !== undefined ? isUTM : true;
  srcCrs = srcCrs || "EPSG:32644";
  fillOpacity = fillOpacity || 0.0;
  showAllAttributes = showAllAttributes || false;

  showLoading();

  fetchGeoJSON(url)
    .then(function(data) {
      if (isUTM) {
        data.features.forEach(function(feature) {
          if (feature.geometry.type === "MultiPolygon") {
            feature.geometry.coordinates.forEach(function(polygon) {
              polygon.forEach(function(ring) {
                ring.forEach(function(coord) {
                  var t = proj4(srcCrs, "WGS84", coord);
                  coord[0] = t[0]; coord[1] = t[1];
                });
              });
            });
          } else if (feature.geometry.type === "Polygon") {
            feature.geometry.coordinates.forEach(function(ring) {
              ring.forEach(function(coord) {
                var t = proj4(srcCrs, "WGS84", coord);
                coord[0] = t[0]; coord[1] = t[1];
              });
            });
          }
        });
      }

      var geoJson = L.geoJSON(data, {
        style: function(feature) {
          if (labelTitle === "Stream Network" && feature && feature.properties && feature.properties.ORD_STRA != null) {
            return { color: streamOrderColors[feature.properties.ORD_STRA] || '#00bfff', weight: 3, opacity: 0.9 };
          }
          var soilConfig = soilStyleConfig[labelTitle];
          if (soilConfig && feature && feature.properties) {
            var value = feature.properties[soilConfig.prop];
            var fillColor = soilConfig.colors[value] || soilConfig.defaultColor || color;
            return { color: fillColor, weight: 1.5, fillOpacity: fillOpacity, fillColor: fillColor };
          }
          return { color: color, weight: 2, fillOpacity: fillOpacity, fillColor: color };
        },
        onEachFeature: function(feature, layer) {
          function buildAttributesTable(props) {
            if (!props) return '<div>No attributes</div>';
            var content = '<div style="max-height:300px;overflow-y:auto;"><table class="attr-table" border="0" style="border-collapse:collapse;width:100%;font-size:12px;">';
            for (var key in props) {
              content += '<tr><td>' + key + '</td><td>' + props[key] + '</td></tr>';
            }
            content += '</table></div>';
            return content;
          }

          if (showAllAttributes && feature.properties) {
            layer.bindPopup(buildAttributesTable(feature.properties));
          } else {
            var displayName = feature.properties && feature.properties[nameProp] ? feature.properties[nameProp] : '';
            layer.bindPopup('<div class="attr-box"><b>' + labelTitle + ':</b> ' + displayName + '</div>');
          }

          layer.on('click', function(e) {
            if (typeof measureActive !== 'undefined' && measureActive) {
              handleMeasureClick(e);
              return;
            }
          });

          // Hover effects for boundaries
          layer.on('mouseover', function() {
            if (!measureActive) this.setStyle({ weight: 3, fillOpacity: Math.max(fillOpacity, 0.15) });
          });
          layer.on('mouseout', function() {
            geoJson.resetStyle(this);
          });
        }
      });

      layerGroup.addLayer(geoJson);
      updateLegend();

      // Add labels
      geoJson.eachLayer(function(layer) {
        try {
          var center = null;
          if (typeof layer.getBounds === 'function') {
            var b = layer.getBounds();
            if (b && typeof b.isValid === 'function' && b.isValid() && typeof b.getCenter === 'function') center = b.getCenter();
          }
          if (!center && typeof layer.getLatLng === 'function') center = layer.getLatLng();
          if (!center && layer.feature && layer.feature.geometry) {
            var geom = layer.feature.geometry;
            var coords = [];
            if (geom.type === 'Polygon') coords = geom.coordinates[0] || [];
            else if (geom.type === 'MultiPolygon') coords = (geom.coordinates[0] && geom.coordinates[0][0]) || [];
            if (coords.length) {
              var sx = 0, sy = 0;
              coords.forEach(function(c) { sx += c[0]; sy += c[1]; });
              center = L.latLng(sy / coords.length, sx / coords.length);
            }
          }
          if (!center) return;

          var properties = layer.feature && layer.feature.properties;
          var name = properties ? properties[nameProp] : null;
          if ((name === null || name === undefined || name === '') && labelFallbackProp && properties) {
            var fallbackValue = properties[labelFallbackProp];
            if (fallbackValue !== null && fallbackValue !== undefined && fallbackValue !== '') {
              name = labelFallbackProp + ' ' + fallbackValue;
            }
          }
          if (name === null || name === undefined || name === '') return;
          if (typeof labelPredicate === 'function') {
            try { if (!labelPredicate(layer.feature.properties || {})) return; } catch (e) { return; }
          }

          L.marker(center, {
            icon: L.divIcon({ className: 'range-label', html: name, iconSize: [60, 10], iconAnchor: [30, 5] })
          }).addTo(layerGroup);
        } catch (e) {
          console.warn('Skipping label:', e);
        }
      });

      if (labelTitle === "Round Boundary") {
        map.fitBounds(geoJson.getBounds().pad(0.1));
      }

      hideLoading();
    })
    .catch(function(err) {
      console.error("Error loading " + labelTitle, err);
      hideLoading();
      showToast('Failed to load ' + labelTitle + ': ' + err.message, 'error');
    });
}

/* ===============================
   POINT LAYER LOADER
   =============================== */
function loadPointLayer(url, layerGroup, iconHtml, nameProp, labelTitle, isUTM) {
  isUTM = isUTM !== undefined ? isUTM : true;

  return fetchGeoJSON(url)
    .then(function(data) {
      data.features.forEach(function(feature) {
        if (!feature.geometry) return;
        var coords = feature.geometry.coordinates;
        if (isUTM && coords && feature.geometry.type === 'Point') {
          var t = proj4("EPSG:32644", "WGS84", coords);
          coords = [t[0], t[1]];
        }

        function createMarker(latlng, feature) {
          var marker = L.marker(latlng, {
            icon: L.divIcon({ className: 'range-office-icon', html: iconHtml, iconSize: [28, 28], iconAnchor: [14, 14] })
          });
          var popupContent = feature.properties && feature.properties[nameProp]
            ? '<div class="attr-box"><b>' + labelTitle + ':</b> ' + feature.properties[nameProp] + '</div>'
            : '';
          if (popupContent) marker.bindPopup(popupContent);
          marker.on('click', function(e) {
            if (typeof measureActive !== 'undefined' && measureActive) handleMeasureClick(e);
          });
          layerGroup.addLayer(marker);
        }

        if (feature.geometry.type === 'Point') {
          createMarker([coords[1], coords[0]], feature);
        } else if (feature.geometry.type === 'MultiPoint') {
          feature.geometry.coordinates.forEach(function(c) {
            var use = c;
            if (isUTM) { var t = proj4("EPSG:32644", "WGS84", c); use = [t[0], t[1]]; }
            createMarker([use[1], use[0]], feature);
          });
        }
      });
      updateLegend();
    })
    .catch(function(err) {
      console.error("Error loading " + labelTitle, err);
      showToast('Failed to load ' + labelTitle + ': ' + err.message, 'error');
    });
}

// Load all layers
loadBoundaryLayer("data/boundaries/Division_outer.geojson", divisionLayer, "cyan", "Division_N", "Division Boundary");
loadBoundaryLayer("data/boundaries/Range_Json.geojson", rangeLayer, "#2196F3", "Range_Name", "Range Boundary");
map.addLayer(rangeLayer);
loadBoundaryLayer("data/boundaries/Round_File.geojson", roundLayer, "#9C27B0", "Round_Name", "Round Boundary");
loadBoundaryLayer("data/boundaries/Beat_Boundary.geojson", beatLayer, "#333", "Beat_Name", "Beat Boundary");
loadBoundaryLayer("data/boundaries/Comparment_Modify1.geojson", compartmentLayer, "#F44336", "Old_ComptN", "Compartment Boundary");

/* ===============================
   ZOOM TO VISIBLE LAYERS
   =============================== */
var mapOverlayGroups = [chandrapurDistrictLayer, chandrapurTalukaLayer, chandrpurVillageLayer, centralChandaVillageLayer, divisionLayer, rangeLayer, roundLayer, beatLayer, compartmentLayer, waterbodyLayer, streamNetworkLayer, villageLayer, firewatchtowerLayer, fdcmLayer, kanhargaonWlsLayer, tenduUnitLayer, nurseryLayer, soilDepthLayer, soilErosionLayer, soilSlopeLayer, soilProductivityLayer, soilTextureLayer, rangeofficeLayer, roundofficeLayer, restHouseLayer, jogapursafariLayer, karwasafariLayer, rajuraDepotLayer, ballrashaDepotLayer, gondpipariDepotLayer, awcLayer, iwcLayer, fdwcLayer, sciLayer, otplLayer];

function zoomToVisibleLayers() {
  var visibleBounds = L.latLngBounds([]);
  var layerGroups = [chandrapurTalukaLayer, chandrpurVillageLayer, centralChandaVillageLayer, divisionLayer, rangeLayer, roundLayer, beatLayer, compartmentLayer, waterbodyLayer, streamNetworkLayer, villageLayer, soilDepthLayer, soilErosionLayer, soilSlopeLayer, soilProductivityLayer, soilTextureLayer, restHouseLayer, jogapursafariLayer, rajuraDepotLayer, ballrashaDepotLayer, gondpipariDepotLayer, fdcmLayer, kanhargaonWlsLayer, tenduUnitLayer, nurseryLayer, awcLayer, iwcLayer, fdwcLayer, sciLayer, otplLayer];
  layerGroups.forEach(function(lg) {
    if (map.hasLayer(lg) && lg.getLayers().length > 0) {
      visibleBounds.extend(lg.getBounds());
    }
  });
  if (visibleBounds.isValid()) map.fitBounds(visibleBounds.pad(0.1));
}

/* ===============================
   TOGGLE LAYER
   =============================== */
function hasOtherVisibleOverlay(layer) {
  return mapOverlayGroups.some(function(group) {
    return group !== layer && map.hasLayer(group);
  });
}

function zoomToLayerIfFirstVisible(layer) {
  if (hasOtherVisibleOverlay(layer)) return;
  if (layer.getLayers().length > 0) {
    zoomToVisibleLayers();
  } else {
    layer.once('layeradd', function() {
      if (!hasOtherVisibleOverlay(layer)) zoomToVisibleLayers();
    });
  }
}

function toggleLayer(layer, isChecked) {
  if (isChecked) {
    map.addLayer(layer);
    zoomToLayerIfFirstVisible(layer);
    showToast('Layer enabled', 'success', 1500);
  } else {
    map.removeLayer(layer);
  }
  updateLegend();
}

/* ===============================
   LAZY LAYER TOGGLE (checkbox-style for non-boundary sections)
   Same UX as boundary checkboxes: each checkbox independently
   toggles its own layer on/off. Layers load on first check.
   =============================== */
var lazyLayers = {
  // Chandrapur Circle
  'chkChandrapurDistrict': { layer: chandrapurDistrictLayer, loader: function() { loadBoundaryLayer("Chandrapur_District.geojson", chandrapurDistrictLayer, "#1434A4", "District", "Chandrapur District", true, "EPSG:32642"); } },
  'chkChandrapurTaluka': { layer: chandrapurTalukaLayer, loader: function() { loadBoundaryLayer("Chandrapur_taluka.geojson", chandrapurTalukaLayer, "#00FFFF", "Tehsil", "Chandrapur Taluka", false); } },
  'chkChandrapurVillage': { layer: chandrpurVillageLayer, loader: function() { loadBoundaryLayer("Chandrapur_Village.geojson", chandrpurVillageLayer, "#FFEB3B", "Village_Na", "Chandrapur Village", false); } },
  'chkCentralChandaVillage': { layer: centralChandaVillageLayer, loader: function() { loadBoundaryLayer("data/boundaries/Central_Chanda_Village.geojson", centralChandaVillageLayer, "#AD1457", "Name", "Central Chanda Village"); } },
  // Water Layers
  'chkWaterbody': { layer: waterbodyLayer, loader: function() { loadPointLayer("data/boundaries/Waterbody_cc.geojson", waterbodyLayer, '<span>\uD83D\uDCA7</span>', "Attribute", "Waterbody", true); } },
  'chkStreamNetwork': { layer: streamNetworkLayer, loader: function() { loadBoundaryLayer("data/boundaries/Stream_Network.geojson", streamNetworkLayer, "deepskyblue", "ORD_STRA", "Stream Network", true, "EPSG:32644", 0.0, false); } },
  // Wildlife Sanctuaries
  'chkFdcm': { layer: fdcmLayer, loader: function() { loadBoundaryLayer("data/boundaries/FDCM.geojson", fdcmLayer, "#795548", "FDCM", "FDCM Boundary", true, "EPSG:32644", 0.0, false); } },
  'chkKanhargaon': { layer: kanhargaonWlsLayer, loader: function() { loadBoundaryLayer("data/boundaries/Kanhargaon WLS.geojson", kanhargaonWlsLayer, "#4CAF50", "Name", "Kanhargaon WLS", true, "EPSG:32644", 0.0, false); } },
  // Tendu Unit
  'chkTenduUnit': { layer: tenduUnitLayer, loader: function() { loadBoundaryLayer("data/boundaries/Tendu_Unit.geojson", tenduUnitLayer, "#6b8e23", "Name", "Tendu Unit", false, "EPSG:4326", 0.0, false); } },
  // Nursery
  'chkNursery': { layer: nurseryLayer, loader: function() { loadBoundaryLayer("Nursery.geojson", nurseryLayer, "#8d6e63", "Name", "Nursery", false, "EPSG:4326", 0.0, false); } },
  // Forest Office
  'chkRangeOffice': { layer: rangeofficeLayer, loader: function() { loadPointLayer("data/boundaries/Range office Headquarters.geojson", rangeofficeLayer, '<span>\uD83C\uDFDB\uFE0F</span>', "Attribute", "Range Office Headquarters", true); } },
  'chkRoundOffice': { layer: roundofficeLayer, loader: function() { loadPointLayer("data/boundaries/Round_Office_Headquarters.sbx.geojson", roundofficeLayer, '<span>\uD83C\uDFE5</span>', "Attribute", "Round Office", true); } },
  'chkRestHouse': { layer: restHouseLayer, loader: function() { loadPointLayer("data/boundaries/Rest House.geojson", restHouseLayer, '<span>\uD83C\uDFE8</span>', "Attribute", "Rest House", true); } },
  // Safari
  'chkJogapur': { layer: jogapursafariLayer, loader: function() { loadBoundaryLayer("data/boundaries/Jogapur_Safari_Route.geojson", jogapursafariLayer, "#E91E63", "Name", "Jogapur Safari", true, "EPSG:32644", 0.0, false); } },
  'chkKarwa': { layer: karwasafariLayer, loader: function() { loadBoundaryLayer("Karwa_Safari_Route.geojson", karwasafariLayer, "#E91E63", "Name", "Karwa Safari", true, "EPSG:32644", 0.0, false); } },
  // Central Timber Depot
  'chkRajuraDepot': { layer: rajuraDepotLayer, loader: function() { loadBoundaryLayer("Rajura_Depo.geojson", rajuraDepotLayer, "#8e24aa", "Name", "Rajura Depot", false, "EPSG:4326", 0.0, false); } },
  'chkBallrashaDepot': { layer: ballrashaDepotLayer, loader: function() { loadBoundaryLayer("Ballrasha_Depo.geojson", ballrashaDepotLayer, "#7b1fa2", "Name", "Ballrasha Depot", false, "EPSG:4326", 0.0, false); } },
  'chkGondpipariDepot': { layer: gondpipariDepotLayer, loader: function() { loadBoundaryLayer("Gondpipari_Depo.geojson", gondpipariDepotLayer, "#9c27b0", "Name", "Gondpipari Depot", false, "EPSG:4326", 0.0, false); } },
  // Coupe Plantation
  'chkAwc': { layer: awcLayer, loader: function() { loadBoundaryLayer("data/boundaries/AWC_Coupe.geojson", awcLayer, "#17becf", "Coupe_No", "AWC Plantation", false, "EPSG:4326", 0.0, true, undefined, "ID"); } },
  'chkIwc': { layer: iwcLayer, loader: function() { loadBoundaryLayer("data/boundaries/IWC_Coupe.geojson", iwcLayer, "#1f77b4", "Coupe_No", "IWC Plantation", false, "EPSG:4326", 0.0, true, undefined, "ID"); } },
  'chkFdwc': { layer: fdwcLayer, loader: function() { loadBoundaryLayer("data/boundaries/FDWC_Coupe.geojson", fdwcLayer, "#ff7f0e", "Coupe_No", "FDWC Plantation", false, "EPSG:4326", 0.0, true, undefined, "ID"); } },
  'chkSci': { layer: sciLayer, loader: function() { loadBoundaryLayer("data/boundaries/SCI_Coupe.geojson", sciLayer, "#2ca02c", "Coupe_No", "SCI Plantation", false, "EPSG:4326", 0.0, true, undefined, "ID"); } },
  'chkOtpl': { layer: otplLayer, loader: function() { loadBoundaryLayer("data/boundaries/OTPL_Coupe.geojson", otplLayer, "#d62728", "Coupe_No", "OTPL Plantation", false, "EPSG:4326", 0.0, true, undefined, "ID"); } },
  // Soil Thematic
  'chkSoilDepth': { layer: soilDepthLayer, loader: function() { loadBoundaryLayer("data/boundaries/Soil_Depth.geojson", soilDepthLayer, "#f4a261", "class", "Soil Depth", true, "EPSG:32643", 0.5, true); } },
  'chkSoilErosion': { layer: soilErosionLayer, loader: function() { loadBoundaryLayer("data/boundaries/Soil_Erosion.geojson", soilErosionLayer, "#fd8d3c", "descr", "Soil Erosion", true, "EPSG:32643", 0.5, true); } },
  'chkSoilSlope': { layer: soilSlopeLayer, loader: function() { loadBoundaryLayer("data/boundaries/Soil_Slope.geojson", soilSlopeLayer, "#41b6c4", "descr", "Soil Slope", true, "EPSG:32643", 0.5, true); } },
  'chkSoilProductivity': { layer: soilProductivityLayer, loader: function() { loadBoundaryLayer("data/boundaries/Soil_Productivity.geojson", soilProductivityLayer, "#91cf60", "prod_class", "Soil Productivity", true, "EPSG:32643", 0.5, true); } },
  'chkSoilTexture': { layer: soilTextureLayer, loader: function() { loadBoundaryLayer("data/boundaries/Soil_Texture.geojson", soilTextureLayer, "#74a9cf", "descr", "Soil Texture", true, "EPSG:32643", 0.5, true); } }
};

function toggleLazyLayer(checkboxId, isChecked) {
  var cfg = lazyLayers[checkboxId];
  if (!cfg) return;
  if (isChecked) {
    if (cfg.layer.getLayers().length === 0 && !cfg.loading) {
      cfg.loading = true;
      cfg.loader();
    }
    map.addLayer(cfg.layer);
    zoomToLayerIfFirstVisible(cfg.layer);
    showToast('Layer enabled', 'success', 1500);
  } else {
    map.removeLayer(cfg.layer);
  }
  updateLegend();
}

/* ===============================
   LEGEND
   =============================== */
var legendItems = [
  { layer: chandrapurDistrictLayer, color: "#0D47A1", label: "Chandrapur District" },
  { layer: chandrapurTalukaLayer, color: "#1a5e35", label: "Chandrapur Taluka" },
  { layer: chandrpurVillageLayer, color: "#FFEB3B", label: "Chandrpur Village" },
  { layer: centralChandaVillageLayer, color: "#AD1457", label: "Village Boundary (Central Chanda Village)" },
  { layer: divisionLayer, color: "cyan", label: "Division Boundary" },
  { layer: rangeLayer, color: "#2196F3", label: "Range Boundary" },
  { layer: roundLayer, color: "#9C27B0", label: "Round Boundary" },
  { layer: beatLayer, color: "#333", label: "Beat Boundary" },
  { layer: compartmentLayer, color: "#F44336", label: "Compartment Boundary" },
  { layer: villageLayer, color: "#FF9800", label: "Village Boundary" },
  { layer: waterbodyLayer, iconHtml: '<span class="waterbody-icon">\uD83D\uDCA7</span>', label: "Waterbody" },
  { layer: streamNetworkLayer, color: "deepskyblue", label: "Stream Network" },
  { layer: rangeofficeLayer, iconHtml: '<span class="range-office-icon">\uD83C\uDFDB\uFE0F</span>', label: "Range Office" },
  { layer: roundofficeLayer, iconHtml: '<span class="round-office-icon">\uD83C\uDFE5</span>', label: "Round Office" },
  { layer: restHouseLayer, iconHtml: '<span class="rest-house-icon">\uD83C\uDFE8</span>', label: "Rest House" },
  { layer: firewatchtowerLayer, iconHtml: '<span style="font-size:14px;">\uD83D\uDD25</span>', label: "Fire Watch Tower" },
  { layer: jogapursafariLayer, color: "#E91E63", label: "Tiger Safari" },
  { layer: rajuraDepotLayer, color: "#8e24aa", label: "Rajura Depot" },
  { layer: ballrashaDepotLayer, color: "#7b1fa2", label: "Ballrasha Depot" },
  { layer: gondpipariDepotLayer, color: "#9c27b0", label: "Gondpipari Depot" },
  { layer: fdcmLayer, color: "#795548", label: "FDCM Boundary" },
  { layer: kanhargaonWlsLayer, color: "#4CAF50", label: "Kanhargaon WLS" },
  { layer: tenduUnitLayer, color: "#6b8e23", label: "Tendu Unit" },
  { layer: nurseryLayer, color: "#8d6e63", label: "Nursery" },
  { layer: soilDepthLayer, color: "#a96f2b", label: "Soil Depth" },
  { layer: soilErosionLayer, color: "#9c5d3d", label: "Soil Erosion" },
  { layer: soilSlopeLayer, color: "#7a9a4c", label: "Soil Slope" },
  { layer: soilProductivityLayer, color: "#4e7a53", label: "Soil Productivity" },
  { layer: soilTextureLayer, color: "#55778e", label: "Soil Texture" },
  { layer: awcLayer, color: "#17becf", label: "AWC Plantation" },
  { layer: iwcLayer, color: "#1f77b4", label: "IWC Plantation" },
  { layer: fdwcLayer, color: "#ff7f0e", label: "FDWC Plantation" },
  { layer: sciLayer, color: "#2ca02c", label: "SCI Plantation" },
  { layer: otplLayer, color: "#d62728", label: "OTPL Plantation" }
];

var legend = L.control({ position: "bottomright" });
legend.onAdd = function(map) {
  var div = L.DomUtil.create("div", "legend");
  div.id = 'layerLegend';
  updateLegend();
  return div;
};

function updateLegend() {
  var legendDiv = document.getElementById('layerLegend');
  if (!legendDiv) return;

  function collectStreamOrders(layer, orders) {
    if (layer.feature && layer.feature.properties && layer.feature.properties.ORD_STRA != null) orders.add(layer.feature.properties.ORD_STRA);
    if (layer.eachLayer) layer.eachLayer(function(child) { if (child !== layer) collectStreamOrders(child, orders); });
  }

  function collectSoilCategories(layer, prop, categories) {
    if (layer.feature && layer.feature.properties && layer.feature.properties[prop] != null) categories.add(layer.feature.properties[prop]);
    if (layer.eachLayer) layer.eachLayer(function(child) { if (child !== layer) collectSoilCategories(child, prop, categories); });
  }

  var html = '<div class="legend-title"><i class="fa-solid fa-list"></i> Legend</div>';
  var hasItems = false;

  legendItems.forEach(function(item) {
    if (!map.hasLayer(item.layer)) return;
    hasItems = true;

    if (item.layer === streamNetworkLayer) {
      var orders = new Set();
      collectStreamOrders(item.layer, orders);
      if (orders.size > 0) {
        html += '<div class="legend-group-title">' + item.label + '</div>';
        Array.from(orders).sort().forEach(function(order) {
          var color = streamOrderColors[order] || '#00bfff';
          html += '<div class="legend-item"><div class="legend-symbol" style="background:' + color + ';"></div><span>Order ' + order + '</span></div>';
        });
        return;
      }
    }

    var soilConfig = soilStyleConfig[item.label];
    if (soilConfig) {
      var categories = new Set();
      collectSoilCategories(item.layer, soilConfig.prop, categories);
      if (categories.size > 0) {
        html += '<div class="legend-group-title">' + item.label + '</div>';
        Array.from(categories).sort().forEach(function(value) {
          var color = soilConfig.colors[value] || soilConfig.defaultColor || item.color || 'gray';
          html += '<div class="legend-item"><div class="legend-symbol" style="background:' + color + ';"></div><span style="font-size:11px;">' + value + '</span></div>';
        });
        return;
      }
    }

    var symbol = '';
    if (item.iconHtml) {
      symbol = '<div class="legend-symbol" style="background:transparent;border:none;">' + item.iconHtml + '</div>';
    } else {
      symbol = '<div class="legend-symbol" style="background:' + (item.color || 'transparent') + ';"></div>';
    }
    html += '<div class="legend-item">' + symbol + '<span>' + item.label + '</span></div>';
  });

  if (!hasItems) html += '<div style="font-size:12px;color:var(--text-muted);">No visible layers</div>';
  legendDiv.innerHTML = html;
}

legend.addTo(map);

// Apply initial layer visibility
(function applyInitialLayerVisibility() {
  var layerMap = {
    chkDivision: divisionLayer, chkRange: rangeLayer, chkRound: roundLayer,
    chkBeat: beatLayer, chkCompartment: compartmentLayer, chkVillage: villageLayer,
    chkFirewatchtower: firewatchtowerLayer
  };
  Object.keys(layerMap).forEach(function(cbId) {
    var cb = document.getElementById(cbId);
    if (cb && cb.checked) map.addLayer(layerMap[cbId]);
  });
  updateLegend();
})();

/* ===============================
   MEASUREMENT TOOL
   =============================== */
var measureMode = 'line';
var measureActive = false;
var measureLayer = L.featureGroup().addTo(map);
var importedLayer = L.featureGroup().addTo(map);
var measureMarkers = [];
var measureLine = null;
var measurePolygon = null;
var measureCircle = null;
var measureCircleMarker = null;
var measureCircleRadiusLine = null;
var measureCircleCenter = null;
var userCoordinateMarker = null;

function toRad(deg) { return deg * Math.PI / 180; }

function parseDMS(input) {
  if (!input) return null;
  var cleaned = input.trim().replace(/[\u00B0\u00BA]/g, ' ').replace(/["']/g, ' ').replace(/[^0-9NSEWnsew.\s-]/g, ' ').trim();
  var parts = cleaned.split(/\s+/);
  if (parts.length === 0) return null;
  var sign = 1;
  var last = parts[parts.length - 1].toUpperCase();
  if (last === 'N' || last === 'S' || last === 'E' || last === 'W') {
    if (last === 'S' || last === 'W') sign = -1;
    parts.pop();
  }
  var deg = parseFloat(parts[0]);
  if (isNaN(deg)) return null;
  var min = parts.length > 1 ? parseFloat(parts[1]) : 0;
  var sec = parts.length > 2 ? parseFloat(parts[2]) : 0;
  if (isNaN(min)) min = 0;
  if (isNaN(sec)) sec = 0;
  return sign * (Math.abs(deg) + (min / 60) + (sec / 3600));
}

function toggleCoordinateInputPanel(show) {
  var panel = document.getElementById('coordInputPanel');
  if (panel) panel.style.display = show ? 'flex' : 'none';
  if (show) document.getElementById('coordinateInputLat').focus();
}

function plotUserCoordinate() {
  var lat = parseDMS(document.getElementById('coordinateInputLat').value);
  var lng = parseDMS(document.getElementById('coordinateInputLng').value);
  if (lat === null || lng === null || isNaN(lat) || isNaN(lng)) {
    showToast('Please enter valid DMS or decimal coordinates.', 'error');
    return;
  }
  if (userCoordinateMarker) measureLayer.removeLayer(userCoordinateMarker);
  userCoordinateMarker = L.marker([lat, lng], {
    icon: L.icon({ iconUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-icon.png', iconSize: [25, 41], iconAnchor: [12, 41] })
  }).addTo(measureLayer).bindPopup('Coordinate: ' + lat.toFixed(6) + ', ' + lng.toFixed(6));
  map.setView([lat, lng], 15);
  toggleCoordinateInputPanel(false);
  showToast('Plotted: ' + lat.toFixed(6) + ', ' + lng.toFixed(6), 'success');
  showPointInfoPopup(L.latLng(lat, lng), 1);
}

function formatDistance(meters) {
  return meters >= 1000 ? (meters / 1000).toFixed(2) + ' km' : meters.toFixed(1) + ' m';
}

function formatArea(sq) {
  if (sq >= 1000000) return (sq / 1000000).toFixed(3) + ' km\u00B2';
  if (sq >= 10000) return (sq / 10000).toFixed(2) + ' ha';
  return sq.toFixed(1) + ' m\u00B2';
}

function formatDistShort(m) { return formatDistance(m); }

function computeDistance(latlngs) {
  var total = 0;
  for (var i = 1; i < latlngs.length; i++) total += latlngs[i - 1].distanceTo(latlngs[i]);
  return total;
}

function computeArea(latlngs) {
  if (latlngs.length < 3) return 0;
  var area = 0, radius = 6378137;
  for (var i = 0; i < latlngs.length; i++) {
    var p1 = latlngs[i], p2 = latlngs[(i + 1) % latlngs.length];
    area += toRad(p2.lng - p1.lng) * (2 + Math.sin(toRad(p1.lat)) + Math.sin(toRad(p2.lat)));
  }
  return Math.abs(area * radius * radius / 2);
}

function stopMeasure() {
  map.off('click', handleMeasureClick);
  map.off('dblclick', handleMeasureDoubleClick);
  map.off('mousemove', handleMeasureMouseMove);
  map.off('keydown', handleMeasureKeyDown);
  map.doubleClickZoom.enable();
  map.getContainer().style.cursor = '';
  document.querySelectorAll('.measure-btn').forEach(function(btn) { btn.classList.remove('active'); });
  var wasActive = measureActive;
  measureActive = false;
  if (wasActive) setMeasureStatus(false);
}

function startMeasure() {
  if (measureActive) stopMeasure();
  map.closePopup();
  measureActive = true;
  map.doubleClickZoom.disable();
  if (measureLayer.getLayers().length > 0) measureLayer.bringToFront();
  map.getContainer().style.cursor = 'crosshair';
  measureMarkers = [];
  if (measureLine) { measureLayer.removeLayer(measureLine); measureLine = null; }
  if (measurePolygon) { measureLayer.removeLayer(measurePolygon); measurePolygon = null; }
  if (measureCircle) { measureLayer.removeLayer(measureCircle); measureCircle = null; }
  if (measureCircleMarker) { measureLayer.removeLayer(measureCircleMarker); measureCircleMarker = null; }
  if (measureCircleRadiusLine) { measureLayer.removeLayer(measureCircleRadiusLine); measureCircleRadiusLine = null; }
  measureCircleCenter = null;
  map.on('click', handleMeasureClick);
  map.on('dblclick', handleMeasureDoubleClick);
  map.on('mousemove', handleMeasureMouseMove);
  map.on('keydown', handleMeasureKeyDown);
  setMeasureStatus(true);
}

function setMeasureStatus(active) {
  var statusEl = document.getElementById('measureStatus');
  var statusText = document.getElementById('measureStatusText');
  if (!statusEl) return;
  if (active) {
    statusText.textContent = 'Measuring...';
    statusEl.classList.remove('inactive');
  } else {
    statusText.textContent = 'Select a tool to start';
    statusEl.classList.add('inactive');
  }
}

/* ===============================
   POINT INFO POPUP
   =============================== */
var pointInfoPopupLat = 0, pointInfoPopupLng = 0;

function computeBearing(lat1, lon1, lat2, lon2) {
  var dLon = toRad(lon2 - lon1);
  var y = Math.sin(dLon) * Math.cos(toRad(lat2));
  var x = Math.cos(toRad(lat1)) * Math.sin(toRad(lat2)) - Math.sin(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.cos(dLon);
  return ((Math.atan2(y, x) * 180 / Math.PI) + 360) % 360;
}

function bearingToDirection(bearing) {
  var dirs = ['N','NNE','NE','ENE','E','ESE','SE','SSE','S','SSW','SW','WSW','W','WNW','NW','NNW'];
  return dirs[Math.round(bearing / 22.5) % 16];
}

function showPointInfoPopup(latlng, pointIndex) {
  var popup = document.getElementById('pointInfoPopup');
  if (!popup) return;
  pointInfoPopupLat = latlng.lat;
  pointInfoPopupLng = latlng.lng;

  document.getElementById('popupTitle').textContent = 'Point ' + pointIndex;
  document.getElementById('popupLat').textContent = latlng.lat.toFixed(6) + '\u00B0';
  document.getElementById('popupLng').textContent = latlng.lng.toFixed(6) + '\u00B0';
  document.getElementById('popupLatDMS').textContent = toDMS(latlng.lat, true);
  document.getElementById('popupLngDMS').textContent = toDMS(latlng.lng, false);

  var distSection = document.getElementById('popupDistanceSection');
  if (pointIndex > 1 && measureMarkers.length > 1) {
    var prevLatLng = measureMarkers[measureMarkers.length - 2].getLatLng();
    var distFromPrev = prevLatLng.distanceTo(latlng);
    var totalDist = 0;
    for (var i = 1; i < measureMarkers.length; i++) totalDist += measureMarkers[i - 1].getLatLng().distanceTo(measureMarkers[i].getLatLng());
    document.getElementById('popupDistPrev').textContent = formatDistShort(distFromPrev);
    document.getElementById('popupDistTotal').textContent = formatDistShort(totalDist);
    distSection.style.display = 'block';
  } else if (measureMode === 'circle' && measureCircleCenter && pointIndex > 1) {
    var radius = measureCircleCenter.distanceTo(latlng);
    document.getElementById('popupDistPrev').textContent = formatDistShort(radius) + ' (radius)';
    document.getElementById('popupDistTotal').textContent = formatDistShort(radius);
    distSection.style.display = 'block';
  } else {
    distSection.style.display = 'none';
  }

  var bearSection = document.getElementById('popupBearingSection');
  if (pointIndex > 1 && measureMarkers.length > 1) {
    var prevLatLng = measureMarkers[measureMarkers.length - 2].getLatLng();
    var bearing = computeBearing(prevLatLng.lat, prevLatLng.lng, latlng.lat, latlng.lng);
    document.getElementById('popupBearing').textContent = bearing.toFixed(2) + '\u00B0';
    document.getElementById('popupDirection').textContent = bearingToDirection(bearing);
    bearSection.style.display = 'block';
  } else {
    bearSection.style.display = 'none';
  }

  document.getElementById('popupPointNum').textContent = pointIndex;
  document.getElementById('popupTime').textContent = new Date().toLocaleTimeString();
  popup.style.display = 'block';
}

function hidePointInfoPopup() {
  var popup = document.getElementById('pointInfoPopup');
  if (popup) popup.style.display = 'none';
}

function handleMeasureClick(e) {
  if (!measureActive) return;
  var latlng = e.latlng;

  if (measureMode === 'line' || measureMode === 'polygon') {
    measureMarkers.push(L.circleMarker(latlng, { radius: 5, color: '#000', weight: 2, fillColor: '#fff', fillOpacity: 1 }).addTo(measureLayer));
    if (measureMarkers.length === 2 && measureMode === 'line') {
      measureLine = L.polyline([measureMarkers[0].getLatLng(), measureMarkers[1].getLatLng()], { color: '#1f6f43', weight: 3, opacity: 0.8 }).addTo(measureLayer);
    } else if (measureMarkers.length > 2 && measureMode === 'line' && measureLine) {
      measureLine.addLatLng(latlng);
    } else if (measureMarkers.length > 1 && measureMode === 'polygon') {
      if (!measurePolygon) measurePolygon = L.polygon(measureMarkers.map(function(m) { return m.getLatLng(); }), { color: '#1f6f43', weight: 3, opacity: 0.8, fillColor: '#1f6f43', fillOpacity: 0.2 }).addTo(measureLayer);
      else measurePolygon.addLatLng(latlng);
    }
    showPointInfoPopup(latlng, measureMarkers.length);
  } else if (measureMode === 'circle') {
    if (!measureCircleCenter) {
      measureCircleCenter = latlng;
      measureCircleMarker = L.circleMarker(latlng, { radius: 6, color: '#000', weight: 2, fillColor: '#fff', fillOpacity: 1 }).addTo(measureLayer);
      measureMarkers.push(measureCircleMarker);
      showPointInfoPopup(latlng, 1);
    } else {
      showPointInfoPopup(latlng, 2);
      finishMeasure();
      return;
    }
  }
  updateMeasureResult();
}

function handleMeasureDoubleClick(e) {
  if (!measureActive) return;
  L.DomEvent.stopPropagation(e);
  L.DomEvent.preventDefault(e);
  if (measureMode === 'line' || measureMode === 'polygon') {
    var removeCount = Math.min(2, measureMarkers.length);
    for (var i = 0; i < removeCount; i++) { var removed = measureMarkers.pop(); if (removed) measureLayer.removeLayer(removed); }
    if (measureMode === 'line') {
      if (measureLine) measureLayer.removeLayer(measureLine);
      measureLine = null;
      if (measureMarkers.length >= 2) measureLine = L.polyline(measureMarkers.map(function(m) { return m.getLatLng(); }), { color: '#1f6f43', weight: 3, opacity: 0.8 }).addTo(measureLayer);
    } else {
      if (measurePolygon) measureLayer.removeLayer(measurePolygon);
      measurePolygon = null;
      if (measureMarkers.length >= 3) measurePolygon = L.polygon(measureMarkers.map(function(m) { return m.getLatLng(); }), { color: '#1f6f43', weight: 3, opacity: 0.8, fillColor: '#1f6f43', fillOpacity: 0.2 }).addTo(measureLayer);
    }
  }
  finishMeasure();
}

function handleMeasureMouseMove(e) {
  if (!measureActive || !e.latlng) return;
  var resultEl = document.getElementById('measureResult');

  if (measureMode === 'line' && measureMarkers.length > 0) {
    var linePoints = measureMarkers.map(function(m) { return m.getLatLng(); }).concat([e.latlng]);
    if (measureLine) measureLine.setLatLngs(linePoints);
    else if (measureMarkers.length === 1) measureLine = L.polyline([measureMarkers[0].getLatLng(), e.latlng], { color: '#1f6f43', weight: 3, opacity: 0.7, dashArray: '5,5' }).addTo(measureLayer);
    resultEl.textContent = 'Distance: ' + formatDistance(computeDistance(measureLine.getLatLngs()));
    resultEl.style.display = 'block';
  } else if (measureMode === 'polygon' && measureMarkers.length > 0) {
    var polyPoints = measureMarkers.map(function(m) { return m.getLatLng(); }).concat([e.latlng]);
    if (measureMarkers.length === 1) {
      if (!measureLine) measureLine = L.polyline([measureMarkers[0].getLatLng(), e.latlng], { color: '#1f6f43', weight: 3, opacity: 0.7, dashArray: '5,5' }).addTo(measureLayer);
      else measureLine.setLatLngs([measureMarkers[0].getLatLng(), e.latlng]);
    } else {
      if (measureLine) { measureLayer.removeLayer(measureLine); measureLine = null; }
      if (!measurePolygon) measurePolygon = L.polygon(polyPoints, { color: '#1f6f43', weight: 3, opacity: 0.7, fillColor: '#1f6f43', fillOpacity: 0.2, dashArray: '5,5' }).addTo(measureLayer);
      else measurePolygon.setLatLngs(polyPoints);
      resultEl.textContent = 'Area: ' + formatArea(computeArea(measurePolygon.getLatLngs()[0]));
      resultEl.style.display = 'block';
    }
  } else if (measureMode === 'circle' && measureCircleCenter) {
    var radius = measureCircleCenter.distanceTo(e.latlng);
    if (!measureCircle) {
      measureCircle = L.circle(measureCircleCenter, { radius: radius, color: '#1f6f43', weight: 3, opacity: 0.7, fillColor: '#1f6f43', fillOpacity: 0.2 }).addTo(measureLayer);
      measureCircleRadiusLine = L.polyline([measureCircleCenter, e.latlng], { color: '#1f6f43', weight: 1, opacity: 0.7, dashArray: '5,5' }).addTo(measureLayer);
    } else {
      measureCircle.setRadius(radius);
      measureCircleRadiusLine.setLatLngs([measureCircleCenter, e.latlng]);
    }
    resultEl.textContent = 'Radius: ' + formatDistance(radius) + ' | Area: ' + formatArea(Math.PI * radius * radius);
    resultEl.style.display = 'block';
  }
}

function handleMeasureKeyDown(e) {
  if (!measureActive) return;
  if (e.key === 'Escape') { clearMeasure(); stopMeasure(); }
  else if (e.key === 'Backspace' || e.key === 'Delete') { e.preventDefault(); undoMeasurePoint(); }
}

function updateMeasureResult() {
  var resultEl = document.getElementById('measureResult');
  if (!resultEl) return;
  if (measureMode === 'line' && measureLine) {
    resultEl.textContent = 'Distance: ' + formatDistance(computeDistance(measureLine.getLatLngs()));
    resultEl.style.display = 'block';
  } else if (measureMode === 'polygon' && measurePolygon) {
    resultEl.textContent = 'Area: ' + formatArea(computeArea(measurePolygon.getLatLngs()[0]));
    resultEl.style.display = 'block';
  } else if (measureMode === 'circle' && measureCircle) {
    var r = measureCircle.getRadius();
    resultEl.textContent = 'Radius: ' + formatDistance(r) + ' | Area: ' + formatArea(Math.PI * r * r);
    resultEl.style.display = 'block';
  }
}

function finishMeasure() {
  if (measureMode === 'line' && measureLine) measureLine.setStyle({ dashArray: null });
  else if (measureMode === 'polygon') {
    if (measureLine) { measureLayer.removeLayer(measureLine); measureLine = null; }
    if (measurePolygon) measurePolygon.setStyle({ dashArray: null });
  } else if (measureMode === 'circle') {
    if (measureCircleRadiusLine) { measureLayer.removeLayer(measureCircleRadiusLine); measureCircleRadiusLine = null; }
  }
  updateMeasureResult();
  stopMeasure();
  showToast('Measurement complete', 'success', 2000);
}

function undoMeasurePoint() {
  if (!measureActive) return;
  if (measureMode === 'line' || measureMode === 'polygon') {
    if (measureMarkers.length > 0) {
      measureLayer.removeLayer(measureMarkers.pop());
      if (measureMarkers.length === 0) {
        if (measureLine) { measureLayer.removeLayer(measureLine); measureLine = null; }
        if (measurePolygon) { measureLayer.removeLayer(measurePolygon); measurePolygon = null; }
        hidePointInfoPopup();
      } else {
        if (measureMode === 'line' && measureLine) { measureLine.setLatLngs(measureMarkers.map(function(m) { return m.getLatLng(); })); }
        else if (measureMode === 'polygon' && measurePolygon) { measurePolygon.setLatLngs(measureMarkers.map(function(m) { return m.getLatLng(); })); }
        var last = measureMarkers[measureMarkers.length - 1];
        if (last) showPointInfoPopup(last.getLatLng(), measureMarkers.length);
      }
    }
  } else if (measureMode === 'circle' && measureCircleCenter) {
    if (measureCircleMarker) measureLayer.removeLayer(measureCircleMarker);
    if (measureCircle) measureLayer.removeLayer(measureCircle);
    if (measureCircleRadiusLine) measureLayer.removeLayer(measureCircleRadiusLine);
    measureCircleMarker = null; measureCircle = null; measureCircleRadiusLine = null; measureCircleCenter = null;
    hidePointInfoPopup();
  }
  updateMeasureResult();
}

function clearMeasure() {
  measureLayer.clearLayers();
  measureMarkers = [];
  measureLine = null; measurePolygon = null; measureCircle = null;
  measureCircleCenter = null; measureCircleMarker = null; measureCircleRadiusLine = null;
  userCoordinateMarker = null;
  var resultEl = document.getElementById('measureResult');
  if (resultEl) { resultEl.textContent = ''; resultEl.style.display = 'none'; }
  hidePointInfoPopup();
}

function clearImportedKML() {
  importedLayer.clearLayers();
  showToast('Imported KML cleared', 'info');
}

function setMeasurementMode(mode) {
  measureMode = mode;
  clearMeasure();
  startMeasure();
  document.querySelectorAll('.measure-btn').forEach(function(btn) { btn.classList.remove('active'); });
  var btnId = 'measure' + mode.charAt(0).toUpperCase() + mode.slice(1) + 'Btn';
  var activeBtn = document.getElementById(btnId);
  if (activeBtn) activeBtn.classList.add('active');
}

/* ===============================
   EXPORT KML
   =============================== */
function exportMeasurementAsKML() {
  if (measureMarkers.length === 0) { showToast('No measurement to export.', 'error'); return; }
  var coords = measureMarkers.map(function(marker) { var ll = marker.getLatLng(); return [ll.lng, ll.lat, 0]; });
  var placemarkXml = '';
  var timestamp = new Date().toISOString();

  if (measureMode === 'circle') {
    var center = measureMarkers[0].getLatLng();
    var radius = measureCircle ? measureCircle.getRadius() : 0;
    placemarkXml = '<Placemark><name>Circle</name><description>Radius: ' + radius.toFixed(2) + ' m</description><Point><coordinates>' + center.lng + ',' + center.lat + ',0</coordinates></Point></Placemark>';
  } else if (measureMode === 'line') {
    var dist = computeDistance(measureMarkers.map(function(m) { return m.getLatLng(); }));
    var coordStr = coords.map(function(c) { return c[0] + ',' + c[1] + ',' + c[2]; }).join('\n      ');
    placemarkXml = '<Placemark><name>Distance</name><description>Total: ' + dist.toFixed(2) + ' m</description><Style><LineStyle><color>ff00ff00</color><width>2</width></LineStyle></Style><LineString><coordinates>\n      ' + coordStr + '\n      </coordinates></LineString></Placemark>';
  } else if (measureMode === 'polygon') {
    var area = computeArea(measureMarkers.map(function(m) { return m.getLatLng(); }));
    var ringCoords = coords.slice(); ringCoords.push(coords[0]);
    var coordStr = ringCoords.map(function(c) { return c[0] + ',' + c[1] + ',' + c[2]; }).join('\n        ');
    placemarkXml = '<Placemark><name>Area</name><description>Area: ' + area.toFixed(2) + ' m\u00B2</description><Style><PolyStyle><color>8000ff00</color><fill>1</fill></PolyStyle></Style><Polygon><outerBoundaryIs><LinearRing><coordinates>\n        ' + coordStr + '\n          </coordinates></LinearRing></outerBoundaryIs></Polygon></Placemark>';
  }

  var kmlStr = '<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2">\n<Document><name>Measurement Export</name><description>Exported ' + timestamp + '</description>\n' + placemarkXml + '\n</Document></kml>';
  var dataBlob = new Blob([kmlStr], { type: 'application/vnd.google-earth.kml+xml' });
  var url = URL.createObjectURL(dataBlob);
  var link = document.createElement('a');
  link.href = url; link.download = 'measurement_' + Date.now() + '.kml'; link.click();
  URL.revokeObjectURL(url);
  showToast('KML exported successfully!', 'success');
}

/* ===============================
   IMPORT GEOJSON/KML
   =============================== */
function parseGeoJSON(geojsonStr) {
  var data;
  try { data = JSON.parse(geojsonStr); } catch (e) { throw new Error('Invalid GeoJSON: ' + e.message); }
  if (!data || !data.features) throw new Error('GeoJSON must be a FeatureCollection.');
  var count = 0;
  data.features.forEach(function(feature) {
    if (!feature.geometry) return;
    var name = (feature.properties && feature.properties.name) || 'Feature ' + (count + 1);
    var geom = feature.geometry;
    if (geom.type === 'Point') {
      L.circleMarker([geom.coordinates[1], geom.coordinates[0]], { radius: 6, color: '#e74c3c', weight: 2, fillColor: '#fff', fillOpacity: 1 }).bindPopup(name).addTo(importedLayer);
      count++;
    } else if (geom.type === 'LineString' || geom.type === 'MultiLineString') {
      var latlngs = [];
      if (geom.type === 'LineString') latlngs = geom.coordinates.map(function(c) { return L.latLng(c[1], c[0]); });
      else geom.coordinates.forEach(function(line) { line.forEach(function(c) { latlngs.push(L.latLng(c[1], c[0])); }); });
      L.polyline(latlngs, { color: '#3498db', weight: 3, opacity: 0.8 }).bindPopup(name).addTo(importedLayer);
      count++;
    } else if (geom.type === 'Polygon' || geom.type === 'MultiPolygon') {
      var latlngs = [];
      if (geom.type === 'Polygon') latlngs = geom.coordinates[0].map(function(c) { return L.latLng(c[1], c[0]); });
      else geom.coordinates.forEach(function(poly) { poly[0].forEach(function(c) { latlngs.push(L.latLng(c[1], c[0])); }); });
      L.polygon(latlngs, { color: '#27ae60', weight: 2, fillColor: '#27ae60', fillOpacity: 0.2 }).bindPopup(name).addTo(importedLayer);
      count++;
    }
  });
  return count;
}

function parseKML(kmlString) {
  var parser = new DOMParser();
  var kmlDoc = parser.parseFromString(kmlString, 'text/xml');
  if (kmlDoc.parsererror) throw new Error('Invalid KML file');
  var placemarks = kmlDoc.getElementsByTagName('Placemark');
  Array.from(placemarks).forEach(function(pm) {
    var name = pm.getElementsByTagName('name')[0];
    var nameStr = name ? name.textContent : 'Feature';
    var point = pm.getElementsByTagName('Point')[0];
    var linestring = pm.getElementsByTagName('LineString')[0];
    var polygon = pm.getElementsByTagName('Polygon')[0];
    if (point) {
      var coords = point.getElementsByTagName('coordinates')[0].textContent.trim().split(',');
      L.circleMarker(L.latLng(parseFloat(coords[1]), parseFloat(coords[0])), { radius: 6, color: '#e74c3c', weight: 2, fillColor: '#fff', fillOpacity: 1 }).bindPopup(nameStr).addTo(importedLayer);
    } else if (linestring) {
      var coordsText = linestring.getElementsByTagName('coordinates')[0].textContent.trim();
      var latlngs = coordsText.split(/\s+/).map(function(p) { var parts = p.split(','); return L.latLng(parseFloat(parts[1]), parseFloat(parts[0])); }).filter(function(ll) { return !isNaN(ll.lat) && !isNaN(ll.lng); });
      L.polyline(latlngs, { color: '#3498db', weight: 2, opacity: 0.8 }).bindPopup(nameStr).addTo(importedLayer);
    } else if (polygon) {
      var outerRing = polygon.getElementsByTagName('outerBoundaryIs')[0];
      if (outerRing) {
        var coordsText = outerRing.getElementsByTagName('coordinates')[0].textContent.trim();
        var latlngs = coordsText.split(/\s+/).map(function(p) { var parts = p.split(','); return L.latLng(parseFloat(parts[1]), parseFloat(parts[0])); }).filter(function(ll) { return !isNaN(ll.lat) && !isNaN(ll.lng); });
        L.polygon(latlngs, { color: '#27ae60', weight: 2, fillColor: '#27ae60', fillOpacity: 0.2 }).bindPopup(nameStr).addTo(importedLayer);
      }
    }
  });
}

/* ===============================
   WIRE UP MEASUREMENT BUTTONS
   =============================== */
document.getElementById('measureLineBtn').addEventListener('click', function() { setMeasurementMode('line'); });
document.getElementById('measurePolygonBtn').addEventListener('click', function() { setMeasurementMode('polygon'); });
document.getElementById('measureCircleBtn').addEventListener('click', function() { setMeasurementMode('circle'); });
document.getElementById('measureUndoBtn').addEventListener('click', undoMeasurePoint);
document.getElementById('measureClearBtn').addEventListener('click', function() { clearMeasure(); stopMeasure(); });
document.getElementById('clearImportedKMLBtn').addEventListener('click', clearImportedKML);
document.getElementById('measureImportBtn').addEventListener('click', function() { document.getElementById('importFileInput').click(); });
document.getElementById('measureExportKMLBtn').addEventListener('click', exportMeasurementAsKML);

document.getElementById('importFileInput').addEventListener('change', function(e) {
  var files = Array.from(e.target.files || []);
  if (files.length === 0) return;
  var pending = files.length;
  files.forEach(function(file) {
    var reader = new FileReader();
    reader.onload = function(event) {
      try {
        var fileName = file.name.toLowerCase();
        if (fileName.endsWith('.kml')) {
          parseKML(event.target.result);
          showToast('Imported ' + file.name, 'success', 1500);
        } else if (fileName.endsWith('.geojson') || fileName.endsWith('.json')) {
          var count = parseGeoJSON(event.target.result);
          showToast('Imported ' + file.name + ' (' + count + ' features)', 'success', 1500);
        } else {
          showToast('Unsupported format: ' + file.name, 'error');
        }
      } catch (err) { showToast('Error importing ' + file.name + ': ' + err.message, 'error'); }
      pending--;
      if (pending === 0) {
        if (importedLayer.getLayers().length > 0) map.fitBounds(importedLayer.getBounds().pad(0.1));
        e.target.value = '';
      }
    };
    reader.readAsText(file);
  });
});

document.getElementById('measureInputCoordBtn').addEventListener('click', function() {
  var popup = document.getElementById('pointInfoPopup');
  if (popup) {
    popup.style.display = 'block';
    document.getElementById('popupTitle').textContent = 'Input Coordinate';
    document.getElementById('popupLat').textContent = '\u2014';
    document.getElementById('popupLng').textContent = '\u2014';
    document.getElementById('popupLatDMS').textContent = '\u2014';
    document.getElementById('popupLngDMS').textContent = '\u2014';
    document.getElementById('popupDistanceSection').style.display = 'none';
    document.getElementById('popupBearingSection').style.display = 'none';
    document.getElementById('popupPointNum').textContent = '\u2014';
    document.getElementById('popupTime').textContent = '\u2014';
    setTimeout(function() { document.getElementById('popupInputLat').focus(); }, 100);
  }
});

document.getElementById('plotCoordinateBtn').addEventListener('click', plotUserCoordinate);
document.getElementById('coordinateInputLat').addEventListener('keydown', function(e) { if (e.key === 'Enter') plotUserCoordinate(); });
document.getElementById('coordinateInputLng').addEventListener('keydown', function(e) { if (e.key === 'Enter') plotUserCoordinate(); });
document.getElementById('closeCoordinateInputBtn').addEventListener('click', function() { toggleCoordinateInputPanel(false); });

/* ===============================
   POINT INFO POPUP BUTTONS
   =============================== */
document.getElementById('popupCloseBtn').addEventListener('click', hidePointInfoPopup);
document.getElementById('popupZoomBtn').addEventListener('click', function() { map.setView([pointInfoPopupLat, pointInfoPopupLng], 16); });

document.getElementById('popupPlotCoordBtn').addEventListener('click', function() {
  var lat = parseDMS(document.getElementById('popupInputLat').value);
  var lng = parseDMS(document.getElementById('popupInputLng').value);
  if (lat === null || lng === null || isNaN(lat) || isNaN(lng)) { showToast('Invalid coordinates.', 'error'); return; }
  if (userCoordinateMarker) measureLayer.removeLayer(userCoordinateMarker);
  userCoordinateMarker = L.marker([lat, lng], {
    icon: L.icon({ iconUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-icon.png', iconSize: [25, 41], iconAnchor: [12, 41] })
  }).addTo(measureLayer).bindPopup('Coordinate: ' + lat.toFixed(6) + ', ' + lng.toFixed(6));
  map.setView([lat, lng], 15);
  showPointInfoPopup(L.latLng(lat, lng), 1);
  document.getElementById('popupInputLat').value = '';
  document.getElementById('popupInputLng').value = '';
  showToast('Coordinate plotted!', 'success');
});

document.getElementById('popupCancelCoordBtn').addEventListener('click', function() {
  document.getElementById('popupInputLat').value = '';
  document.getElementById('popupInputLng').value = '';
});

document.getElementById('popupInputLat').addEventListener('keydown', function(e) { if (e.key === 'Enter') document.getElementById('popupPlotCoordBtn').click(); });
document.getElementById('popupInputLng').addEventListener('keydown', function(e) { if (e.key === 'Enter') document.getElementById('popupPlotCoordBtn').click(); });

/* ===============================
   MEASURE PANEL CLOSE BUTTON
   =============================== */
document.getElementById('measurePanelClose').addEventListener('click', function() {
  document.getElementById('measurePanel').style.display = 'none';
  var chkMeasure = document.getElementById('chkMeasure');
  if (chkMeasure) chkMeasure.checked = false;
  stopMeasure();
});

/* ===============================
   BASEMAP SWITCHER (Sidebar)
   =============================== */
var basemapLayers = {
  googleHybrid: googleHybrid,
  googleStreets: googleStreets,
  satellite: satelliteMap,
  osm: osmMap,
  dark: darkMap
};

var savedBasemap = 'googleHybrid';
try {
  var storedBasemap = localStorage.getItem('cc_map_basemap_v1');
  if (storedBasemap && basemapLayers[storedBasemap]) savedBasemap = storedBasemap;
} catch (e) { /* use the default basemap */ }

var currentBasemap = basemapLayers[savedBasemap];
if (currentBasemap !== googleHybrid) {
  map.removeLayer(googleHybrid);
  currentBasemap.addTo(map);
}

document.querySelectorAll('input[name="basemap"]').forEach(function(radio) {
  radio.checked = radio.value === savedBasemap;
  radio.addEventListener('change', function() {
    var val = this.value;
    var selectedName = this.closest('.basemap-option').querySelector('.basemap-label').textContent.trim();
    try { localStorage.setItem('cc_map_basemap_v1', val); } catch (e) { /* basemap persistence is optional */ }
    if (basemapLayers[val] && basemapLayers[val] !== currentBasemap) {
      map.removeLayer(currentBasemap);
      currentBasemap = basemapLayers[val];
      currentBasemap.addTo(map);
      showToast('Basemap: ' + selectedName, 'info', 1500);
    }
  });
});

/* ===============================
   GEE LINKS
   =============================== */
var geeLinks = {
  ndvi: "https://swift-branch-391106.projects.earthengine.app/view/ndvi",
  evi: "https://swift-branch-391106.projects.earthengine.app/view/evi",
  rainfall: "https://swift-branch-391106.projects.earthengine.app/view/rainfallupdate",
  temperature: "https://swift-branch-391106.projects.earthengine.app/view/temp-application",
  vhi: "https://swift-branch-391106.projects.earthengine.app/view/vhi",
  tci: "https://swift-branch-391106.projects.earthengine.app/view/tci",
  vci: "https://swift-branch-391106.projects.earthengine.app/view/vci",
  forest_health: "https://swift-branch-391106.projects.earthengine.app/view/forest-health-index",
  plantation: "https://swift-branch-391106.projects.earthengine.app/view/landsuitability",
  fsi: "https://swift-branch-391106.projects.earthengine.app/view/forest-density-classification",
  fsi_alert: "https://swift-branch-391106.projects.earthengine.app/view/fire-alerts",
  lulc: "https://swift-branch-391106.projects.earthengine.app/view/central-chanda-lulc",
  Waterbody: "https://earthengine.app/view/VCI_APP_URL",
  Deforest_Loss_Gain: "https://swift-branch-391106.projects.earthengine.app/view/deforestation",
  FOREST_DROUGHT_STRESS_INDEX: "https://swift-branch-391106.projects.earthengine.app/view/forest-drought-stress-index",
  FOREST_GROWTH_RATE_INDEX: "https://swift-branch-391106.projects.earthengine.app/view/forest-growth-rate-index",
  Above_Ground_Biomass: "https://swift-branch-391106.projects.earthengine.app/view/above-ground-biomass",
  Below_Ground_Biomass: "https://swift-branch-391106.projects.earthengine.app/view/below-ground-biomass",
  canopy_height_models: "https://swift-branch-391106.projects.earthengine.app/view/canopy-height-model-chm"
};

function openGEELink(key) {
  if (geeLinks[key]) {
    window.open(geeLinks[key], "_blank");
    showToast('Opening ' + key.toUpperCase() + '...', 'info');
  } else {
    showToast('Unknown parameter.', 'error');
  }
}

function loadStaticLayer() {
  var staticMap = {
    "Soil_Depth": { layer: soilDepthLayer, file: "data/boundaries/Soil_Depth.geojson", color: "#f4a261", nameProp: "class", label: "Soil Depth", srcCrs: "EPSG:32643", fillOpacity: 0.5 },
    "Soil_Erosion": { layer: soilErosionLayer, file: "data/boundaries/Soil_Erosion.geojson", color: "#fd8d3c", nameProp: "descr", label: "Soil Erosion", srcCrs: "EPSG:32643", fillOpacity: 0.5 },
    "Soil_Slope": { layer: soilSlopeLayer, file: "data/boundaries/Soil_Slope.geojson", color: "#41b6c4", nameProp: "descr", label: "Soil Slope", srcCrs: "EPSG:32643", fillOpacity: 0.5 },
    "Soil_Productivity": { layer: soilProductivityLayer, file: "data/boundaries/Soil_Productivity.geojson", color: "#91cf60", nameProp: "prod_class", label: "Soil Productivity", srcCrs: "EPSG:32643", fillOpacity: 0.5 },
    "Soil_Texture": { layer: soilTextureLayer, file: "data/boundaries/Soil_Texture.geojson", color: "#74a9cf", nameProp: "descr", label: "Soil Texture", srcCrs: "EPSG:32643", fillOpacity: 0.5 }
  };

  var checked = Array.from(document.querySelectorAll('#staticPanel input.static-checkbox:checked')).map(function(cb){ return cb.getAttribute('data-val'); });
  if (checked.length === 0) {
    var val = document.getElementById('staticSelect') ? document.getElementById('staticSelect').value : '';
    if (val) checked = [val];
  }

  clearAllDropdownLayers();

  if (checked.length > 0) {
    var shouldZoomToSelection = !mapOverlayGroups.some(function(layer) { return map.hasLayer(layer); });
    checked.forEach(function(key){
      if (staticMap[key]) {
        var item = staticMap[key];
        if (item.layer.getLayers && item.layer.getLayers().length === 0) loadBoundaryLayer(item.file, item.layer, item.color, item.nameProp, item.label, true, item.srcCrs, item.fillOpacity, true);
        if (!map.hasLayer(item.layer)) map.addLayer(item.layer);
        showToast('Layer queued: ' + item.label, 'info');
      }
    });
    if (shouldZoomToSelection) zoomToVisibleLayers();
    updateLegend();
    showToast('Selected soil layers loaded.', 'success');
  } else {
    updateLegend();
    showToast('Please select at least one soil layer.', 'error');
  }
}

function clearStaticSelection() {
  var boxes = document.querySelectorAll('#staticPanel input.static-checkbox');
  boxes.forEach(function(cb){ cb.checked = false; });
  if (document.getElementById('staticSelect')) document.getElementById('staticSelect').value = '';
}


function clearAllDropdownLayers() {
  [waterbodyLayer, streamNetworkLayer, restHouseLayer, jogapursafariLayer, karwasafariLayer, fdcmLayer, kanhargaonWlsLayer, tenduUnitLayer, soilDepthLayer, soilErosionLayer, soilSlopeLayer, soilProductivityLayer, soilTextureLayer, rangeofficeLayer, roundofficeLayer, awcLayer, iwcLayer, fdwcLayer, sciLayer, otplLayer].forEach(function(layer) {
    if (map.hasLayer(layer)) map.removeLayer(layer);
    if (layer.clearLayers) layer.clearLayers();
  });
  updateLegend();
}

function loadPoiLayer() {
  var val = document.getElementById('poiSelect').value;
  var layerMap = { "waterbody": waterbodyLayer, "streamNetwork": streamNetworkLayer };
  clearAllDropdownLayers();
  if (!val || !layerMap[val]) {
    updateLegend();
    return;
  }

  if (val === 'waterbody' && waterbodyLayer.getLayers().length === 0) {
    loadPointLayer("data/boundaries/Waterbody_cc.geojson", waterbodyLayer, '<span>💧</span>', "Attribute", "Waterbody", true);
  }
  if (val === 'streamNetwork' && streamNetworkLayer.getLayers().length === 0) {
    loadBoundaryLayer("data/boundaries/Stream_Network.geojson", streamNetworkLayer, "deepskyblue", "ORD_STRA", "Stream Network", true, "EPSG:32644", 0.0, false);
  }

  map.addLayer(layerMap[val]);
  zoomToLayerIfFirstVisible(layerMap[val]);
  updateLegend();
  showToast('Layer loaded', 'success');
}

function loadOtherLayer() {
  var val = document.getElementById('otherSelect').value;
  var layerMap = { "fdcm": fdcmLayer, "kanhargaon": kanhargaonWlsLayer };
  clearAllDropdownLayers();
  if (!val || !layerMap[val]) {
    updateLegend();
    return;
  }

  if (val === 'fdcm' && fdcmLayer.getLayers().length === 0) {
    loadBoundaryLayer("data/boundaries/FDCM.geojson", fdcmLayer, "#795548", "FDCM", "FDCM Boundary", true, "EPSG:32644", 0.0, false);
  }
  if (val === 'kanhargaon' && kanhargaonWlsLayer.getLayers().length === 0) {
    loadBoundaryLayer("data/boundaries/Kanhargaon WLS.geojson", kanhargaonWlsLayer, "#4CAF50", "Name", "Kanhargaon WLS", true, "EPSG:32644", 0.0, false);
  }

  map.addLayer(layerMap[val]);
  zoomToLayerIfFirstVisible(layerMap[val]);
  updateLegend();
  showToast('Layer loaded', 'success');
}

function loadOfficeLayer() {
  var val = document.getElementById('officeSelect').value;
  var layerMap = { "rangeoffice": rangeofficeLayer, "roundoffice": roundofficeLayer, "restHouse": restHouseLayer };
  clearAllDropdownLayers();
  if (!val || !layerMap[val]) {
    updateLegend();
    return;
  }

  if (val === 'rangeoffice' && rangeofficeLayer.getLayers().length === 0) {
    loadPointLayer("data/boundaries/Range office Headquarters.geojson", rangeofficeLayer, '<span>🏢</span>', "Attribute", "Range Office Headquarters", true);
  }
  if (val === 'roundoffice' && roundofficeLayer.getLayers().length === 0) {
    loadPointLayer("data/boundaries/Round_Office_Headquarters.sbx.geojson", roundofficeLayer, '<span>🏠</span>', "Attribute", "Round Office", true);
  }
  if (val === 'restHouse' && restHouseLayer.getLayers().length === 0) { 
    loadPointLayer("data/boundaries/Rest House.geojson", restHouseLayer, '<span>🏡</span>', "Attribute", "Rest House", true);
  }

  map.addLayer(layerMap[val]);
  zoomToLayerIfFirstVisible(layerMap[val]);
  updateLegend();
  showToast('Layer loaded', 'success');
}

function loadSafariLayer() {
  var val = document.getElementById('safariSelect').value;
  var layerMap = { "jogapur": jogapursafariLayer, "karwa": karwasafariLayer };
  clearAllDropdownLayers();
  if (!val || !layerMap[val]) {
    updateLegend();
    return;
  }

  if (val === 'jogapur' && jogapursafariLayer.getLayers().length === 0) {
    loadBoundaryLayer("data/boundaries/Jogapur_Safari_Route.geojson", jogapursafariLayer, "#E91E63", "Name", "Jogapur Safari", true, "EPSG:32644", 0.0, false);
  }
  if (val === 'karwa' && karwasafariLayer.getLayers().length === 0) {
    loadBoundaryLayer("Karwa_Safari_Route.geojson", karwasafariLayer, "#E91E63", "Name", "Karwa Safari", true, "EPSG:32644", 0.0, false);
  }

  map.addLayer(layerMap[val]);
  zoomToLayerIfFirstVisible(layerMap[val]);
  updateLegend();
  showToast('Layer loaded', 'success');
}

function loadCoupe_plantationLayers() {
  var val = document.getElementById('Coupe_plantationSelect').value;
  var coupeMap = {
    "AWC": { layer: awcLayer, file: "data/boundaries/AWC_Coupe.geojson", color: "#17becf", nameProp: "Coupe_No", label: "AWC Plantation", srcCrs: "EPSG:4326", fillOpacity: 0.0 },
    "IWC": { layer: iwcLayer, file: "data/boundaries/IWC_Coupe.geojson", color: "#1f77b4", nameProp: "Coupe_No", label: "IWC Plantation", srcCrs: "EPSG:4326", fillOpacity: 0.0 },
    "FDWC": { layer: fdwcLayer, file: "data/boundaries/FDWC_Coupe.geojson", color: "#ff7f0e", nameProp: "Coupe_No", label: "FDWC Plantation", srcCrs: "EPSG:4326", fillOpacity: 0.0 },
    "SCI": { layer: sciLayer, file: "data/boundaries/SCI_Coupe.geojson", color: "#2ca02c", nameProp: "Coupe_No", label: "SCI Plantation", srcCrs: "EPSG:4326", fillOpacity: 0.0 },
    "OTPL": { layer: otplLayer, file: "data/boundaries/OTPL_Coupe.geojson", color: "#d62728", nameProp: "Coupe_No", label: "OTPL Plantation", srcCrs: "EPSG:4326", fillOpacity: 0.0 }
  };
  clearAllDropdownLayers();
  if (val && coupeMap[val]) {
    var item = coupeMap[val];
    if (item.layer.getLayers().length === 0) loadBoundaryLayer(item.file, item.layer, item.color, item.nameProp, item.label, false, item.srcCrs, item.fillOpacity, true, undefined, "ID");
    map.addLayer(item.layer);
    zoomToLayerIfFirstVisible(item.layer);
    updateLegend();
    showToast('Layer loaded: ' + item.label, 'success');
  } else { updateLegend(); }
}

/* ===============================
   DRAGGABLE PANELS
   =============================== */
function makeDraggable(el) {
  var pos1 = 0, pos2 = 0, pos3 = 0, pos4 = 0;
  var handle = el.querySelector('.measure-header') || el.querySelector('.popup-header') || el.querySelector('.report-header') || el.querySelector('h3') || el;
  handle.style.cursor = 'move';
  handle.onmousedown = dragMouseDown;
  handle.ontouchstart = dragTouchStart;

  function dragMouseDown(e) {
    e = e || window.event;
    e.preventDefault();
    pos3 = e.clientX; pos4 = e.clientY;
    document.onmouseup = closeDragElement;
    document.onmousemove = elementDrag;
  }

  function dragTouchStart(e) {
    var touch = e.touches[0];
    pos3 = touch.clientX; pos4 = touch.clientY;
    document.ontouchend = closeDragElement;
    document.ontouchmove = elementDragTouch;
  }

  function elementDrag(e) {
    e = e || window.event;
    e.preventDefault();
    pos1 = pos3 - e.clientX; pos2 = pos4 - e.clientY;
    pos3 = e.clientX; pos4 = e.clientY;
    el.style.top = (el.offsetTop - pos2) + "px";
    el.style.left = (el.offsetLeft - pos1) + "px";
    el.style.right = 'auto';
  }

  function elementDragTouch(e) {
    var touch = e.touches[0];
    pos1 = pos3 - touch.clientX; pos2 = pos4 - touch.clientY;
    pos3 = touch.clientX; pos4 = touch.clientY;
    el.style.top = (el.offsetTop - pos2) + "px";
    el.style.left = (el.offsetLeft - pos1) + "px";
    el.style.right = 'auto';
  }

  function closeDragElement() {
    document.onmouseup = null; document.onmousemove = null;
    document.ontouchend = null; document.ontouchmove = null;
  }
}

makeDraggable(document.getElementById('measurePanel'));
makeDraggable(document.getElementById('pointInfoPopup'));
L.DomEvent.disableClickPropagation(document.getElementById('measurePanel'));
L.DomEvent.disableClickPropagation(document.getElementById('pointInfoPopup'));
L.DomEvent.disableClickPropagation(document.getElementById('sidebar'));

// Disable right-click context menu on map and UI panels to discourage opening Inspect
// Allow context menu for form inputs and contentEditable elements
function preventContextMenu(e) {
  try {
    var target = e.target;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)) {
      return true;
    }
    e.preventDefault();
    e.stopPropagation();
    return false;
  } catch (err) { return false; }
}
document.addEventListener('contextmenu', preventContextMenu, true);
window.addEventListener('contextmenu', preventContextMenu, true);

// Ensure protected images also explicitly block contextmenu, mousedown and drag
function protectLogoImages() {
  try {
    var imgs = document.querySelectorAll('img.no-context');
    imgs.forEach(function(img) {
      img.setAttribute('draggable', 'false');
      img.addEventListener('contextmenu', function(ev) { ev.preventDefault(); ev.stopPropagation(); return false; }, true);
      img.addEventListener('mousedown', function(ev) { if (ev.button === 2) { ev.preventDefault(); ev.stopPropagation(); return false; } }, true);
      img.addEventListener('dragstart', function(ev) { ev.preventDefault(); ev.stopPropagation(); return false; }, true);
    });
  } catch (err) {}
}
// Run once on load and again after DOM ready
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', protectLogoImages); else protectLogoImages();

// Block common developer shortcuts (F12, Ctrl+Shift+I/C/J, Ctrl+U) while using the app
document.addEventListener('keydown', function(e) {
  // F12
  if (e.keyCode === 123) { e.preventDefault(); e.stopPropagation(); return; }
  // Ctrl+Shift+I / Ctrl+Shift+C / Ctrl+Shift+J
  if (e.ctrlKey && e.shiftKey && (e.key === 'I' || e.key === 'i' || e.key === 'C' || e.key === 'c' || e.key === 'J' || e.key === 'j')) {
    e.preventDefault();
    e.stopPropagation();
    return;
  }
  // Ctrl+U (view source)
  if (e.ctrlKey && (e.key === 'u' || e.key === 'U')) { e.preventDefault(); e.stopPropagation(); return; }
}, true);

/* ===============================
   KEYBOARD SHORTCUTS
   =============================== */
document.addEventListener('keydown', function(e) {
  // Escape: Close panels
  if (e.key === 'Escape') {
    hidePointInfoPopup();
    setSidebarCollapsed(true);
  }
});

/* ===============================
   ZOOM LEVEL INDICATOR
   =============================== */
var zoomValueEl = document.getElementById('zoomValue');
var zoomIndicator = document.getElementById('zoomIndicator');

function updateZoomIndicator() {
  var zoom = map.getZoom();
  zoomValueEl.textContent = zoom;
  // Brief highlight animation on zoom change
  zoomIndicator.style.transform = 'scale(1.05)';
  setTimeout(function() {
    zoomIndicator.style.transform = 'scale(1)';
  }, 200);
}

map.on('zoomend', updateZoomIndicator);
updateZoomIndicator();

/* ===============================
   KEYBOARD HINT (show briefly on idle)
   =============================== */
var kbdHint = document.getElementById('kbdHint');
var kbdHintTimer = null;

function showKbdHint() {
  kbdHint.classList.add('visible');
  clearTimeout(kbdHintTimer);
  kbdHintTimer = setTimeout(function() {
    kbdHint.classList.remove('visible');
  }, 4000);
}

// Show hint 3 seconds after page load, then auto-hide
setTimeout(showKbdHint, 3000);

// Show hint when mouse is idle for 8 seconds
var mouseIdleTimer = null;
document.addEventListener('mousemove', function() {
  clearTimeout(mouseIdleTimer);
  mouseIdleTimer = setTimeout(showKbdHint, 8000);
});

/* ===============================
   INITIAL WELCOME TOAST
   =============================== */
setTimeout(function() {
  showToast('Welcome to Central Chanda Geospatial Database', 'info', 4000);
}, 1000);

var offlineReadyPromise = window.offlineSupportReady || Promise.resolve(false);
offlineReadyPromise.then(function(isReady) {
  if (isReady) {
    showToast('Offline ready: boundary data cached. Basemap tiles cache as you browse.', 'success', 4500);
  } else {
    showToast('Offline setup needs HTTPS or localhost and a successful first online load.', 'warning', 5000);
  }
  if (typeof refreshOfflineStats === 'function') refreshOfflineStats();
});

function updateNetworkStatusUI() {
  var pill = document.getElementById('headerNetworkPill');
  var text = document.getElementById('headerNetworkText');
  var isOnline = navigator.onLine;
  if (pill && text) {
    pill.classList.toggle('offline', !isOnline);
    text.textContent = isOnline ? 'Online' : 'Offline';
  }
}

function refreshOfflineStats() {
  var statsEl = document.getElementById('offlineCacheStats');
  if (!statsEl || !window.chandaPWA || !window.chandaPWA.getOfflineStats) return;
  window.chandaPWA.getOfflineStats().then(function(stats) {
    if (!stats) {
      statsEl.textContent = 'Offline storage initializing...';
      return;
    }
    statsEl.textContent = 'Boundaries: ' + stats.dataCount + ' files • Map tiles: ' + stats.tileCount + ' cached';
  });
}

function computeTileUrlsForViewport(tileLayer, maxTiles) {
  var bounds = map.getBounds();
  var urls = [];
  var subdomains = (tileLayer.options && tileLayer.options.subdomains) || ['a', 'b', 'c'];

  function lng2tile(lon, z) { return Math.floor((lon + 180) / 360 * Math.pow(2, z)); }
  function lat2tile(lat, z) {
    var rad = lat * Math.PI / 180;
    return Math.floor((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2 * Math.pow(2, z));
  }

  for (var z = 10; z <= 16; z++) {
    var xMin = lng2tile(bounds.getWest(), z);
    var xMax = lng2tile(bounds.getEast(), z);
    var yMin = lat2tile(bounds.getNorth(), z);
    var yMax = lat2tile(bounds.getSouth(), z);

    for (var x = xMin; x <= xMax; x++) {
      for (var y = yMin; y <= yMax; y++) {
        if (urls.length >= maxTiles) return null;
        var s = subdomains[(Math.abs(x + y)) % subdomains.length];
        var url = tileLayer._url
          ? L.Util.template(tileLayer._url, { s: s, x: x, y: y, z: z, r: '' })
          : tileLayer.getTileUrl({ x: x, y: y, z: z, s: s });
        if (url) urls.push(url);
      }
    }
  }
  return urls;
}

function cacheCurrentAreaOffline() {
  if (!navigator.onLine) {
    showToast('Connect online briefly to download basemap tiles for this area.', 'warning', 4000);
    return;
  }
  if (Math.round(map.getZoom()) !== 16) {
    showToast('Zoom to level 16 and position the area you want to save, then tap Save Map Area Offline.', 'info', 5000);
    return;
  }
  if (!window.chandaPWA || !window.chandaPWA.cacheTileUrls) {
    showToast('Offline service worker is not active yet.', 'error');
    return;
  }
  var btn = document.getElementById('cacheMapAreaBtn');
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Saving tiles...';
  }
  function restoreSaveButton() {
    if (!btn) return;
    btn.disabled = false;
    btn.innerHTML = '<i class="fa-solid fa-cloud-arrow-down"></i> Save Map Area Offline (Zoom 16)';
  }

  var urls = computeTileUrlsForViewport(currentBasemap || googleHybrid, 650);
  if (!urls) {
    restoreSaveButton();
    showToast('This area is too large to save at once. Zoom in closer and save smaller areas.', 'warning', 5000);
    return;
  }
  window.chandaPWA.cacheTileUrls(urls).then(function(res) {
    restoreSaveButton();
    if (!res) {
      showToast('Could not reach offline cache worker.', 'error');
      return;
    }
    refreshOfflineStats();
    if (res.failed) {
      showToast('Saved ' + res.cachedNew + ' tiles; ' + res.failed + ' failed. Stay online and save again.', 'warning', 5000);
    } else {
      showToast('Saved ' + res.cachedNew + ' new map tiles (' + res.tileCount + ' total cached offline).', 'success', 4000);
    }
  }).catch(function(error) {
    restoreSaveButton();
    showToast('Could not save map tiles: ' + (error.message || error), 'error', 5000);
  });
}

(function wireUpEnhancedControls() {
  var appWasOffline = !navigator.onLine;
  updateNetworkStatusUI();
  window.addEventListener('online', function() {
    updateNetworkStatusUI();
    map.setMaxZoom(20);
    if (appWasOffline) {
      appWasOffline = false;
      showToast('Connection restored. Refreshing map information...', 'success', 3000);
      window.setTimeout(function() { window.location.reload(); }, 750);
    } else {
      showToast('Connection restored (Online mode).', 'success', 3000);
    }
  });
  window.addEventListener('offline', function() {
    appWasOffline = true;
    updateNetworkStatusUI();
    map.setMaxZoom(16);
    map.setZoom(16);
    showToast('Offline mode: zoom is limited to level 16. Saved map tiles and downloaded boundaries are available.', 'warning', 5000);
  });

  var reportPanel = document.getElementById('locationReportPanel');
  if (reportPanel) {
    makeDraggable(reportPanel);
    L.DomEvent.disableClickPropagation(reportPanel);
  }
  var repCloseBtn = document.getElementById('repCloseBtn');
  var repRefineBtn = document.getElementById('repRefineBtn');
  var repCopyBtn = document.getElementById('repCopyBtn');
  var repShareBtn = document.getElementById('repShareBtn');
  var repSaveCheckpointBtn = document.getElementById('repSaveCheckpointBtn');
  var cacheMapAreaBtn = document.getElementById('cacheMapAreaBtn');

  if (repCloseBtn) repCloseBtn.addEventListener('click', closeAccuracyReportPanel);
  if (repRefineBtn) repRefineBtn.addEventListener('click', refineGpsFix);
  if (repCopyBtn) repCopyBtn.addEventListener('click', copyLocationReport);
  if (repShareBtn) repShareBtn.addEventListener('click', shareOrExportLocationReport);
  if (repSaveCheckpointBtn) repSaveCheckpointBtn.addEventListener('click', saveLocationCheckpoint);
  if (cacheMapAreaBtn) cacheMapAreaBtn.addEventListener('click', cacheCurrentAreaOffline);

  refreshOfflineStats();
})();
