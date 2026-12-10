(() => {
  const inviteUrl = new URL(location.href);
  const code = inviteUrl.searchParams.get('join');
  if (!code) return;
  const validCode = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(code);

  const dialog = document.querySelector('#group-invite');
  const status = document.querySelector('#group-invite-status');
  const joinButton = document.querySelector('#group-invite-join');
  const closeButton = document.querySelector('#group-invite-close');
  let dismissed = false;

  if (validCode) {
    const returnUrl = new URL('./', location.href);
    returnUrl.searchParams.set('join', code);
    window.lpGroupSignupPath = () => 'signup?redirect_to=' + encodeURIComponent(returnUrl.href);
    const note = document.createElement('p');
    note.className = 'muted';
    note.textContent = 'Sign in or create an account to accept your group invitation.';
    document.querySelector('#auth-form').before(note);
    dialog.addEventListener('close', () => note.remove(), { once: true });
  }

  async function requestJoin(joinGroup) {
    const user = window.__lpCloudUser;
    if (dismissed || !user || joinButton.disabled) return;
    if (!dialog.open) dialog.showModal();
    joinButton.disabled = true;
    joinButton.hidden = true;
    status.textContent = joinGroup ? 'Joining group…' : 'Checking your invitation…';
    try {
      if (!validCode) throw Error('This join link is invalid. Ask your teacher for a new one.');
      if (!await refreshCloudSession()) throw Error('Sign in again to join your group.');
      const response = await fetch(SUPABASE_URL + '/rest/v1/rpc/student_join_group', {
        method: 'POST',
        headers: authHeaders(cloudSession.access_token),
        body: JSON.stringify({ invite_code: code, join_group: joinGroup }),
      });
      const result = await response.json();
      if (dismissed || user !== window.__lpCloudUser) return;
      if (!response.ok) throw Error(result.message || 'Could not open this group invitation.');
      if (joinGroup) {
        status.textContent = 'You joined ' + result + '.';
        closeButton.textContent = 'Continue to LinguaPath';
        window.dispatchEvent(new Event('lp:group-joined'));
      } else {
        status.textContent = 'Join ' + result + ' to see your class assignments. Your practice progress stays with your account.';
        joinButton.hidden = false;
        joinButton.focus();
      }
    } catch (error) {
      if (!dismissed) {
        status.textContent = error.message;
        if (joinGroup) joinButton.hidden = false;
      }
    } finally {
      joinButton.disabled = false;
      if (!joinButton.hidden && dialog.open) joinButton.focus();
    }
  }

  joinButton.onclick = () => requestJoin(true);
  closeButton.onclick = () => dialog.close();
  dialog.addEventListener('close', () => {
    dismissed = true;
    delete window.lpGroupSignupPath;
    const url = new URL(location.href);
    url.searchParams.delete('join');
    history.replaceState(history.state, '', url);
  });
  window.addEventListener('lp:cloud-ready', () => requestJoin(false));
  if (window.lpCloudReady) requestJoin(false);
})();
