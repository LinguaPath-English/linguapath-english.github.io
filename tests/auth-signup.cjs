const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname, '..', 'supabase-auth.js'), 'utf8');
const captchaCode = fs.readFileSync(path.join(__dirname, '..', 'auth-captcha.js'), 'utf8');
const redirectCode = source.slice(source.indexOf('const AUTH_SITE_URL'), source.indexOf('const setRecoveryMode'));
const handlers = source.slice(source.indexOf('let authPending'), source.indexOf("document.querySelector('#logout-button')"));
const group = '01234567-89ab-4def-8123-456789abcdef';
const official = 'https://linguapath-english.github.io/';

function setup({ search = '', hash = '', status = 200, loginMode = false, result = {}, captcha = false } = {}) {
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
  const widget = { clientWidth: 280, resets: 0 };
  fields['data-auth-captcha'] = widget;
  const turnstile = {
    render(container, options) { assert.equal(container, widget); widget.options = options; return 'widget'; },
    reset(id) { assert.equal(id, 'widget'); widget.resets++; },
    remove(id) { assert.equal(id, 'widget'); },
  };
  const context = { window: { turnstile },
    URL, URLSearchParams, encodeURIComponent, location: { origin: 'https://untrusted.example', pathname: '/', search, hash }, history,
    loginMode, document: { querySelector: selector => fields[selector === '[data-auth-captcha]' ? 'data-auth-captcha' : selector.slice(1)] },
    authForm: { addEventListener(_, fn) { this.submit = fn; }, reset() {} },
    async authRequest(route, options) {
      requests.push({ route, options });
      if (!status) throw Error('Offline');
      const response = { status, ok: status === 200, json: async () => result };
      return { ...response, clone: () => response };
    },
    setAuthMode(login) { context.loginMode = login; fields['auth-error'].textContent = ''; },
    setRecoveryMode() {}, localStorage: { setItem() {} }, CLOUD_SESSION_KEY: 'test', cloudSession: null,
    loadCloudUser: async () => { loaded = true; }, Date,
  };
  vm.runInNewContext((captcha
    ? captchaCode.replace(/const TURNSTILE_SITE_KEY = .*;/, "const TURNSTILE_SITE_KEY = 'mock-site-key';")
    : captchaCode.replace(/const TURNSTILE_SITE_KEY = .*;/, "const TURNSTILE_SITE_KEY = '';")) + redirectCode + handlers, context);
  return { fields, widget, showCaptcha: () => vm.runInContext('authCaptcha.show()', context), context, requests, history, loaded: () => loaded,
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
  const unrelated = setup({ search: '?join=' + group + '&next=https://untrusted.example/&redirect_to=https://untrusted.example/' });
  await unrelated.submit();
  assert.equal(unrelated.requests[0].route, 'signup?redirect_to=' + encodeURIComponent(official + '?join=' + group));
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
  for (const action of ['sign-in', 'signup', 'forgot-password', 'resend-confirmation']) {
    const attempt = setup({ captcha: true, loginMode: action === 'sign-in', status: 400,
      result: { code: 400, error_code: 'captcha_failed' } });
    const submit = () => attempt.fields[action]?.click() ?? attempt.submit();
    await attempt.showCaptcha();
    assert.equal(attempt.widget.options.size, 'compact');
    await submit();
    assert.equal(attempt.requests.length, 0);
    assert.match(attempt.fields['auth-error'].textContent, /security check/);
    attempt.widget.options.callback('expires');
    attempt.widget.options['expired-callback']();
    await submit();
    assert.equal(attempt.requests.length, 0);
    attempt.widget.options.callback('one-use-token');
    await submit();
    assert.equal(attempt.requests.length, 1);
    assert.equal(JSON.parse(attempt.requests[0].options.body).gotrue_meta_security.captcha_token, 'one-use-token');
    assert.equal(attempt.widget.resets, 1);
    assert.match(attempt.fields['auth-error'].textContent, /expired or failed/);
    await submit();
    assert.equal(attempt.requests.length, 1);
  }
  assert.equal(JSON.parse(recovery.requests[0].options.body).gotrue_meta_security, undefined);
  console.log('Auth redirects, generic feedback, CAPTCHA, verified signup, login, and recovery passed.');
})().catch(error => { console.error(error); process.exitCode = 1; });
