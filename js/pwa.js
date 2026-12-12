window.offlineSupportReady = Promise.resolve(false);

(function() {
  var deferredInstallPrompt = null;
  var DISMISS_KEY = 'cc_install_prompt_dismissed_at';

  function isStandaloneMode() {
    return (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) ||
      window.navigator.standalone === true;
  }

  function isIOSDevice() {
    return /iphone|ipad|ipod/i.test(window.navigator.userAgent || '');
  }

  function isMobileDevice() {
    return /android|iphone|ipad|ipod|mobile/i.test(window.navigator.userAgent || '') ||
      (window.matchMedia && window.matchMedia('(max-width: 768px)').matches);
  }

  function hasInstallQueryParam() {
    try {
      var params = new URLSearchParams(window.location.search);
      return params.get('install') === '1' || params.get('share') === '1';
    } catch (e) {
      return false;
    }
  }

  function wasRecentlyDismissed() {
    if (hasInstallQueryParam()) return false;
    try {
      var raw = localStorage.getItem(DISMISS_KEY);
      if (!raw) return false;
      var ageMs = Date.now() - parseInt(raw, 10);
      return ageMs < 12 * 60 * 60 * 1000; // 12 hours
    } catch (e) {
      return false;
    }
  }

  function markDismissed() {
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch (e) { /* ignore */ }
  }

  function sendSwMessage(payload) {
    return new Promise(function(resolve) {
      if (!('serviceWorker' in navigator)) {
        resolve(null);
        return;
      }
      navigator.serviceWorker.ready.then(function(reg) {
        var target = reg.active || navigator.serviceWorker.controller;
        if (!target) {
          resolve(null);
          return;
        }
        var channel = new MessageChannel();
        channel.port1.onmessage = function(event) {
          resolve(event.data || null);
        };
        setTimeout(function() { resolve(null); }, 15000);
        target.postMessage(payload, [channel.port2]);
      }).catch(function() {
        resolve(null);
      });
    });
  }

  function updateHeaderInstallButton() {
    var btn = document.getElementById('headerInstallBtn');
    if (!btn) return;
    if (isStandaloneMode()) {
      btn.style.display = 'none';
      return;
    }
    btn.style.display = 'inline-flex';
  }

  function updateInstallPromptUI() {
    var modal = document.getElementById('pwaInstallBanner');
    var actionBtn = document.getElementById('pwaInstallNowBtn');
    var hintEl = document.getElementById('pwaInstallHint');
    var iosSteps = document.getElementById('pwaIosSteps');
    if (!modal || !actionBtn || !hintEl || !iosSteps) return;

    if (isStandaloneMode()) {
      modal.classList.remove('open');
      updateHeaderInstallButton();
      return;
    }

    iosSteps.style.display = 'none';
    actionBtn.style.display = 'inline-flex';

    if (!window.isSecureContext) {
      hintEl.textContent = 'Mobile installation and offline mode require HTTPS (or localhost). You can still use the app online in your browser.';
      actionBtn.innerHTML = '<i class="fa-solid fa-circle-info"></i> How to Install';
      return;
    }

    if (deferredInstallPrompt) {
      hintEl.textContent = 'Install Central Chanda Forest App on your mobile home screen for one-tap launch and full offline access.';
      actionBtn.innerHTML = '<i class="fa-solid fa-download"></i> Install App Now';
      return;
    }

    if (isIOSDevice()) {
      hintEl.textContent = 'Add this app to your iPhone/iPad Home Screen for full-screen GPS and offline boundary maps.';
      iosSteps.style.display = 'block';
      actionBtn.style.display = 'none';
      return;
    }

    hintEl.textContent = 'Install this app on your phone for offline boundary maps and live GPS accuracy reports.';
    actionBtn.innerHTML = '<i class="fa-solid fa-mobile-screen-button"></i> Install App';
  }

  function showInstallPrompt(force) {
    var modal = document.getElementById('pwaInstallBanner');
    if (!modal || isStandaloneMode()) return false;
    if (!force && wasRecentlyDismissed()) return false;
    updateInstallPromptUI();
    modal.classList.add('open');
    if (window.chandaAuth && typeof window.chandaAuth.setDeferredForInstall === 'function') {
      window.chandaAuth.setDeferredForInstall(true);
    }
    return true;
  }

  function hideInstallPrompt(remember) {
    var modal = document.getElementById('pwaInstallBanner');
    if (modal) modal.classList.remove('open');
    if (remember) markDismissed();
    if (window.chandaAuth && typeof window.chandaAuth.setDeferredForInstall === 'function') {
      window.chandaAuth.setDeferredForInstall(false);
    }
  }

  async function triggerInstall() {
    if (deferredInstallPrompt) {
      try {
        deferredInstallPrompt.prompt();
        var choice = await deferredInstallPrompt.userChoice;
        deferredInstallPrompt = null;
        updateInstallPromptUI();
        if (choice && choice.outcome === 'accepted') {
          hideInstallPrompt(true);
          if (typeof showToast === 'function') {
            showToast('App installation started!', 'success', 3500);
          }
          return true;
        }
        return false;
      } catch (err) {
        console.warn('Install prompt failed:', err);
      }
    }

    updateInstallPromptUI();
    var modal = document.getElementById('pwaInstallBanner');
    var iosSteps = document.getElementById('pwaIosSteps');
    var hintEl = document.getElementById('pwaInstallHint');
    if (modal) modal.classList.add('open');
    if (!window.isSecureContext) {
      if (typeof showToast === 'function') {
        showToast('Open this link over HTTPS to install as a mobile app.', 'info', 4500);
      }
    } else if (isIOSDevice() && iosSteps) {
      iosSteps.style.display = 'block';
    } else if (hintEl) {
      hintEl.textContent = 'Tap your browser menu (⋮) and choose "Install app" or "Add to Home screen".';
    }
    return false;
  }

  function getShareUrl() {
    var url = new URL(window.location.href);
    url.searchParams.set('install', '1');
    return url.toString();
  }

  async function shareAppLink() {
    var shareUrl = getShareUrl();
    var shareData = {
      title: 'Central Chanda Forest Map',
      text: 'Open this link to install the Central Chanda Forest Guard GIS app (works online & offline):',
      url: shareUrl
    };
    if (navigator.share) {
      try {
        await navigator.share(shareData);
        if (typeof showToast === 'function') showToast('App install link shared!', 'success');
        return;
      } catch (err) {
        if (err && err.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(shareUrl);
      if (typeof showToast === 'function') showToast('Install link copied! Share it on WhatsApp or SMS.', 'success', 4000);
    } catch (err) {
      window.prompt('Copy and share this install link:', shareUrl);
    }
  }

  if ('serviceWorker' in navigator) {
    window.offlineSupportReady = navigator.serviceWorker.register('./service-worker.js').then(function(registration) {
      if (registration.active) return true;
      var worker = registration.installing || registration.waiting;
      if (!worker) return navigator.serviceWorker.ready.then(function() { return true; });
      return new Promise(function(resolve, reject) {
        function checkWorkerState() {
          if (worker.state === 'activated') resolve(true);
          else if (worker.state === 'redundant') reject(new Error('The offline service worker did not activate.'));
        }
        worker.addEventListener('statechange', checkWorkerState);
        checkWorkerState();
      });
    }).catch(function(error) {
      console.error('Offline support could not be initialized.', error);
      return false;
    });
  }

  window.addEventListener('beforeinstallprompt', function(event) {
    event.preventDefault();
    deferredInstallPrompt = event;
    updateHeaderInstallButton();
    updateInstallPromptUI();
    // Directly ask user to install when they open the shared link
    if (isMobileDevice() || hasInstallQueryParam()) {
      showInstallPrompt(hasInstallQueryParam());
    }
  });

  window.addEventListener('appinstalled', function() {
    deferredInstallPrompt = null;
    hideInstallPrompt(true);
    updateHeaderInstallButton();
    if (typeof showToast === 'function') {
      showToast('App installed! Please login with your authorized mobile number.', 'success', 4000);
    }
  });

  document.addEventListener('DOMContentLoaded', function() {
    updateHeaderInstallButton();
    updateInstallPromptUI();

    var installNowBtn = document.getElementById('pwaInstallNowBtn');
    var installLaterBtn = document.getElementById('pwaInstallLaterBtn');
    var installCloseBtn = document.getElementById('pwaInstallCloseBtn');
    var headerInstallBtn = document.getElementById('headerInstallBtn');
    var headerShareBtn = document.getElementById('headerShareBtn');
    var sidebarShareBtn = document.getElementById('sidebarShareBtn');
    var sidebarInstallBtn = document.getElementById('sidebarInstallBtn');

    if (installNowBtn) installNowBtn.addEventListener('click', triggerInstall);
    if (installLaterBtn) installLaterBtn.addEventListener('click', function() { hideInstallPrompt(true); });
    if (installCloseBtn) installCloseBtn.addEventListener('click', function() { hideInstallPrompt(true); });
    if (headerInstallBtn) headerInstallBtn.addEventListener('click', function() { showInstallPrompt(true); });
    if (sidebarInstallBtn) sidebarInstallBtn.addEventListener('click', function() { showInstallPrompt(true); });
    if (headerShareBtn) headerShareBtn.addEventListener('click', shareAppLink);
    if (sidebarShareBtn) sidebarShareBtn.addEventListener('click', shareAppLink);

    // Show install prompt FIRST when user opens the shared link (if not already installed)
    if (!isStandaloneMode() && (hasInstallQueryParam() || isMobileDevice())) {
      var opened = showInstallPrompt(hasInstallQueryParam());
      if (!opened && window.chandaAuth && typeof window.chandaAuth.setDeferredForInstall === 'function') {
        window.chandaAuth.setDeferredForInstall(false);
      }
    }
  });

  window.chandaPWA = {
    isStandalone: isStandaloneMode,
    canDirectPrompt: function() { return Boolean(deferredInstallPrompt); },
    showInstallPrompt: showInstallPrompt,
    triggerInstall: triggerInstall,
    shareAppLink: shareAppLink,
    getShareUrl: getShareUrl,
    getOfflineStats: function() { return sendSwMessage({ type: 'GET_OFFLINE_STATS' }); },
    cacheTileUrls: function(urls) { return sendSwMessage({ type: 'CACHE_TILE_URLS', urls: urls }); },
    clearTileCache: function() { return sendSwMessage({ type: 'CLEAR_TILE_CACHE' }); }
  };
})();
