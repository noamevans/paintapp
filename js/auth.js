// ===================================================
// התחברות עם Google — Google Identity Services
// ===================================================

const GOOGLE_CLIENT_ID = '460729421632-1cod4ocnq0v24r0bhbjvufl8um263eir.apps.googleusercontent.com';

async function handleGoogleSignIn(response) {
  const res = await fetch('/api/auth?action=google', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ credential: response.credential })
  });
  if (!res.ok) {
    alert('ההתחברות נכשלה, נסו שוב.');
    return;
  }
  if (window.bootstrapApp) await window.bootstrapApp();
}

async function signOut({ everywhere = false } = {}) {
  const res = await fetch('/api/auth?action=logout', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ everywhere })
  }).catch(() => null);
  if (!res) {
    // The request never reached the server (e.g. offline): nothing changed, this device is
    // still signed in, so keep the signed-in screen and let the user retry.
    alert('אין חיבור לשרת, ולכן לא התנתקת. בדקו את החיבור ונסו שוב.');
    return;
  }
  if (!res.ok) {
    // The server cleared this browser's cookie but didn't end the session(s): the database
    // failed, or (401) this browser's session had already ended, so "everywhere" couldn't tell
    // whose sessions to end. Either way the user signs in again and retries.
    alert(everywhere
      ? 'המכשיר הזה התנתק, אבל לא הצלחנו לנתק את המכשירים האחרים. התחברו שוב ונסו שוב "התנתקות מכל המכשירים".'
      : 'המכשיר הזה התנתק, אבל ההתנתקות לא נרשמה בשרת. אם החשבון מחובר גם במכשיר אחר, התחברו ובחרו "התנתקות מכל המכשירים".');
  }
  if (window.google?.accounts?.id) google.accounts.id.disableAutoSelect();
  renderAuth(null);
  if (window.bootstrapApp) await window.bootstrapApp();
}

// Driven solely by the server session (via /api/me in bootstrapApp), never by
// client-side storage — a stale localStorage flag previously could disagree with
// the real cookie-based session (e.g. in standalone PWA mode) and leave the
// Google sign-in button shown on top of the account menu despite being signed in.
// The last user the app showed. Google's script loads on its own schedule, often after
// bootstrapApp has already rendered the signed-in header, so its init re-renders this state
// instead of assuming nobody is signed in.
let lastRenderedUser = null;
function renderAuth(user) {
  lastRenderedUser = user || null;
  const signInBtn = document.getElementById('googleSignInBtn');
  const menuWrap = document.getElementById('accountMenuWrap');

  if (user) {
    signInBtn.hidden = true;
    menuWrap.hidden = false;
    document.getElementById('accountDropdownName').textContent = user.name || '';
    document.getElementById('accountDropdownEmail').textContent = user.email || '';
  } else {
    menuWrap.hidden = true;
    signInBtn.hidden = false;
  }
}
window.renderAuth = renderAuth;

// ---------- Account dropdown (person icon in the header) ----------
function closeAccountMenu() {
  document.getElementById('accountDropdown').hidden = true;
  document.getElementById('accountMenuToggle').setAttribute('aria-expanded', 'false');
}
function toggleAccountMenu() {
  const dropdown = document.getElementById('accountDropdown');
  const willOpen = dropdown.hidden;
  dropdown.hidden = !willOpen;
  document.getElementById('accountMenuToggle').setAttribute('aria-expanded', String(willOpen));
}
document.getElementById('accountMenuToggle').addEventListener('click', (e) => {
  e.stopPropagation();
  toggleAccountMenu();
});
document.addEventListener('click', (e) => {
  if (!document.getElementById('accountDropdown').hidden && !e.target.closest('.account-menu-wrap')) closeAccountMenu();
});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeAccountMenu(); });
document.getElementById('signOutBtn').addEventListener('click', () => {
  closeAccountMenu();
  signOut();
});
// For a lost phone or a shared computer: ends every session of this account, on all devices.
// Dashboard only: admin.html loads this script too but has no such button (or askConfirm),
// and a throw here would stop Google sign-in below from starting.
document.getElementById('signOutEverywhereBtn')?.addEventListener('click', async () => {
  closeAccountMenu();
  const ok = await askConfirm('החשבון יתנתק בכל הטלפונים והמחשבים שמחוברים אליו, כולל זה. להמשיך?', {
    title: 'התנתקות מכל המכשירים',
    okLabel: 'התנתקות',
    danger: true
  });
  if (ok) signOut({ everywhere: true });
});

// ---------- Google Identity Services init (retries until the async script is ready) ----------
function initGoogleSignIn() {
  if (!window.google?.accounts?.id) {
    setTimeout(initGoogleSignIn, 100);
    return;
  }
  google.accounts.id.initialize({ client_id: GOOGLE_CLIENT_ID, callback: handleGoogleSignIn });
  google.accounts.id.renderButton(document.getElementById('googleSignInBtn'), {
    type: 'standard', shape: 'pill', theme: 'outline', text: 'signin_with', locale: 'he'
  });
  renderAuth(lastRenderedUser);
}

initGoogleSignIn();
