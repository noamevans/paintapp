// ===================================================
// התחברות עם Google — Google Identity Services (client-side only)
// ===================================================

// Create an OAuth client ID at https://console.cloud.google.com/apis/credentials
// (Web application, add this site's URL under "Authorized JavaScript origins"),
// then paste it below. Until this is set, the "coming soon" button stays shown.
const GOOGLE_CLIENT_ID = 'YOUR_GOOGLE_CLIENT_ID.apps.googleusercontent.com';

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

function handleGoogleSignIn(response) {
  const payload = decodeJwt(response.credential);
  const user = { name: payload.name, email: payload.email, picture: payload.picture };
  localStorage.setItem(AUTH_KEY, JSON.stringify(user));
  renderAuth();
}

function signOut() {
  localStorage.removeItem(AUTH_KEY);
  if (window.google?.accounts?.id) google.accounts.id.disableAutoSelect();
  renderAuth();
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
