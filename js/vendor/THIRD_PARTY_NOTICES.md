# Third-party code in js/vendor

These browser bundles are shipped as is, unmodified.

| File | Contains | License |
|---|---|---|
| `faro-web-sdk-2.18.0.iife.js` | Grafana Faro Web SDK 2.18.0 (`@grafana/faro-web-sdk`, `@grafana/faro-core`), Copyright Grafana Labs, which bundles `web-vitals`, Copyright Google LLC | Apache-2.0 |
| `html2canvas-1.4.1.min.js` | html2canvas 1.4.1, Copyright Niklas von Hertzen | MIT ([`LICENSE-html2canvas.txt`](LICENSE-html2canvas.txt)) |
| `jspdf-4.2.1.umd.min.js` | jsPDF 4.2.1, Copyright James Hall and yWorks GmbH | MIT ([`LICENSE-jspdf.txt`](LICENSE-jspdf.txt)) |
| `jsqr-1.4.0.js` | jsQR 1.4.0 (https://github.com/cozmo/jsQR), by Cosmo Wolfe and Jefff Nelson | Apache-2.0 |
| `faro-web-tracing-2.18.0.iife.js` | Grafana Faro Web Tracing 2.18.0 (`@grafana/faro-web-tracing`), Copyright Grafana Labs, which bundles OpenTelemetry JS packages (`@opentelemetry/*`), Copyright The OpenTelemetry Authors | Apache-2.0 |

The full Apache License 2.0 text is in [`LICENSE-Apache-2.0.txt`](LICENSE-Apache-2.0.txt).
Sources: https://github.com/grafana/faro-web-sdk (tag v2.18.0) and https://github.com/open-telemetry/opentelemetry-js.

jsPDF, html2canvas and jsQR are copied from their npm packages by `npm run vendor`
(`scripts/vendor.js`), which also copies the MIT license files. Update this table when a
version changes.
