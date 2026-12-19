// Copies the browser libraries the dashboard needs from node_modules into
// js/vendor/, named by version (e.g. jspdf-4.2.1.umd.min.js), and removes older
// copies. Run `npm run vendor` after changing their versions in package.json,
// then update the <script> tags in dashboard.html if a version changed.
// CI (audit.yml, vendor-check) fails if js/vendor doesn't match package-lock.json.
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const vendorDir = path.join(root, 'js', 'vendor');

const LIBS = [
  { pkg: 'jspdf', file: 'dist/jspdf.umd.min.js', name: v => `jspdf-${v}.umd.min.js` },
  { pkg: 'html2canvas', file: 'dist/html2canvas.min.js', name: v => `html2canvas-${v}.min.js` },
  // QR scanning for ticket check-in. npm ships only the unminified UMD build.
  { pkg: 'jsqr', file: 'dist/jsQR.js', name: v => `jsqr-${v}.js` }
];

for (const lib of LIBS) {
  const pkgDir = path.join(root, 'node_modules', lib.pkg);
  const { version } = JSON.parse(fs.readFileSync(path.join(pkgDir, 'package.json'), 'utf8'));
  const target = lib.name(version);

  for (const existing of fs.readdirSync(vendorDir)) {
    if (existing.startsWith(`${lib.pkg}-`) && existing !== target) {
      fs.unlinkSync(path.join(vendorDir, existing));
      console.log(`removed js/vendor/${existing}`);
    }
  }
  fs.copyFileSync(path.join(pkgDir, lib.file), path.join(vendorDir, target));
  console.log(`js/vendor/${target}`);
}
