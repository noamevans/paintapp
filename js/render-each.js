// Runs the dashboard's view renderers so that one which throws (e.g. on a bad row) can't
// stop the views after it. Loaded as a plain <script> before js/dashboard.js; also
// require()-able so unit tests can cover it.
(function (root) {
  // Faro runs with captureConsole: false (js/faro.js), so a caught error only reaches
  // Grafana if it's pushed explicitly.
  function reportToFaro(error) {
    try {
      var faro = globalThis.faro;
      if (faro && faro.api) faro.api.pushError(error);
    } catch (_) { /* monitoring is best-effort */ }
  }

  function renderEach(views, report) {
    var send = report || reportToFaro;
    for (var i = 0; i < views.length; i++) {
      var render = views[i];
      try {
        render();
      } catch (error) {
        console.error((render.name || 'view') + ' failed:', error);
        send(error);
      }
    }
  }

  if (typeof module !== 'undefined' && module.exports) module.exports = { renderEach: renderEach, reportToFaro: reportToFaro };
  else root.renderEach = renderEach;
})(this);
