(function() {
  var SESSION_KEY = 'cc_auth_session_v1';
  var TAB_SESSION_KEY = 'cc_auth_tab_session_v1';
  var ACCOUNTS_KEY = 'cc_offline_accounts_v1';
  var authListeners = [];
  var currentSession = null;

  function toHex(buffer) {
    var bytes = new Uint8Array(buffer);
    var out = '';
    for (var i = 0; i < bytes.length; i++) {
      out += ('00' + bytes[i].toString(16)).slice(-2);
    }
    return out;
  }

  function randomSaltHex(lenBytes) {
    var arr = new Uint8Array(lenBytes || 16);
    if (window.crypto && window.crypto.getRandomValues) {
      window.crypto.getRandomValues(arr);
    } else {
      for (var i = 0; i < arr.length; i++) arr[i] = Math.floor(Math.random() * 256);
    }
    return toHex(arr);
  }

  // Pure-JS SHA-256 fallback for non-secure HTTP LAN contexts where crypto.subtle is unavailable
  function sha256Fallback(ascii) {
    function rightRotate(value, amount) {
      return (value >>> amount) | (value << (32 - amount));
    }
    var mathPow = Math.pow;
    var maxWord = mathPow(2, 32);
    var result = '';
    var words = [];
    var asciiBitLength = ascii.length * 8;
    var hash = [];
    var k = [];
    var primeCounter = 0;
    var isComposite = {};

    for (var candidate = 2; primeCounter < 64; candidate++) {
      if (!isComposite[candidate]) {
        for (var i = 0; i < 313; i += candidate) isComposite[i] = candidate;
        hash[primeCounter] = (mathPow(candidate, 0.5) * maxWord) | 0;
        k[primeCounter++] = (mathPow(candidate, 1 / 3) * maxWord) | 0;
      }
    }

    ascii += '\x80';
    while (ascii.length % 64 - 56) ascii += '\x00';
    for (var j = 0; j < ascii.length; j++) {
      var code = ascii.charCodeAt(j);
      words[j >> 2] |= code << ((3 - j) % 4) * 8;
    }
    words[words.length] = (asciiBitLength / maxWord) | 0;
    words[words.length] = asciiBitLength;

    for (var idx = 0; idx < words.length;) {
      var w = words.slice(idx, (idx += 16));
      var oldHash = hash.slice(0);
      for (var r = 0; r < 64; r++) {
        var w15 = w[r - 15], w2 = w[r - 2];
        var a = hash[0], e = hash[4];
        var temp1 = hash[7] +
          (rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25)) +
          ((e & hash[5]) ^ ((~e) & hash[6])) +
          k[r] +
          (w[r] = r < 16 ? w[r] : (
            w[r - 16] +
            (rightRotate(w15, 7) ^ rightRotate(w15, 18) ^ (w15 >>> 3)) +
            w[r - 7] +
            (rightRotate(w2, 17) ^ rightRotate(w2, 19) ^ (w2 >>> 10))
          ) | 0);
        var temp2 = (rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22)) +
          ((a & hash[1]) ^ (a & hash[2]) ^ (hash[1] & hash[2]));
        hash = [(temp1 + temp2) | 0].concat(hash);
        hash[4] = (hash[4] + temp1) | 0;
        hash.pop();
      }
      for (var c = 0; c < 8; c++) hash[c] = (hash[c] + oldHash[c]) | 0;
    }

    for (var h = 0; h < 8; h++) {
      for (var b = 3; b + 1; b--) {
        var byteVal = (hash[h] >> (b * 8)) & 255;
        result += ((byteVal < 16) ? '0' : '') + byteVal.toString(16);
      }
    }
    return result;
  }

  async function derivePasswordHash(password, saltHex, algoHint) {
    var useWebCrypto = algoHint !== 'sha256-iter' &&
      window.crypto &&
      window.crypto.subtle &&
      typeof TextEncoder !== 'undefined';

    if (useWebCrypto) {
      try {
        var enc = new TextEncoder();
        var keyMaterial = await window.crypto.subtle.importKey(
          'raw',
          enc.encode(password),
          { name: 'PBKDF2' },
          false,
          ['deriveBits']
        );
        var bits = await window.crypto.subtle.deriveBits(
          {
            name: 'PBKDF2',
            salt: enc.encode(saltHex),
            iterations: 80000,
            hash: 'SHA-256'
          },
          keyMaterial,
          256
        );
        return { algo: 'pbkdf2-sha256', hash: toHex(bits) };
      } catch (e) {
        // Fall through to pure JS fallback
      }
    }

    var utf8 = unescape(encodeURIComponent(saltHex + ':' + password));
    var digest = sha256Fallback(utf8);
    for (var i = 0; i < 600; i++) {
      digest = sha256Fallback(digest + ':' + saltHex);
    }
    return { algo: 'sha256-iter', hash: digest };
  }

  function loadAccounts() {
    try {
      var raw = localStorage.getItem(ACCOUNTS_KEY);
      var parsed = raw ? JSON.parse(raw) : {};
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch (e) {
      return {};
    }
  }

  function saveAccounts(accounts) {
    try {
      localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(accounts));
    } catch (e) { /* ignore storage quota errors */ }
  }

  async function cacheOfflineCredential(user, password, syncedWithServer) {
    var accounts = loadAccounts();
    var salt = randomSaltHex(16);
    var derived = await derivePasswordHash(password, salt);
    accounts[user.username] = {
      username: user.username,
      fullName: user.fullName || user.username,
      designation: user.designation || 'Forest Guard',
      salt: salt,
      hash: derived.hash,
      algo: derived.algo,
      syncedWithServer: Boolean(syncedWithServer),
      updatedAt: Date.now()
    };
    saveAccounts(accounts);
  }

  function loadStoredSession() {
    try {
      var tabRaw = sessionStorage.getItem(TAB_SESSION_KEY);
      if (tabRaw) {
        var tabSess = JSON.parse(tabRaw);
        if (tabSess && tabSess.user && tabSess.user.username) return tabSess;
      }
    } catch (e) { /* ignore */ }

    try {
      var raw = localStorage.getItem(SESSION_KEY);
      if (!raw) return null;
      var sess = JSON.parse(raw);
      if (sess && sess.user && sess.user.username) return sess;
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
    var timer = setTimeout(function() { controller.abort(); }, timeoutMs || 4500);
    var opts = Object.assign({}, options || {}, { signal: controller.signal });
    return fetch(url, opts).finally(function() { clearTimeout(timer); });
  }

  async function tryServerAuth(endpoint, body) {
    if (!navigator.onLine) return { unavailable: true };
    try {
      var res = await fetchWithTimeout(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      }, 4500);

      if (res.status === 404 || res.status === 405 || res.status === 501) {
        return { unavailable: true };
      }

      var data = await res.json().catch(function() { return {}; });
      if (!res.ok) {
        return { error: data.error || ('Authentication failed (HTTP ' + res.status + ')') };
      }
      return { ok: true, data: data };
    } catch (err) {
      return { unavailable: true };
    }
  }

  async function signIn(usernameRaw, password, rememberOffline) {
    var username = String(usernameRaw || '').trim().toLowerCase();
    if (!username || !password) {
      throw new Error('Please enter both Guard ID and password.');
    }

    var serverResult = await tryServerAuth('/api/auth/login', {
      username: username,
      password: password
    });

    if (serverResult.error) {
      throw new Error(serverResult.error);
    }

    if (serverResult.ok && serverResult.data && serverResult.data.user) {
      await cacheOfflineCredential(serverResult.data.user, password, true);
      var session = {
        user: serverResult.data.user,
        token: serverResult.data.token || null,
        mode: 'online',
        rememberOffline: Boolean(rememberOffline),
        loggedInAt: Date.now()
      };
      persistSession(session, rememberOffline);
      return session;
    }

    // Offline / static-host verification
    var accounts = loadAccounts();
    var record = accounts[username];
    if (!record) {
      if (!navigator.onLine) {
        throw new Error('Offline: this Guard ID has not signed in on this device yet. Connect online once or register a local Guard profile.');
      }
      throw new Error('Account not found on this device. Switch to "Register Guard" to create your Guard ID.');
    }

    var check = await derivePasswordHash(password, record.salt, record.algo);
    if (check.hash !== record.hash) {
      throw new Error('Invalid Guard ID or password.');
    }

    var offlineSession = {
      user: {
        username: record.username,
        fullName: record.fullName,
        designation: record.designation
      },
      token: null,
      mode: navigator.onLine ? 'local' : 'offline',
      rememberOffline: Boolean(rememberOffline),
      loggedInAt: Date.now()
    };
    persistSession(offlineSession, rememberOffline);
    return offlineSession;
  }

  async function registerAccount(details, rememberOffline) {
    var username = String(details.username || '').trim().toLowerCase();
    var fullName = String(details.fullName || '').trim() || username;
    var designation = String(details.designation || '').trim() || 'Forest Guard';
    var password = String(details.password || '');

    if (username.length < 2 || username.length > 40) {
      throw new Error('Guard ID / username must be 2 to 40 characters.');
    }
    if (password.length < 4) {
      throw new Error('Password / PIN must be at least 4 characters.');
    }

    var serverResult = await tryServerAuth('/api/auth/register', {
      username: username,
      fullName: fullName,
      designation: designation,
      password: password
    });

    if (serverResult.error) {
      throw new Error(serverResult.error);
    }

    if (serverResult.ok && serverResult.data && serverResult.data.user) {
      await cacheOfflineCredential(serverResult.data.user, password, true);
      var onlineSession = {
        user: serverResult.data.user,
        token: serverResult.data.token || null,
        mode: 'online',
        rememberOffline: Boolean(rememberOffline),
        loggedInAt: Date.now()
      };
      persistSession(onlineSession, rememberOffline);
      return onlineSession;
    }

    // Offline or static hosting registration
    var accounts = loadAccounts();
    if (accounts[username]) {
      throw new Error('This Guard ID is already saved on this device. Please sign in.');
    }

    var user = {
      username: username,
      fullName: fullName,
      designation: designation
    };
    await cacheOfflineCredential(user, password, false);

    var localSession = {
      user: user,
      token: null,
      mode: navigator.onLine ? 'local' : 'offline',
      rememberOffline: Boolean(rememberOffline),
      loggedInAt: Date.now()
    };
    persistSession(localSession, rememberOffline);
    return localSession;
  }

  function renderAuthUI() {
    var overlay = document.getElementById('authOverlay');
    var headerBadge = document.getElementById('headerUserBadge');
    var headerUserName = document.getElementById('headerUserName');
    var sidebarUserInfo = document.getElementById('sidebarUserInfo');
    var user = currentSession ? currentSession.user : null;

    if (overlay) {
      overlay.classList.toggle('open', !user);
    }
    if (headerBadge && headerUserName) {
      if (user) {
        headerBadge.style.display = 'inline-flex';
        headerUserName.textContent = user.fullName || user.username;
      } else {
        headerBadge.style.display = 'none';
      }
    }
    if (sidebarUserInfo) {
      if (user) {
        sidebarUserInfo.innerHTML =
          '<div class="user-card-name">' + escapeHtml(user.fullName || user.username) + '</div>' +
          '<div class="user-card-meta">' + escapeHtml(user.designation || 'Forest Guard') + ' &bull; ID: ' + escapeHtml(user.username) + '</div>';
      } else {
        sidebarUserInfo.innerHTML = '<div class="user-card-meta">Not signed in</div>';
      }
    }
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function setAuthMessage(msg, isError) {
    var box = document.getElementById('authFeedback');
    if (!box) return;
    if (!msg) {
      box.style.display = 'none';
      box.textContent = '';
      return;
    }
    box.style.display = 'block';
    box.className = 'auth-feedback ' + (isError ? 'error' : 'info');
    box.textContent = msg;
  }

  function switchAuthTab(tab) {
    var loginForm = document.getElementById('authLoginForm');
    var registerForm = document.getElementById('authRegisterForm');
    var tabLogin = document.getElementById('authTabLogin');
    var tabRegister = document.getElementById('authTabRegister');
    setAuthMessage('');

    var isLogin = tab === 'login';
    if (loginForm) loginForm.style.display = isLogin ? 'flex' : 'none';
    if (registerForm) registerForm.style.display = isLogin ? 'none' : 'flex';
    if (tabLogin) tabLogin.classList.toggle('active', isLogin);
    if (tabRegister) tabRegister.classList.toggle('active', !isLogin);
  }

  function initAuthUI() {
    currentSession = loadStoredSession();
    renderAuthUI();

    // Update mode hint
    var modeHint = document.getElementById('authModeHint');
    function updateModeHint() {
      if (!modeHint) return;
      if (navigator.onLine) {
        modeHint.innerHTML = '<i class="fa-solid fa-wifi"></i> Online Mode: Sign in or register; credentials are also saved securely for offline field use.';
      } else {
        modeHint.innerHTML = '<i class="fa-solid fa-plane-slash"></i> Offline Mode: Sign in using your saved Guard ID or create an offline field profile.';
      }
    }
    updateModeHint();
    window.addEventListener('online', updateModeHint);
    window.addEventListener('offline', updateModeHint);

    // Background token verification when online (never blocks offline usage)
    if (currentSession && currentSession.token && navigator.onLine) {
      fetchWithTimeout('/api/auth/me', {
        headers: { 'Authorization': 'Bearer ' + currentSession.token }
      }, 4000).then(function(res) {
        if (res.status === 401) {
          clearSession();
          renderAuthUI();
        }
      }).catch(function() { /* keep offline session */ });
    }

    var tabLogin = document.getElementById('authTabLogin');
    var tabRegister = document.getElementById('authTabRegister');
    var loginForm = document.getElementById('authLoginForm');
    var registerForm = document.getElementById('authRegisterForm');
    var logoutBtn = document.getElementById('headerLogoutBtn');
    var sidebarLogoutBtn = document.getElementById('sidebarLogoutBtn');

    if (tabLogin) tabLogin.addEventListener('click', function() { switchAuthTab('login'); });
    if (tabRegister) tabRegister.addEventListener('click', function() { switchAuthTab('register'); });

    if (loginForm) {
      loginForm.addEventListener('submit', async function(e) {
        e.preventDefault();
        var submitBtn = document.getElementById('authLoginSubmitBtn');
        var username = document.getElementById('loginUsername').value;
        var password = document.getElementById('loginPassword').value;
        var remember = document.getElementById('loginRememberOffline').checked;
        setAuthMessage('');
        if (submitBtn) submitBtn.disabled = true;
        try {
          var sess = await signIn(username, password, remember);
          document.getElementById('loginPassword').value = '';
          renderAuthUI();
          if (typeof showToast === 'function') {
            showToast('Welcome, ' + (sess.user.fullName || sess.user.username) + ' (' + (navigator.onLine ? 'Online' : 'Offline') + ')', 'success', 3500);
          }
        } catch (err) {
          setAuthMessage(err.message || 'Sign in failed.', true);
        } finally {
          if (submitBtn) submitBtn.disabled = false;
        }
      });
    }

    if (registerForm) {
      registerForm.addEventListener('submit', async function(e) {
        e.preventDefault();
        var submitBtn = document.getElementById('authRegisterSubmitBtn');
        var fullName = document.getElementById('regFullName').value;
        var username = document.getElementById('regUsername').value;
        var designation = document.getElementById('regDesignation').value;
        var password = document.getElementById('regPassword').value;
        var confirmPassword = document.getElementById('regConfirmPassword').value;
        var remember = document.getElementById('regRememberOffline').checked;

        setAuthMessage('');
        if (password !== confirmPassword) {
          setAuthMessage('Passwords do not match.', true);
          return;
        }

        if (submitBtn) submitBtn.disabled = true;
        try {
          var sess = await registerAccount({
            fullName: fullName,
            username: username,
            designation: designation,
            password: password
          }, remember);
          document.getElementById('regPassword').value = '';
          document.getElementById('regConfirmPassword').value = '';
          renderAuthUI();
          if (typeof showToast === 'function') {
            showToast('Guard profile ready: ' + (sess.user.fullName || sess.user.username), 'success', 3500);
          }
        } catch (err) {
          setAuthMessage(err.message || 'Registration failed.', true);
        } finally {
          if (submitBtn) submitBtn.disabled = false;
        }
      });
    }

    function handleLogout() {
      clearSession();
      renderAuthUI();
      if (typeof showToast === 'function') {
        showToast('Signed out. Sign in again anytime (online or offline).', 'info', 3000);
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
    logout: function() { clearSession(); renderAuthUI(); },
    onAuthChange: function(cb) {
      if (typeof cb === 'function') authListeners.push(cb);
    }
  };
})();
