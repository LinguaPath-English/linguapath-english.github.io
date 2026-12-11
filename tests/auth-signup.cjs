const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname, '..', 'supabase-auth.js'), 'utf8');
const redirectCode = source.slice(source.indexOf('const AUTH_SITE_URL'), source.indexOf('const setRecoveryMode'));
const handlers = source.slice(source.indexOf('let authPending'), source.indexOf("document.querySelector('#logout-button')"));
const group = '01234567-89ab-4def-8123-456789abcdef';
const official = 'https://linguapath-english.github.io/';

function setup({ search = '', hash = '', status = 200, loginMode = false, result = {} } = {}) {
  const fields = Object.fromEntries(['auth-username', 'auth-password', 'auth-confirm-password', 'auth-error',
    'auth-submit', 'auth-title', 'auth-subtitle', 'forgot-password', 'resend-confirmation'].map(id => [id, {
    value: '', textContent: '', hidden: false, disabled: false, reportValidity: () => true,
    addEventListener(_, callback) { this.click = callback; },
  }]));
  fields['auth-username'].value = 'Learner@Example.com';
  fields['auth-password'].value = fields['auth-confirm-password'].value = 'test-only-password';
  let loaded = false;
  const requests = [];
  const history = { replaceState(_, __, url) { this.url = url; } };
  const context = {
    URL, URLSearchParams, encodeURIComponent, location: { origin: 'https://untrusted.example', pathname: '/', search, hash }, history,
    loginMode, document: { querySelector: selector => fields[selector.slice(1)] },
    authForm: { addEventListener(_, fn) { this.submit = fn; }, reset() {} },
    async authRequest(route, options) {
      requests.push({ route, options });
      if (!status) throw Error('Offline');
      return { status, ok: status === 200, json: async () => result };
    },
    setAuthMode(login) { context.loginMode = login; fields['auth-error'].textContent = ''; },
    setRecoveryMode() {}, localStorage: { setItem() {} }, CLOUD_SESSION_KEY: 'test', cloudSession: null,
    loadCloudUser: async () => { loaded = true; }, Date,
  };
  vm.runInNewContext(redirectCode + handlers, context);
  return { fields, context, requests, history, loaded: () => loaded,
    submit: () => context.authForm.submit({ preventDefault() {}, stopImmediatePropagation() {} }) };
}

(async () => {
  for (const status of [200, 400, 422, 429]) {
    const attempt = setup({ status, search: '?join=' + group });
    await attempt.submit();
    assert.equal(attempt.fields['auth-title'].textContent, 'Check your email');
    assert.match(attempt.fields['auth-subtitle'].textContent, /confirmation link.*return here and log in/);
    assert.equal(attempt.fields['auth-password'].value, '');
    assert.equal(attempt.requests[0].route, 'signup?redirect_to=' + encodeURIComponent(official + '?join=' + group));
    assert.equal(attempt.loaded(), false);
  }
  for (const [button, route] of [['resend-confirmation','resend'], ['forgot-password','recover']]) {
    const outputs = [];
    for (const status of [200, 400, 422, 429]) {
      const attempt = setup({ status, search: '?join=' + group });
      await attempt.fields[button].click();
      const redirect = route === 'resend' ? official + '?join=' + group : official;
      assert.equal(attempt.requests[0].route, route + '?redirect_to=' + encodeURIComponent(redirect));
      assert.equal(JSON.parse(attempt.requests[0].options.body).email, 'learner@example.com');
      outputs.push(attempt.fields['auth-error'].textContent);
    }
    assert.equal(new Set(outputs).size, 1);
  }
  const invalid = setup({ search: '?join=https://untrusted.example/' });
  await invalid.submit();
  assert.equal(invalid.requests[0].route, 'signup?redirect_to=' + encodeURIComponent(official));
  const errors = [];
  for (const status of [400, 422, 429]) {
    const attempt = setup({ status, loginMode: true });
    await attempt.submit();
    errors.push(attempt.fields['auth-error'].textContent);
  }
  assert.equal(new Set(errors).size, 1);
  const failed = setup({ status: 0, loginMode: true });
  await failed.submit();
  assert.match(failed.fields['auth-error'].textContent, /Could not connect/);
  assert.equal(failed.fields['auth-submit'].disabled, false);
  const signedIn = setup({ loginMode: true, result: { access_token: 'fake', user: { id: 'test' } } });
  await signedIn.submit();
  assert.equal(signedIn.loaded(), true);
  const recovery = setup({ hash: '#type=recovery&access_token=test-token&refresh_token=test-refresh' });
  assert.equal(recovery.history.url, '/');
  await recovery.submit();
  assert.equal(recovery.requests[0].options.headers.Authorization, 'Bearer test-token');
  assert.equal(recovery.requests[1].route, 'logout?scope=local');
  console.log('Auth redirects, generic feedback, verified signup, login, and recovery passed.');
})().catch(error => { console.error(error); process.exitCode = 1; });
