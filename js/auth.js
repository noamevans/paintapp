// ===================================================
// התחברות עם Google — Google Identity Services (client-side only)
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
  const res = await fetch('/api/auth/google', {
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
  await fetch('/api/auth/logout', { method: 'POST' });
  localStorage.removeItem(AUTH_KEY);
  if (window.google?.accounts?.id) google.accounts.id.disableAutoSelect();
  renderAuth();
  if (window.bootstrapApp) await window.bootstrapApp();
}

function renderAuth() {
  const raw = localStorage.getItem(AUTH_KEY);
  const signInBtn = document.getElementById('googleSignInBtn');
  const chip = document.getElementById('userChip');

  if (raw) {
    const user = JSON.parse(raw);
    signInBtn.hidden = true;
    chip.hidden = false;
    document.getElementById('userAvatar').src = user.picture;
    document.getElementById('userName').textContent = user.name;
  } else {
    chip.hidden = true;
    signInBtn.hidden = false;
  }
}

window.addEventListener('load', () => {
  if (GOOGLE_CLIENT_ID.startsWith('YOUR_') || !window.google?.accounts?.id) return;

  document.getElementById('googleFallbackBtn').hidden = true;
  document.getElementById('signOutBtn').addEventListener('click', signOut);

  google.accounts.id.initialize({ client_id: GOOGLE_CLIENT_ID, callback: handleGoogleSignIn });
  google.accounts.id.renderButton(document.getElementById('googleSignInBtn'), {
    type: 'standard', shape: 'pill', theme: 'outline', text: 'signin_with', locale: 'he'
  });

  renderAuth();
});
