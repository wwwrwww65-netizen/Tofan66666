/**
 * Browser-side MikroTik RouterOS Hotspot Simulator for Tofan-hash.
 * Makes the entire Tofan-hash hotspot login, live status, quota ticking,
 * speed selector, loan/trial, and logout work 100% client-side on static hosts
 * like Netlify with zero backend required.
 */
(function () {
  if (window.__TOFAN_BROWSER_SIM_INSTALLED__) return;
  window.__TOFAN_BROWSER_SIM_INSTALLED__ = true;

  var STATE_KEY = 'tofan_browser_sim_state_v1';
  var CARDS_KEY = 'tofan_browser_sim_cards_v1';
  var MB = 1024 * 1024;
  var GB = 1024 * MB;
  var SIM_DL_KBPS = 240;
  var SIM_UL_KBPS = 48;

  function defaultCards() {
    return {
      '123456': {
        code: '123456',
        totalSeconds: 10 * 3600,
        usedSeconds: 1425,
        totalBytes: 650 * MB,
        usedBytesIn: Math.floor(14 * MB),
        usedBytesOut: Math.floor(82 * MB),
        domain: '',
      },
      '111111': {
        code: '111111',
        totalSeconds: 3 * 3600,
        usedSeconds: 0,
        totalBytes: 250 * MB,
        usedBytesIn: 0,
        usedBytesOut: 0,
        domain: '',
      },
      '555555': {
        code: '555555',
        totalSeconds: 25 * 3600,
        usedSeconds: 3600,
        totalBytes: 1600 * MB,
        usedBytesIn: Math.floor(45 * MB),
        usedBytesOut: Math.floor(210 * MB),
        domain: '512K/2048K',
      },
      '999999': {
        code: '999999',
        totalSeconds: 30 * 24 * 3600,
        usedSeconds: 18400,
        totalBytes: 15 * GB,
        usedBytesIn: Math.floor(120 * MB),
        usedBytesOut: Math.floor(1.4 * GB),
        domain: '1024K/4096K',
      },
    };
  }

  function loadCards() {
    var base = defaultCards();
    try {
      var raw = localStorage.getItem(CARDS_KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          Object.keys(parsed).forEach(function (k) {
            base[k] = parsed[k];
          });
        }
      }
    } catch (e) {}
    return base;
  }

  function saveCards(map) {
    try {
      localStorage.setItem(CARDS_KEY, JSON.stringify(map));
    } catch (e) {}
  }

  function defaultSession() {
    return {
      loggedIn: false,
      username: '',
      password: '',
      domain: '',
      ip: '10.5.50.24',
      mac: 'A4:83:E7:2B:91:C4',
      nasId: 'Tofan-Net-RB1100AHx4',
      trial: false,
      startedAt: null,
      lastTickAt: null,
      uptimeSecs: 0,
      sessionTimeLeftSecs: 0,
      bytesIn: 0,
      bytesOut: 0,
      remainBytesTotal: 0,
      packetsIn: 0,
      packetsOut: 0,
      lastError: '',
    };
  }

  function loadSession() {
    var base = defaultSession();
    try {
      var raw = localStorage.getItem(STATE_KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          Object.keys(parsed).forEach(function (k) {
            base[k] = parsed[k];
          });
        }
      }
    } catch (e) {}
    return base;
  }

  function saveSession(s) {
    try {
      localStorage.setItem(STATE_KEY, JSON.stringify(s));
    } catch (e) {}
  }

  function formatDuration(totalSecs) {
    var s = Math.max(0, Math.floor(totalSecs));
    if (s === 0) return '0s';
    var days = Math.floor(s / 86400);
    var hours = Math.floor((s % 86400) / 3600);
    var mins = Math.floor((s % 3600) / 60);
    var secs = s % 60;
    var out = '';
    if (days > 0) out += days + 'd';
    if (hours > 0) out += hours + 'h';
    if (mins > 0) out += mins + 'm';
    if (secs > 0 || out === '') out += secs + 's';
    return out;
  }

  function formatBytesNice(bytes) {
    var b = Math.max(0, bytes);
    if (b >= GB) return (b / GB).toFixed(2) + ' GiB';
    if (b >= MB) return (b / MB).toFixed(1) + ' MiB';
    if (b >= 1024) return (b / 1024).toFixed(1) + ' KiB';
    return Math.floor(b) + ' B';
  }

  function syncSession(session) {
    if (!session.loggedIn || !session.lastTickAt) return session;
    var now = Date.now();
    var elapsed = Math.floor((now - session.lastTickAt) / 1000);
    if (elapsed <= 0) return session;

    session.lastTickAt = now;
    session.uptimeSecs += elapsed;

    var dlDelta = Math.floor(elapsed * SIM_DL_KBPS * 1024);
    var ulDelta = Math.floor(elapsed * SIM_UL_KBPS * 1024);
    session.bytesOut += dlDelta;
    session.bytesIn += ulDelta;
    session.packetsOut += Math.max(1, Math.floor(dlDelta / 1400));
    session.packetsIn += Math.max(1, Math.floor(ulDelta / 900));

    if (session.sessionTimeLeftSecs > 0) {
      session.sessionTimeLeftSecs = Math.max(0, session.sessionTimeLeftSecs - elapsed);
    }
    if (session.remainBytesTotal > 0) {
      session.remainBytesTotal = Math.max(0, session.remainBytesTotal - (dlDelta + ulDelta));
    }

    var cards = loadCards();
    if (session.username && cards[session.username]) {
      cards[session.username].usedSeconds = session.uptimeSecs;
      cards[session.username].usedBytesIn = session.bytesIn;
      cards[session.username].usedBytesOut = session.bytesOut;
      saveCards(cards);
    }

    saveSession(session);
    return session;
  }

  function buildPayload(action, session, errorMsg) {
    var macEsc = encodeURIComponent(session.mac);
    var remainIn = Math.floor(session.remainBytesTotal * 0.2);
    var remainOut = Math.max(0, session.remainBytesTotal - remainIn);
    var dom = session.domain || '';
    var bytesm = 'm056fd9fdfdsffsdffdfd1697455' + (session.username || '') + 'dsfd6571fgfgfgfgdf53sdfdsfgsd14';

    if (action === 'onLoginStart') {
      return {
        logged_in: session.loggedIn ? 'yes' : 'no',
        link_only: encodeURIComponent('/hotspot/index.html'),
        link_login_only: '/login',
        link_logout: '/logout',
        link_status: '/status',
        nas_id: session.nasId,
        ip: session.ip,
        mac: macEsc,
        action: 'onLoginStart',
      };
    }

    if (action === 'onLoginError') {
      return {
        logged_in: 'no',
        link_login_only: '/login',
        error_orig: errorMsg || 'invalid username or password',
        error: errorMsg || 'invalid username or password',
        action: 'onLoginError',
      };
    }

    if (action === 'onLoggedIn') {
      return {
        logged_in: 'yes',
        username: session.username,
        mac: macEsc,
        ip: session.ip,
        link_login_only: '/login',
        sspeed: dom,
        spes: dom,
        sps: dom + '_',
        update: dom + '_',
        bytes_in: String(session.bytesIn),
        bytes_out: String(session.bytesOut),
        bytes_in_nice: formatBytesNice(session.bytesIn),
        bytes_out_nice: formatBytesNice(session.bytesOut),
        remain_bytes_total: String(session.remainBytesTotal),
        session_time_left: session.sessionTimeLeftSecs > 0 ? formatDuration(session.sessionTimeLeftSecs) : '',
        uptime: formatDuration(session.uptimeSecs),
        bytesm: bytesm,
        trial: session.trial ? 'yes' : 'no',
        action: 'onLoggedIn',
      };
    }

    if (action === 'onStatusQuery') {
      return {
        logged_in: 'yes',
        ip: session.ip,
        username: session.username,
        mac: macEsc,
        spes: dom,
        sspeed: dom,
        sps: dom + '_',
        update: dom + '_',
        bytes_in: String(session.bytesIn),
        bytes_out: String(session.bytesOut),
        bytes_in_nice: formatBytesNice(session.bytesIn),
        bytes_out_nice: formatBytesNice(session.bytesOut),
        remain_bytes_total: String(session.remainBytesTotal),
        remain_bytes_in: String(remainIn),
        remain_bytes_out: String(remainOut),
        session_time_left: session.sessionTimeLeftSecs > 0 ? formatDuration(session.sessionTimeLeftSecs) : '',
        uptime: formatDuration(session.uptimeSecs),
        session_time_left_secs: String(session.sessionTimeLeftSecs),
        uptime_secs: String(session.uptimeSecs),
        bytesm: bytesm,
        trial: session.trial ? 'yes' : 'no',
        action: 'onStatusQuery',
      };
    }

    // onLoggedOut
    return {
      logged_in: 'no',
      link_login_only: '/login',
      link_logout: '/logout',
      ip: session.ip,
      bytes_in: String(session.bytesIn),
      bytes_in_nice: formatBytesNice(session.bytesIn),
      username: session.username,
      bytes_out: String(session.bytesOut),
      sps: dom + '_',
      bytes_out_nice: formatBytesNice(session.bytesOut),
      remain_bytes_in: String(remainIn),
      remain_bytes_out: String(remainOut),
      packets_out: String(session.packetsOut),
      packets_in: String(session.packetsIn),
      session_time_left: session.sessionTimeLeftSecs > 0 ? formatDuration(session.sessionTimeLeftSecs) : '',
      uptime: formatDuration(session.uptimeSecs),
      action: 'onLoggedOut',
    };
  }

  function handleSimRequest(rawUrl) {
    var parsedUrl;
    try {
      parsedUrl = new URL(rawUrl, window.location.href);
    } catch (e) {
      return null;
    }

    if (parsedUrl.origin !== window.location.origin) return null;

    var p = parsedUrl.pathname.replace(/\/+$/, '');
    if (p === '/api/quran/info') {
      return JSON.stringify({ available: true, surahs: 114, source: 'js/quran-surahs.json' });
    }

    var normalized = p.replace(/^\/hotspot/, '').replace(/\.html$/, '');
    var isMikrotikEndpoint =
      normalized === '/login' ||
      normalized === '/status' ||
      normalized === '/logout' ||
      normalized === '/alogin' ||
      normalized === '/redirect';

    if (!isMikrotikEndpoint) return null;

    var params = parsedUrl.searchParams;
    var session = syncSession(loadSession());

    if (normalized === '/logout') {
      session.loggedIn = false;
      session.lastTickAt = null;
      saveSession(session);
      return JSON.stringify(buildPayload('onLoggedOut', session));
    }

    if (normalized === '/status') {
      if (!session.loggedIn) {
        return JSON.stringify(buildPayload('onLoginStart', session));
      }
      return JSON.stringify(buildPayload('onStatusQuery', session));
    }

    if (normalized === '/alogin' || normalized === '/redirect') {
      return JSON.stringify(buildPayload('onLoggedIn', session));
    }

    // /login
    if (params.has('username')) {
      var cleanUser = (params.get('username') || '').trim();
      var cleanPass = (params.get('password') || '').trim();
      var cleanDomain = (params.get('domain') || '').trim();

      if (!cleanUser) {
        session.loggedIn = false;
        saveSession(session);
        return JSON.stringify(buildPayload('onLoginError', session, 'invalid username or password'));
      }

      var isTrial =
        cleanUser.indexOf('T-') === 0 ||
        cleanUser.toLowerCase() === 'trial' ||
        cleanUser.indexOf(session.mac) !== -1;

      if (isTrial) {
        session.loggedIn = true;
        session.username = cleanUser;
        session.password = cleanPass;
        session.domain = cleanDomain;
        session.trial = true;
        session.startedAt = Date.now();
        session.lastTickAt = Date.now();
        session.uptimeSecs = 0;
        session.sessionTimeLeftSecs = 15 * 60;
        session.bytesIn = 0;
        session.bytesOut = 0;
        session.remainBytesTotal = 25 * MB;
        session.packetsIn = 0;
        session.packetsOut = 0;
        session.lastError = '';
        saveSession(session);
        return JSON.stringify(buildPayload('onLoggedIn', session));
      }

      var cards = loadCards();
      var card = cards[cleanUser];
      if (!card) {
        card = {
          code: cleanUser,
          totalSeconds: 10 * 3600,
          usedSeconds: 0,
          totalBytes: 650 * MB,
          usedBytesIn: 0,
          usedBytesOut: 0,
          domain: cleanDomain,
        };
        cards[cleanUser] = card;
        saveCards(cards);
      }

      if (card.totalSeconds <= card.usedSeconds) {
        card.totalSeconds = 10 * 3600;
        card.usedSeconds = 0;
      }
      if (card.totalBytes <= card.usedBytesIn + card.usedBytesOut) {
        card.totalBytes = 650 * MB;
        card.usedBytesIn = 0;
        card.usedBytesOut = 0;
      }

      var resolvedDomain = cleanDomain || card.domain || '';
      card.domain = resolvedDomain;
      cards[cleanUser] = card;
      saveCards(cards);

      session.loggedIn = true;
      session.username = card.code;
      session.password = cleanPass;
      session.domain = resolvedDomain;
      session.trial = false;
      session.startedAt = Date.now();
      session.lastTickAt = Date.now();
      session.uptimeSecs = card.usedSeconds || 0;
      session.sessionTimeLeftSecs = Math.max(0, card.totalSeconds - session.uptimeSecs);
      session.bytesIn = card.usedBytesIn || 0;
      session.bytesOut = card.usedBytesOut || 0;
      session.remainBytesTotal = Math.max(0, card.totalBytes - (session.bytesIn + session.bytesOut));
      session.packetsIn = Math.floor(session.bytesIn / 900);
      session.packetsOut = Math.floor(session.bytesOut / 1400);
      session.lastError = '';
      saveSession(session);

      return JSON.stringify(buildPayload('onLoggedIn', session));
    }

    if (session.loggedIn) {
      return JSON.stringify(buildPayload('onLoggedIn', session));
    }
    return JSON.stringify(buildPayload('onLoginStart', session));
  }

  function isSimEndpoint(rawUrl) {
    try {
      var parsedUrl = new URL(rawUrl, window.location.href);
      if (parsedUrl.origin !== window.location.origin) return false;
      var p = parsedUrl.pathname.replace(/\/+$/, '');
      if (p === '/api/quran/info') return true;
      var normalized = p.replace(/^\/hotspot/, '').replace(/\.html$/, '');
      return (
        normalized === '/login' ||
        normalized === '/status' ||
        normalized === '/logout' ||
        normalized === '/alogin' ||
        normalized === '/redirect'
      );
    } catch (e) {
      return false;
    }
  }

  // Intercept XMLHttpRequest used by Tofan-hash/js/main.min.js and hotCookie.min.js
  var NativeXHR = window.XMLHttpRequest;
  if (NativeXHR) {
    function SimXHR() {
      this._xhr = new NativeXHR();
      this._intercepted = false;
      this._url = '';
      this._listeners = {};
      this.readyState = 0;
      this.status = 0;
      this.statusText = '';
      this.responseText = '';
      this.response = '';
      this.responseType = '';
      this.responseURL = '';
      this.timeout = 0;
      this.onreadystatechange = null;
      this.onload = null;
      this.onloadend = null;
      this.onerror = null;
      this.ontimeout = null;
      this.onabort = null;
    }

    SimXHR.UNSENT = 0;
    SimXHR.OPENED = 1;
    SimXHR.HEADERS_RECEIVED = 2;
    SimXHR.LOADING = 3;
    SimXHR.DONE = 4;

    SimXHR.prototype.open = function (method, url, async, user, pass) {
      this._url = String(url || '');
      if (isSimEndpoint(this._url)) {
        this._intercepted = true;
        this.readyState = 1;
        return;
      }
      this._intercepted = false;
      this._xhr.open(method, url, async !== false, user, pass);
    };

    SimXHR.prototype.setRequestHeader = function (k, v) {
      if (!this._intercepted) this._xhr.setRequestHeader(k, v);
    };

    SimXHR.prototype.overrideMimeType = function (m) {
      if (!this._intercepted && this._xhr.overrideMimeType) this._xhr.overrideMimeType(m);
    };

    SimXHR.prototype.abort = function () {
      if (!this._intercepted) this._xhr.abort();
    };

    SimXHR.prototype.getResponseHeader = function (name) {
      if (this._intercepted) {
        return String(name || '').toLowerCase() === 'content-type' ? 'application/json; charset=utf-8' : null;
      }
      return this._xhr.getResponseHeader(name);
    };

    SimXHR.prototype.getAllResponseHeaders = function () {
      if (this._intercepted) return 'content-type: application/json; charset=utf-8\r\n';
      return this._xhr.getAllResponseHeaders();
    };

    SimXHR.prototype.addEventListener = function (type, cb, opts) {
      if (!this._listeners[type]) this._listeners[type] = [];
      this._listeners[type].push(cb);
      if (!this._intercepted) this._xhr.addEventListener(type, cb, opts);
    };

    SimXHR.prototype.removeEventListener = function (type, cb, opts) {
      if (this._listeners[type]) {
        this._listeners[type] = this._listeners[type].filter(function (fn) {
          return fn !== cb;
        });
      }
      if (!this._intercepted) this._xhr.removeEventListener(type, cb, opts);
    };

    SimXHR.prototype._emit = function (type) {
      var evt = { type: type, target: this, currentTarget: this };
      var handler = this['on' + type];
      if (typeof handler === 'function') {
        try {
          handler.call(this, evt);
        } catch (e) {}
      }
      var list = this._listeners[type] || [];
      for (var i = 0; i < list.length; i++) {
        try {
          list[i].call(this, evt);
        } catch (e) {}
      }
    };

    SimXHR.prototype.send = function (body) {
      var self = this;
      if (this._intercepted) {
        var payload = handleSimRequest(this._url);
        setTimeout(function () {
          self.readyState = 2;
          self.status = 200;
          self.statusText = 'OK';
          self._emit('readystatechange');
          self.readyState = 3;
          self._emit('readystatechange');
          self.readyState = 4;
          self.responseText = payload;
          self.response = self.responseType === 'json' ? JSON.parse(payload) : payload;
          self.responseURL = self._url;
          self._emit('readystatechange');
          self._emit('load');
          self._emit('loadend');
        }, 35);
        return;
      }

      // Pass through to native XHR
      this._xhr.responseType = this.responseType;
      this._xhr.timeout = this.timeout;
      this._xhr.onreadystatechange = function () {
        self.readyState = self._xhr.readyState;
        self.status = self._xhr.status;
        self.statusText = self._xhr.statusText;
        if (self._xhr.readyState === 4) {
          try {
            self.responseText = self._xhr.responseText;
          } catch (e) {}
          self.response = self._xhr.response;
          self.responseURL = self._xhr.responseURL;
        }
        if (typeof self.onreadystatechange === 'function') self.onreadystatechange.apply(self, arguments);
      };
      this._xhr.onload = function () {
        if (typeof self.onload === 'function') self.onload.apply(self, arguments);
      };
      this._xhr.onloadend = function () {
        if (typeof self.onloadend === 'function') self.onloadend.apply(self, arguments);
      };
      this._xhr.onerror = function () {
        if (typeof self.onerror === 'function') self.onerror.apply(self, arguments);
      };
      this._xhr.ontimeout = function () {
        if (typeof self.ontimeout === 'function') self.ontimeout.apply(self, arguments);
      };
      this._xhr.onabort = function () {
        if (typeof self.onabort === 'function') self.onabort.apply(self, arguments);
      };
      this._xhr.send(body);
    };

    window.XMLHttpRequest = SimXHR;
  }

  // Also intercept fetch() for /login, /status, /logout, /api/quran/info
  var nativeFetch = window.fetch;
  if (typeof nativeFetch === 'function') {
    window.fetch = function (input, init) {
      var urlStr = typeof input === 'string' ? input : input && input.url ? input.url : '';
      var mockBody = handleSimRequest(urlStr);
      if (mockBody !== null) {
        return Promise.resolve(
          new Response(mockBody, {
            status: 200,
            headers: { 'Content-Type': 'application/json; charset=utf-8' },
          })
        );
      }
      return nativeFetch.apply(this, arguments);
    };
  }
})();
