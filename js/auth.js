(function() {
  var SESSION_KEY = 'cc_auth_session_v2';
  var TAB_SESSION_KEY = 'cc_auth_tab_session_v2';
  var authListeners = [];
  var currentSession = null;
  var deferredForInstall = false;
  var appInstalledInTab = false;
  var pendingMobile = '';
  var pendingOtpToken = '';
  var resendCooldownTimer = null;
  var resendSecondsLeft = 0;

  function normalizeMobile(raw) {
    var digits = String(raw || '').replace(/\D/g, '');
    if (digits.length === 12 && digits.indexOf('91') === 0) digits = digits.slice(2);
    else if (digits.length === 11 && digits.indexOf('0') === 0) digits = digits.slice(1);
    else if (digits.length > 10 && digits.indexOf('91') === 0) digits = digits.slice(-10);
    return digits;
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function loadStoredSession() {
    try {
      var tabRaw = sessionStorage.getItem(TAB_SESSION_KEY);
      if (tabRaw) {
        var tabSess = JSON.parse(tabRaw);
        if (tabSess && tabSess.user && tabSess.user.mobile) return tabSess;
      }
    } catch (e) { /* ignore */ }

    try {
      var raw = localStorage.getItem(SESSION_KEY);
      if (!raw) return null;
      var sess = JSON.parse(raw);
      if (sess && sess.user && sess.user.mobile) return sess;
    } catch (e) { /* ignore */ }
    return null;
  }

  function persistSession(session, rememberOffline) {
    currentSession = session;
    try {
      sessionStorage.setItem(TAB_SESSION_KEY, JSON.stringify(session));
      if (rememberOffline) {
        localStorage.setItem(SESSION_KEY, JSON.stringify(session));
      } else {
        localStorage.removeItem(SESSION_KEY);
      }
    } catch (e) { /* ignore */ }
    notifyAuthListeners();
  }

  function clearSession() {
    currentSession = null;
    try {
      sessionStorage.removeItem(TAB_SESSION_KEY);
      localStorage.removeItem(SESSION_KEY);
    } catch (e) { /* ignore */ }
    notifyAuthListeners();
  }

  function notifyAuthListeners() {
    var user = currentSession ? currentSession.user : null;
    authListeners.forEach(function(fn) {
      try { fn(user, currentSession); } catch (e) { /* ignore */ }
    });
  }

  function fetchWithTimeout(url, options, timeoutMs) {
    if (typeof AbortController === 'undefined') return fetch(url, options);
    var controller = new AbortController();
    var timer = setTimeout(function() { controller.abort(); }, timeoutMs || 6000);
    var opts = Object.assign({}, options || {}, { signal: controller.signal });
    return fetch(url, opts).finally(function() { clearTimeout(timer); });
  }

  async function postAuthJson(endpoint, body) {
    if (!navigator.onLine) {
      throw new Error('You are currently offline. Connect to internet to verify your mobile number and receive OTP.');
    }
    var res;
    try {
      res = await fetchWithTimeout(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      }, 25000);
    } catch (err) {
      if (err && err.name === 'AbortError') {
        throw new Error('The authentication server took too long to respond. Check your connection and try again.');
      }
      throw new Error('Unable to reach authentication server. Check your connection and try again.');
    }

    if (res.status === 404 || res.status === 405 || res.status === 501) {
      throw new Error('Authentication server is required to check the User Login Datasheet and send OTP.');
    }

    var data = await res.json().catch(function() { return {}; });
    if (!res.ok) {
      throw new Error(data.error || ('Request failed (HTTP ' + res.status + ')'));
    }
    return data;
  }

  function setAuthMessage(msg, type) {
    var box = document.getElementById('authFeedback');
    if (!box) return;
    if (!msg) {
      box.style.display = 'none';
      box.textContent = '';
      return;
    }
    box.style.display = 'block';
    box.className = 'auth-feedback ' + (type || 'info');
    box.textContent = msg;
  }

  function setStep(step) {
    var mobileForm = document.getElementById('authMobileForm');
    var otpForm = document.getElementById('authOtpForm');
    var demoBanner = document.getElementById('authDemoOtpNotice');
    var isOtp = step === 'otp';
    if (mobileForm) mobileForm.style.display = isOtp ? 'none' : 'flex';
    if (otpForm) otpForm.style.display = isOtp ? 'flex' : 'none';
    if (!isOtp && demoBanner) {
      demoBanner.style.display = 'none';
      demoBanner.textContent = '';
    }
  }

  function startResendCooldown(seconds) {
    clearInterval(resendCooldownTimer);
    resendSecondsLeft = seconds || 30;
    var btn = document.getElementById('authResendOtpBtn');
    if (!btn) return;
    btn.disabled = true;
    btn.textContent = 'Resend OTP (' + resendSecondsLeft + 's)';
    resendCooldownTimer = setInterval(function() {
      resendSecondsLeft--;
      if (resendSecondsLeft <= 0) {
        clearInterval(resendCooldownTimer);
        btn.disabled = false;
        btn.textContent = 'Resend OTP';
      } else {
        btn.textContent = 'Resend OTP (' + resendSecondsLeft + 's)';
      }
    }, 1000);
  }

  function isInstallBannerOpen() {
    var banner = document.getElementById('pwaInstallBanner');
    return Boolean(banner && banner.classList.contains('open'));
  }

  function renderAuthUI() {
    var overlay = document.getElementById('authOverlay');
    var headerBadge = document.getElementById('headerUserBadge');
    var headerUserName = document.getElementById('headerUserName');
    var sidebarUserInfo = document.getElementById('sidebarUserInfo');
    var user = currentSession ? currentSession.user : null;
    var inStandalone = (window.chandaPWA && typeof window.chandaPWA.isStandalone === 'function')
      ? window.chandaPWA.isStandalone()
      : ((window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone === true);

    if (overlay) {
      // Only show login screen once installed (standalone mode or right after appinstalled), never over browser install screen
      var canShowAuth = inStandalone || appInstalledInTab;
      var shouldShowLogin = canShowAuth && !user && !deferredForInstall && !isInstallBannerOpen();
      overlay.classList.toggle('open', shouldShowLogin);
    }

    if (headerBadge && headerUserName) {
      if (user) {
        headerBadge.style.display = 'inline-flex';
        headerUserName.textContent = user.fullName || user.mobile;
      } else {
        headerBadge.style.display = 'none';
      }
    }

    if (sidebarUserInfo) {
      if (user) {
        var metaParts = [user.designation || 'Forest Guard', 'Mobile: ' + user.mobile];
        if (user.beat) metaParts.push('Beat: ' + user.beat);
        else if (user.range) metaParts.push('Range: ' + user.range);
        sidebarUserInfo.innerHTML =
          '<div class="user-card-name">' + escapeHtml(user.fullName || user.mobile) + '</div>' +
          '<div class="user-card-meta">' + escapeHtml(metaParts.join(' • ')) + '</div>';
      } else {
        sidebarUserInfo.innerHTML = '<div class="user-card-meta">Not signed in</div>';
      }
    }
  }

  async function requestOtpForMobile(mobileRaw) {
    var mobile = normalizeMobile(mobileRaw);
    if (mobile.length < 10) {
      throw new Error('Enter a valid 10-digit mobile number.');
    }

    var res = await postAuthJson('/api/auth/send-otp', { mobile: mobile });
    pendingMobile = res.mobile || mobile;
    pendingOtpToken = res.otpToken || '';

    var sentLabel = document.getElementById('authOtpSentTo');
    if (sentLabel) {
      sentLabel.textContent = 'OTP sent to ' + pendingMobile + (res.fullName ? ' (' + res.fullName + ')' : '');
    }

    var demoBanner = document.getElementById('authDemoOtpNotice');
    if (demoBanner) {
      if (res.deliveryMode === 'demo' && res.demoOtp) {
        demoBanner.style.display = 'block';
        demoBanner.innerHTML = '<i class="fa-solid fa-key"></i> Local/Demo SMS mode — Your OTP is: <strong>' + escapeHtml(res.demoOtp) + '</strong>';
      } else {
        demoBanner.style.display = 'none';
        demoBanner.textContent = '';
      }
    }

    setStep('otp');
    startResendCooldown(30);
    setAuthMessage('Mobile number verified in datasheet. Enter the 6-digit OTP to continue.', 'info');
    var otpInput = document.getElementById('loginOtpInput');
    if (otpInput) {
      otpInput.value = '';
      setTimeout(function() { otpInput.focus(); }, 100);
    }
    return res;
  }

  async function verifyOtpAndLogin(otpRaw, rememberOffline) {
    var otp = String(otpRaw || '').replace(/\D/g, '');
    if (!pendingMobile || pendingMobile.length < 10) {
      throw new Error('Enter your mobile number first.');
    }
    if (otp.length !== 6) {
      throw new Error('Enter the 6-digit OTP.');
    }

    var res = await postAuthJson('/api/auth/verify-otp', {
      mobile: pendingMobile,
      otp: otp,
      otpToken: pendingOtpToken
    });

    if (!res || !res.user || !res.token) {
      throw new Error('Invalid authentication response from server.');
    }

    var session = {
      user: res.user,
      token: res.token,
      rememberOffline: Boolean(rememberOffline),
      loggedInAt: Date.now()
    };
    persistSession(session, rememberOffline);
    setStep('mobile');
    setAuthMessage('');
    renderAuthUI();
    return session;
  }

  function initAuthUI() {
    currentSession = loadStoredSession();
    renderAuthUI();

    var modeHint = document.getElementById('authModeHint');
    function updateModeHint() {
      if (!modeHint) return;
      if (navigator.onLine) {
        modeHint.innerHTML = '<i class="fa-solid fa-shield-check"></i> Only mobile numbers registered in the datasheet can receive OTP &amp; login.';
      } else {
        modeHint.innerHTML = '<i class="fa-solid fa-plane-slash"></i> Offline Mode: Connect online once for OTP login; afterwards your session stays active offline.';
      }
    }
    updateModeHint();
    window.addEventListener('online', updateModeHint);
    window.addEventListener('offline', updateModeHint);

    // Re-check datasheet permission in background when online (never logs out on offline/network error)
    if (currentSession && currentSession.token && navigator.onLine) {
      fetchWithTimeout('/api/auth/me', {
        headers: { 'Authorization': 'Bearer ' + currentSession.token }
      }, 4500).then(function(res) {
        if (res.status === 401) {
          clearSession();
          renderAuthUI();
          if (typeof showToast === 'function') {
            showToast('Your session expired or mobile access was updated. Please login again.', 'warning', 4500);
          }
        } else if (res.ok) {
          return res.json().then(function(data) {
            if (data && data.user) {
              currentSession.user = data.user;
              persistSession(currentSession, currentSession.rememberOffline);
              renderAuthUI();
            }
          });
        }
      }).catch(function() { /* keep offline session */ });
    }

    var mobileForm = document.getElementById('authMobileForm');
    var otpForm = document.getElementById('authOtpForm');
    var changeNumberBtn = document.getElementById('authChangeNumberBtn');
    var resendBtn = document.getElementById('authResendOtpBtn');
    var logoutBtn = document.getElementById('headerLogoutBtn');
    var sidebarLogoutBtn = document.getElementById('sidebarLogoutBtn');

    if (mobileForm) {
      mobileForm.addEventListener('submit', async function(e) {
        e.preventDefault();
        var btn = document.getElementById('authSendOtpBtn');
        var mobileInput = document.getElementById('loginMobileNumber');
        setAuthMessage('');
        if (btn) btn.disabled = true;
        try {
          await requestOtpForMobile(mobileInput ? mobileInput.value : '');
        } catch (err) {
          setAuthMessage(err.message || 'Unable to send OTP.', 'error');
        } finally {
          if (btn) btn.disabled = false;
        }
      });
    }

    if (otpForm) {
      otpForm.addEventListener('submit', async function(e) {
        e.preventDefault();
        var btn = document.getElementById('authVerifyOtpBtn');
        var otpInput = document.getElementById('loginOtpInput');
        var rememberEl = document.getElementById('loginRememberOffline');
        var remember = rememberEl ? rememberEl.checked : true;
        setAuthMessage('');
        if (btn) btn.disabled = true;
        try {
          var sess = await verifyOtpAndLogin(otpInput ? otpInput.value : '', remember);
          if (typeof showToast === 'function') {
            showToast('Welcome, ' + (sess.user.fullName || sess.user.mobile), 'success', 3500);
          }
        } catch (err) {
          setAuthMessage(err.message || 'OTP verification failed.', 'error');
        } finally {
          if (btn) btn.disabled = false;
        }
      });
    }

    if (changeNumberBtn) {
      changeNumberBtn.addEventListener('click', function() {
        clearInterval(resendCooldownTimer);
        setStep('mobile');
        setAuthMessage('');
        var mobileInput = document.getElementById('loginMobileNumber');
        if (mobileInput) mobileInput.focus();
      });
    }

    if (resendBtn) {
      resendBtn.addEventListener('click', async function() {
        if (!pendingMobile) return;
        setAuthMessage('');
        resendBtn.disabled = true;
        try {
          await requestOtpForMobile(pendingMobile);
        } catch (err) {
          resendBtn.disabled = false;
          setAuthMessage(err.message || 'Could not resend OTP.', 'error');
        }
      });
    }

    function handleLogout() {
      if (!navigator.onLine) {
        var confirmed = window.confirm('You are currently offline. Signing out requires an internet connection to request a new OTP. Sign out anyway?');
        if (!confirmed) return;
      }
      clearSession();
      setStep('mobile');
      setAuthMessage('');
      renderAuthUI();
      if (typeof showToast === 'function') {
        showToast('Signed out. Enter your authorized mobile number to login.', 'info', 3000);
      }
    }

    if (logoutBtn) logoutBtn.addEventListener('click', handleLogout);
    if (sidebarLogoutBtn) sidebarLogoutBtn.addEventListener('click', handleLogout);
  }

  document.addEventListener('DOMContentLoaded', initAuthUI);

  window.chandaAuth = {
    isAuthenticated: function() { return Boolean(currentSession && currentSession.user); },
    getCurrentUser: function() { return currentSession ? currentSession.user : null; },
    getSession: function() { return currentSession; },
    setDeferredForInstall: function(isDeferred) {
      deferredForInstall = Boolean(isDeferred);
      renderAuthUI();
    },
    markAppInstalled: function() {
      appInstalledInTab = true;
      deferredForInstall = false;
      renderAuthUI();
    },
    logout: function() { clearSession(); setStep('mobile'); renderAuthUI(); },
    onAuthChange: function(cb) {
      if (typeof cb === 'function') authListeners.push(cb);
    }
  };
})();
