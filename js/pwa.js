window.offlineSupportReady = Promise.resolve(false);

(function() {
  var deferredInstallPrompt = null;
  var serviceWorkerRegistration = null;
  var controlledAtStartup = Boolean(navigator.serviceWorker && navigator.serviceWorker.controller);
  var reloadingForWorkerUpdate = false;

  function reloadAfterWorkerUpdate() {
    if (!controlledAtStartup || reloadingForWorkerUpdate) return;
    reloadingForWorkerUpdate = true;
    window.location.reload();
  }

  function checkForServiceWorkerUpdate() {
    if (!serviceWorkerRegistration || !navigator.onLine) return;
    serviceWorkerRegistration.update().catch(function(error) {
      console.error('Application update check failed.', error);
    });
  }

  function isStandaloneMode() {
    return (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) ||
      window.navigator.standalone === true;
  }

  function isIOSDevice() {
    return /iphone|ipad|ipod/i.test(window.navigator.userAgent || '');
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
    btn.style.display = isStandaloneMode() ? 'none' : 'inline-flex';
  }

  function updateInstallPromptUI() {
    var modal = document.getElementById('pwaInstallBanner');
    var actionBtn = document.getElementById('pwaInstallNowBtn');
    var hintEl = document.getElementById('pwaInstallHint');
    var iosSteps = document.getElementById('pwaIosSteps');
    var manualSteps = document.getElementById('pwaManualSteps');
    if (!modal || !actionBtn || !hintEl || !iosSteps) return;

    if (isStandaloneMode()) {
      modal.classList.remove('open');
      updateHeaderInstallButton();
      if (window.chandaAuth && typeof window.chandaAuth.setDeferredForInstall === 'function') {
        window.chandaAuth.setDeferredForInstall(false);
      }
      return;
    }

    iosSteps.style.display = 'none';
    if (manualSteps) manualSteps.style.display = 'none';
    actionBtn.style.display = 'inline-flex';

    if (!window.isSecureContext) {
      hintEl.textContent = 'Mobile app installation requires HTTPS. Open the HTTPS link to install this app.';
      actionBtn.style.display = 'none';
      return;
    }

    if (deferredInstallPrompt) {
      hintEl.textContent = 'Install Central Chanda Forest App on your device to continue to Authorized Mobile OTP Login.';
      actionBtn.innerHTML = '<i class="fa-solid fa-download"></i> Install App';
      return;
    }

    if (isIOSDevice()) {
      hintEl.textContent = 'Install this app on your iPhone/iPad, then open it from your Home Screen to login.';
      iosSteps.style.display = 'flex';
      actionBtn.style.display = 'none';
      return;
    }

    hintEl.textContent = 'Install Central Chanda Forest App on your phone. After installing, open the app from your Home Screen to login.';
    actionBtn.innerHTML = '<i class="fa-solid fa-download"></i> Install App';
    if (manualSteps) manualSteps.style.display = 'flex';
  }

  function showInstallOnlyScreen() {
    var modal = document.getElementById('pwaInstallBanner');
    if (!modal || isStandaloneMode()) return false;
    updateInstallPromptUI();
    modal.classList.add('open');
    if (window.chandaAuth && typeof window.chandaAuth.setDeferredForInstall === 'function') {
      window.chandaAuth.setDeferredForInstall(true);
    }
    return true;
  }

  async function triggerInstall() {
    if (deferredInstallPrompt) {
      try {
        deferredInstallPrompt.prompt();
        var choice = await deferredInstallPrompt.userChoice;
        deferredInstallPrompt = null;
        updateInstallPromptUI();
        if (choice && choice.outcome === 'accepted') {
          if (typeof showToast === 'function') {
            showToast('Installing app... Open it from your Home Screen to login.', 'success', 4500);
          }
          return true;
        }
        return false;
      } catch (err) {
        console.warn('Install prompt failed:', err);
      }
    }

    updateInstallPromptUI();
    var manualSteps = document.getElementById('pwaManualSteps');
    if (!isIOSDevice() && manualSteps) {
      manualSteps.style.display = 'flex';
    }
    if (typeof showToast === 'function') {
      showToast('Tap your browser menu (⋮) and choose "Install app" or "Add to Home screen".', 'info', 4500);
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
      text: 'Open this link to install the Central Chanda Forest Guard GIS app:',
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
    navigator.serviceWorker.addEventListener('controllerchange', reloadAfterWorkerUpdate);
    window.addEventListener('online', checkForServiceWorkerUpdate);
    window.setInterval(checkForServiceWorkerUpdate, 30 * 60 * 1000);

    window.offlineSupportReady = navigator.serviceWorker.register('./service-worker.js').then(function(registration) {
      serviceWorkerRegistration = registration;
      checkForServiceWorkerUpdate();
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
    if (!isStandaloneMode()) {
      showInstallOnlyScreen();
    }
  });

  window.addEventListener('appinstalled', function() {
    deferredInstallPrompt = null;
    updateHeaderInstallButton();
    var modal = document.getElementById('pwaInstallBanner');
    if (modal) modal.classList.remove('open');
    if (window.chandaAuth && typeof window.chandaAuth.markAppInstalled === 'function') {
      window.chandaAuth.markAppInstalled();
    }
    if (typeof showToast === 'function') {
      showToast('App installed! Login with your authorized mobile number.', 'success', 4000);
    }
  });

  document.addEventListener('DOMContentLoaded', function() {
    updateHeaderInstallButton();
    updateInstallPromptUI();

    var installNowBtn = document.getElementById('pwaInstallNowBtn');
    var headerInstallBtn = document.getElementById('headerInstallBtn');
    var headerShareBtn = document.getElementById('headerShareBtn');
    var sidebarShareBtn = document.getElementById('sidebarShareBtn');
    var sidebarInstallBtn = document.getElementById('sidebarInstallBtn');

    if (installNowBtn) installNowBtn.addEventListener('click', triggerInstall);
    if (headerInstallBtn) headerInstallBtn.addEventListener('click', showInstallOnlyScreen);
    if (sidebarInstallBtn) sidebarInstallBtn.addEventListener('click', showInstallOnlyScreen);
    if (headerShareBtn) headerShareBtn.addEventListener('click', shareAppLink);
    if (sidebarShareBtn) sidebarShareBtn.addEventListener('click', shareAppLink);

    // When opened via link in browser (not installed yet), ONLY show App Install option
    if (!isStandaloneMode()) {
      showInstallOnlyScreen();
    } else if (window.chandaAuth && typeof window.chandaAuth.setDeferredForInstall === 'function') {
      window.chandaAuth.setDeferredForInstall(false);
    }
  });

  window.chandaPWA = {
    isStandalone: isStandaloneMode,
    canDirectPrompt: function() { return Boolean(deferredInstallPrompt); },
    showInstallPrompt: showInstallOnlyScreen,
    triggerInstall: triggerInstall,
    shareAppLink: shareAppLink,
    getShareUrl: getShareUrl,
    getOfflineStats: function() { return sendSwMessage({ type: 'GET_OFFLINE_STATS' }); },
    cacheTileUrls: function(urls) { return sendSwMessage({ type: 'CACHE_TILE_URLS', urls: urls }); },
    clearTileCache: function() { return sendSwMessage({ type: 'CLEAR_TILE_CACHE' }); }
  };
})();
