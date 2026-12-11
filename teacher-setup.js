const params = new URLSearchParams(location.hash.slice(1));
let token = params.get('type') === 'invite' ? params.get('access_token') : null;
history.replaceState(null, '', location.pathname);
const form = document.getElementById('teacher-setup');
const status = document.getElementById('setup-message');
form.hidden = !token;
if (!token) status.textContent = 'Open the invitation link from your email to set a password.';
form.addEventListener('submit', async event => {
  event.preventDefault();
  if (!token) return;
  const {password, confirmation} = form.elements;
  if (password.value !== confirmation.value) {
    status.textContent = 'Passwords must match.';
    return;
  }
  event.submitter.disabled = true;
  try {
    const response = await fetch('https://hkqjmbitooohvzjrpqwl.supabase.co/auth/v1/user', {
      method: 'PUT',
      headers: {
        apikey: 'sb_publishable_pPQjL-x6W5jMPmZomRNSGg_bdpcex76',
        Authorization: 'Bearer ' + token,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({password: password.value}),
    });
    if (!response.ok) throw Error('Password could not be saved. Check the password or request a fresh link.');
    form.reset();
    form.hidden = true;
    status.textContent = 'Password saved. You can now sign in as a teacher.';
    const inviteToken = token;
    token = null;
    await fetch('https://hkqjmbitooohvzjrpqwl.supabase.co/auth/v1/logout?scope=local', {
      method: 'POST',
      headers: { apikey: 'sb_publishable_pPQjL-x6W5jMPmZomRNSGg_bdpcex76', Authorization: 'Bearer ' + inviteToken },
    }).catch(() => {});
  } catch (error) {
    status.textContent = error.message;
  } finally {
    event.submitter.disabled = false;
  }
});
