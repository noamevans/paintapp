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

async function signOut() {
  await fetch('/api/auth?action=logout', { method: 'POST' });
  if (window.google?.accounts?.id) google.accounts.id.disableAutoSelect();
  renderAuth(null);
  if (window.bootstrapApp) await window.bootstrapApp();
}

// Driven solely by the server session (via /api/me in bootstrapApp), never by
// client-side storage — a stale localStorage flag previously could disagree with
// the real cookie-based session (e.g. in standalone PWA mode) and leave the
// Google sign-in button shown on top of the account menu despite being signed in.
//
// authState stays 'unknown' until the server has answered. Google's script loads on its own
// schedule, so it must never decide this itself: it used to call renderAuth() with no user
// when it was ready, which put the sign-in button over the account menu (and hid settings)
// for signed-in people whenever Google loaded after /api/me, as it often does on a phone.
let authState = 'unknown'; // 'unknown' | 'signedIn' | 'signedOut'
let googleReady = false;
let googleButtonRendered = false;

function renderGoogleButton() {
  if (authState !== 'signedOut' || !googleReady || googleButtonRendered) return;
  google.accounts.id.renderButton(document.getElementById('googleSignInBtn'), {
    type: 'standard', shape: 'pill', theme: 'outline', text: 'signin_with', locale: 'he'
  });
  googleButtonRendered = true;
}

function renderAuth(user) {
  const signInBtn = document.getElementById('googleSignInBtn');
  const menuWrap = document.getElementById('accountMenuWrap');
  authState = user ? 'signedIn' : 'signedOut';

  if (user) {
    signInBtn.hidden = true;
    menuWrap.hidden = false;
    document.getElementById('accountDropdownName').textContent = user.name || '';
    document.getElementById('accountDropdownEmail').textContent = user.email || '';
  } else {
    menuWrap.hidden = true;
    signInBtn.hidden = false;
    renderGoogleButton();
  }
}
window.renderAuth = renderAuth;

// Asks the server who is signed in. A failed request (a phone waking up without a connection,
// a server error) says nothing about the session, so it's retried and then reported as
// `unavailable` instead of being mistaken for "signed out".
async function fetchSession() {
  for (const delay of [0, 600, 1800]) {
    if (delay) await new Promise(resolve => setTimeout(resolve, delay));
    try {
      const res = await fetch('/api/me', { cache: 'no-store' });
      if (!res.ok) continue;
      const me = await res.json();
      if (me && me.user !== undefined) return me;
    } catch (e) { /* try again */ }
  }
  return { user: null, business: null, unavailable: true };
}
window.fetchSession = fetchSession;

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

// ---------- Google Identity Services init (retries until the async script is ready) ----------
function initGoogleSignIn() {
  if (!window.google?.accounts?.id) {
    setTimeout(initGoogleSignIn, 100);
    return;
  }
  google.accounts.id.initialize({ client_id: GOOGLE_CLIENT_ID, callback: handleGoogleSignIn });
  googleReady = true;
  renderGoogleButton();
}

initGoogleSignIn();
