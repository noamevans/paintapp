// ===================================================
// התחברות עם Google — Google Identity Services
// ===================================================

const GOOGLE_CLIENT_ID = '460729421632-1cod4ocnq0v24r0bhbjvufl8um263eir.apps.googleusercontent.com';

const AUTH_KEY = 'tzviaBenoamUser_v1';

function decodeJwt(token) {
  const payload = token.split('.')[1];
  const json = decodeURIComponent(
    atob(payload.replace(/-/g, '+').replace(/_/g, '/'))
      .split('')
      .map(c => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2))
      .join('')
  );
  return JSON.parse(json);
}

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
  const payload = decodeJwt(response.credential);
  const user = { name: payload.name, email: payload.email, picture: payload.picture };
  localStorage.setItem(AUTH_KEY, JSON.stringify(user));
  renderAuth();
  if (window.bootstrapApp) await window.bootstrapApp();
}

async function signOut() {
  await fetch('/api/auth?action=logout', { method: 'POST' });
  localStorage.removeItem(AUTH_KEY);
  if (window.google?.accounts?.id) google.accounts.id.disableAutoSelect();
  renderAuth();
  if (window.bootstrapApp) await window.bootstrapApp();
}

function renderAuth() {
  const raw = localStorage.getItem(AUTH_KEY);
  const signInBtn = document.getElementById('googleSignInBtn');
  const menuWrap = document.getElementById('accountMenuWrap');

  if (raw) {
    const user = JSON.parse(raw);
    signInBtn.hidden = true;
    menuWrap.hidden = false;
    document.getElementById('accountDropdownName').textContent = user.name || '';
    document.getElementById('accountDropdownEmail').textContent = user.email || '';
  } else {
    menuWrap.hidden = true;
    signInBtn.hidden = false;
  }
}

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
  google.accounts.id.renderButton(document.getElementById('googleSignInBtn'), {
    type: 'standard', shape: 'pill', theme: 'outline', text: 'signin_with', locale: 'he'
  });
  renderAuth();
}

initGoogleSignIn();
