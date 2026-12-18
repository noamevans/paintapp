// Grafana Faro: real-user performance (Web Vitals), JS errors and API call timing.
// Loaded before the app scripts so it can see the first fetch(). It must never
// break the page, so everything is wrapped.
(function () {
  try {
    var sdk = window.GrafanaFaroWebSdk;
    var tracing = window.GrafanaFaroWebTracing;
    if (!sdk) return;
    var isLocal = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
    // URLs can carry secrets (e.g. the ?invite= token on dashboard.html), so drop
    // every query string and fragment before anything leaves the browser.
    var URL_WITH_QUERY = /(https?:\/\/[^"?#\s]*)[?#][^"\s]*/g;
    function scrubUrls(item) {
      try {
        return JSON.parse(JSON.stringify(item).replace(URL_WITH_QUERY, '$1'));
      } catch (e) {
        return null; // If it can't be scrubbed, don't send it.
      }
    }
    sdk.initializeFaro({
      beforeSend: scrubUrls,
      url: 'https://faro-collector-prod-eu-west-4.grafana.net/collect/9d6f58af03543b31111ac9a89df6c705',
      app: { name: 'paintapp', environment: isLocal ? 'development' : 'production' },
      sessionTracking: { enabled: true, persistent: true },
      instrumentations: sdk.getWebInstrumentations({ captureConsole: false }).concat(
        // Same-origin fetches (our /api) get a traceparent header, so the
        // backend trace joins the browser one.
        tracing ? [new tracing.TracingInstrumentation()] : []
      )
    });
  } catch (e) {
    // Monitoring is best-effort.
  }
})();
