const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname, '..', 'supabase-auth.js'), 'utf8');
const handler = source.slice(source.indexOf("authForm.addEventListener('submit'"), source.indexOf("authToggle.addEventListener('click'"));
const emailPath = source.slice(source.indexOf('function authEmailPath'), source.indexOf('let recoveryToken'));
const resend = source.slice(source.indexOf('const resendConfirmation'), source.indexOf("document.querySelector('#forgot-password').addEventListener"));

async function check(ok, result, redirect) {
  const fields = Object.fromEntries(['auth-username', 'auth-password', 'auth-confirm-password', 'auth-error', 'forgot-password', 'auth-title', 'auth-subtitle'].map(id => [id, { value: '', textContent: '', hidden: false }]));
  fields['auth-username'].value = 'learner@example.com';
  fields['auth-password'].value = fields['auth-confirm-password'].value = 'test-only-password';
  let submit, loaded = false;
  const context = { window: { lpGroupAuthRedirect: redirect }, encodeURIComponent, recoveryToken: '', loginMode: false, document: { querySelector: selector => fields[selector.slice(1)] },
    authForm: { addEventListener: (_, fn) => { submit = fn; } },
    authRequest: async (route) => { assert.equal(route, redirect ? 'signup?redirect_to=' + encodeURIComponent(redirect) : 'signup'); return { ok, json: async () => result }; },
    setAuthMode: login => { context.loginMode = login; fields['auth-error'].textContent = ''; },
    localStorage: { setItem() {} }, CLOUD_SESSION_KEY: 'test', cloudSession: null,
    loadCloudUser: async () => { loaded = true; }, Date };
  vm.runInNewContext(emailPath + handler, context);
  await submit({ preventDefault() {}, stopImmediatePropagation() {} });
  return { fields, context, loaded };
}

async function checkResend(status, valid = true) {
  let click;
  let calls = 0;
  const button = { hidden: true, addEventListener: (_, callback) => { click = callback; } };
  const feedback = {};
  const email = { value: 'Learner@Example.com', reportValidity: () => valid };
  const redirect = 'https://example.test/?join=code';
  const fields = { '#resend-confirmation': button, '#auth-error': feedback, '#auth-username': email };
  vm.runInNewContext(emailPath + resend, {
    window: { lpGroupAuthRedirect: redirect }, encodeURIComponent,
    document: { querySelector: selector => fields[selector] },
    authRequest: async (route, options) => {
      calls++;
      assert.equal(button.disabled, true);
      assert.equal(route, 'resend?redirect_to=' + encodeURIComponent(redirect));
      assert.deepEqual(JSON.parse(options.body), { type: 'signup', email: 'learner@example.com' });
      if (!status) throw Error('Offline');
      return { status, ok: status === 200 };
    },
  });
  assert.equal(button.hidden, false);
  await click();
  assert.equal(calls, valid ? 1 : 0);
  assert.equal(!!button.disabled, false);
  return feedback.textContent;
}

(async () => {
  const success = await check(true, { user: { id: 'test' } });
  assert.equal(success.context.loginMode, true);
  assert.equal(success.fields['auth-title'].textContent, 'Check your email');
  assert.match(success.fields['auth-subtitle'].textContent, /confirmation link.*return here and log in.*spam or junk/);
  assert.equal(success.fields['auth-password'].value, '');
  assert.equal(success.fields['auth-confirm-password'].value, '');
  assert.equal(success.fields['auth-username'].value, 'learner@example.com');
  assert.equal(success.fields['auth-error'].textContent, '');
  assert.equal(success.loaded, false);
  const invite = await check(true, { user: { id: 'test' } }, 'https://example.test/?join=code');
  assert.equal(invite.fields['auth-title'].textContent, 'Check your email');
  const failure = await check(false, { message: 'Email rate limit exceeded' });
  assert.equal(failure.context.loginMode, false);
  assert.equal(failure.fields['auth-error'].textContent, 'Email rate limit exceeded');
  assert.equal((await check(true, { access_token: 'fake', user: { id: 'test' } })).loaded, true);
  assert.match(await checkResend(200), /If this account needs confirmation/);
  assert.match(await checkResend(429), /wait a minute/);
  assert.match(await checkResend(500), /Could not request/);
  assert.match(await checkResend(0), /Could not connect/);
  assert.equal(await checkResend(200, false), undefined);
  console.log('Signup confirmation instructions, login transition, errors, and immediate-session behavior passed.');
})().catch(error => { console.error(error); process.exitCode = 1; });
