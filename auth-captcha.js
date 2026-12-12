// Public Turnstile site key. Keep the verification secret in Supabase Auth.
const TURNSTILE_SITE_KEY = '0x4AAAAAAGqTJbeKNfvjdMij';

const authCaptcha = (() => {
  const container = document.querySelector('[data-auth-captcha]');
  if (!TURNSTILE_SITE_KEY) return { show() {}, hide() {}, payload: () => ({}) };

  const scriptUrl = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
  let widget, loading, token = '', active = false, failed = false;

  function load() {
    if (window.turnstile) return Promise.resolve();
    loading ??= new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = scriptUrl;
      script.async = true;
      script.onload = resolve;
      script.onerror = () => {
        script.remove();
        reject(new Error('Could not load Turnstile'));
      };
      document.head.append(script);
    }).catch(error => { loading = undefined; throw error; });
    return loading;
  }

  async function show() {
    active = true;
    container.hidden = false;
    try {
      await load();
      if (!active || widget !== undefined) return;
      failed = false;
      widget = window.turnstile.render(container, {
        sitekey: TURNSTILE_SITE_KEY,
        size: container.clientWidth < 300 ? 'compact' : 'normal',
        'response-field': false,
        callback(value) { token = value; failed = false; },
        'expired-callback'() { token = ''; },
        'error-callback'() { token = ''; failed = true; },
      });
    } catch {
      failed = true;
    }
  }

  function hide() {
    active = false;
    token = '';
    if (widget !== undefined) window.turnstile.remove(widget);
    widget = undefined;
    container.hidden = true;
  }

  function payload(report) {
    if (!token) {
      report(failed ? 'Verification could not load. Check your connection and try again.' : 'Wait for the security check to finish, then try again.');
      void show();
      return null;
    }
    const payload = { gotrue_meta_security: { captcha_token: token } };
    token = '';
    window.turnstile.reset(widget);
    return payload;
  }

  return { show, hide, payload };
})();

function captchaError(body) {
  return (body?.error_code ?? body?.code) === 'captcha_failed';
}

async function isCaptchaRejection(response) {
  return !response.ok && captchaError(await response.clone().json().catch(() => null));
}

const captchaRetryMessage = 'The security check expired or failed. Complete it and try again.';
