// Cloudflare Worker: вхід в адмінку Decap CMS через GitHub OAuth.
// Змінні (wrangler secret / Dashboard → Settings → Variables):
//   GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET  — з GitHub OAuth App
//   ALLOWED_ORIGIN — адреса вашого сайту, напр. https://example.com
const SCOPE = 'repo,user'; // для публічного репозиторію можна 'public_repo,user'

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/auth') return auth(url, env);
    if (url.pathname === '/callback') return callback(url, request, env);
    return new Response('Decap OAuth proxy', { status: 200 });
  },
};

function auth(url, env) {
  const state = crypto.randomUUID();
  const gh = new URL('https://github.com/login/oauth/authorize');
  gh.searchParams.set('client_id', env.GITHUB_CLIENT_ID);
  gh.searchParams.set('redirect_uri', `${url.origin}/callback`);
  gh.searchParams.set('scope', SCOPE);
  gh.searchParams.set('state', state);
  return new Response(null, {
    status: 302,
    headers: {
      Location: gh.toString(),
      'Set-Cookie': `oauth_state=${state}; HttpOnly; Secure; Path=/; Max-Age=600; SameSite=Lax`,
    },
  });
}

async function callback(url, request, env) {
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  const cookie = (request.headers.get('Cookie') || '').match(/oauth_state=([^;]+)/)?.[1];
  if (!code || !state || state !== cookie) return done(env, 'error', { message: 'Невірний стан авторизації. Спробуйте ще раз.' });
  const res = await fetch('https://github.com/login/oauth/access_token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ client_id: env.GITHUB_CLIENT_ID, client_secret: env.GITHUB_CLIENT_SECRET, code }),
  });
  const data = await res.json();
  if (data.error || !data.access_token) return done(env, 'error', { message: data.error_description || 'Помилка GitHub' });
  return done(env, 'success', { token: data.access_token, provider: 'github' });
}

function done(env, status, content) {
  const msg = `authorization:github:${status}:${JSON.stringify(content)}`;
  const origin = env.ALLOWED_ORIGIN || '*';
  const html = `<!doctype html><meta charset="utf-8"><body><script>
(function () {
  var msg = ${JSON.stringify(msg).replace(/</g, '\\u003c')};
  var allowed = ${JSON.stringify(origin)};
  function receive(e) {
    if (allowed !== '*' && e.origin !== allowed) return;
    window.opener.postMessage(msg, e.origin);
    window.removeEventListener('message', receive);
    window.close();
  }
  window.addEventListener('message', receive, false);
  window.opener.postMessage('authorizing:github', '*');
})();
</script></body>`;
  return new Response(html, { headers: { 'Content-Type': 'text/html;charset=UTF-8' } });
}
