// Grafana Faro: real-user performance (Web Vitals), JS errors and API call timing.
// Loaded before the app scripts so it can see the first fetch(). It must never
// break the page, so everything is wrapped.
(function () {
  try {
    var sdk = window.GrafanaFaroWebSdk;
    var tracing = window.GrafanaFaroWebTracing;
    if (!sdk) return;
    // Same names as VERCEL_ENV on the backend. Preview deployments live at
    // paintapp-<hash|git-branch>-noam-evans-projects.vercel.app; the git-main
    // alias is the production branch, so it counts as production. (The site has
    // no build step to inject VERCEL_ENV, so the hostname is what we have.)
    var host = location.hostname;
    var environment = /^(localhost|127\.0\.0\.1)$/.test(host) ? 'development'
      : /^paintapp-(?!git-main-).+-noam-evans-projects\.vercel\.app$/.test(host) ? 'preview'
      : 'production';
    // URLs can carry secrets (e.g. the ?invite= token on dashboard.html), so drop
    // every query string and fragment before anything leaves the browser.
    var URL_WITH_QUERY = /(https?:\/\/[^?#\s"'<>]*)[?#][^\s"'<>]*/g;
    function scrub(value) {
      if (typeof value === 'string') return value.replace(URL_WITH_QUERY, '$1');
      if (Array.isArray(value)) return value.map(scrub);
      if (value && typeof value === 'object') {
        var out = {};
        for (var k in value) out[k] = scrub(value[k]);
        return out;
      }
      return value;
    }
    function scrubUrls(item) {
      try {
        // Clone to plain data, then scrub each decoded string value.
        return scrub(JSON.parse(JSON.stringify(item)));
      } catch (e) {
        return null; // If it can't be scrubbed, don't send it.
      }
    }
    var faro = sdk.initializeFaro({
      beforeSend: scrubUrls,
      url: 'https://faro-collector-prod-eu-west-4.grafana.net/collect/9d6f58af03543b31111ac9a89df6c705',
      app: { name: 'paintapp', environment: environment },
      sessionTracking: { enabled: true, persistent: true },
      instrumentations: sdk.getWebInstrumentations({ captureConsole: false }).concat(
        // Same-origin fetches (our /api) get a traceparent header, so the
        // backend trace joins the browser one.
        tracing ? [new tracing.TracingInstrumentation()] : []
      )
    });
    // Count a browser session until 30 minutes without activity. The state lives
    // per tab across page navigations; only completed idle sessions are reported.
    function secureRandomHex(bytes) {
      var arr = new Uint8Array(bytes);
      window.crypto.getRandomValues(arr);
      var hex = '';
      for (var i = 0; i < arr.length; i++) hex += arr[i].toString(16).padStart(2, '0');
      return hex;
    }
    var tabId = sessionStorage.getItem('paintapp-faro-tab');
    if (!tabId) {
      tabId = secureRandomHex(16) + Date.now().toString(36);
      sessionStorage.setItem('paintapp-faro-tab', tabId);
    }
    var sessionKey = 'paintapp-faro-session:' + tabId;
    var now = Date.now();
    var sessionState = null;
    try { sessionState = JSON.parse(localStorage.getItem(sessionKey) || 'null'); } catch (e) { /* reset malformed local telemetry state */ }
    if (sessionState && now - sessionState.lastActivity >= 30 * 60 * 1000) {
      faro.api.pushEvent('app.session.duration', { duration_ms: Math.max(0, sessionState.lastActivity - sessionState.startedAt) });
      sessionState = null;
    }
    if (!sessionState || !Number.isFinite(sessionState.startedAt)) sessionState = { startedAt: now, lastActivity: now };
    else sessionState.lastActivity = now;
    function saveSession() {
      try { localStorage.setItem(sessionKey, JSON.stringify(sessionState)); } catch (e) { /* telemetry is best-effort */ }
    }
    var idleTimer;
    function recordActivity() {
      sessionState.lastActivity = Date.now();
      saveSession();
      clearTimeout(idleTimer);
      idleTimer = setTimeout(function () {
        faro.api.pushEvent('app.session.duration', { duration_ms: Math.max(0, sessionState.lastActivity - sessionState.startedAt) });
        try { localStorage.removeItem(sessionKey); } catch (e) { /* ignore storage restrictions */ }
      }, 30 * 60 * 1000);
    }
    saveSession();
    ['pointerdown', 'keydown', 'touchstart'].forEach(function (type) {
      document.addEventListener(type, recordActivity, { passive: true });
    });
    recordActivity();
  } catch (e) {
    // Monitoring is best-effort.
  }
})();
