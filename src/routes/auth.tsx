import { Hono } from 'hono';
import type { Bindings, Variables } from '../lib/types';
import { Layout } from '../lib/layout';
import { verifyPassword, createSession, destroySession, getCurrentUser } from '../lib/auth';
import { logActivity } from '../lib/db';
import { roleHomeUrl } from '../lib/layout';

const app = new Hono<{ Bindings: Bindings; Variables: Variables }>();

app.get('/login', async (c) => {
  const user = await getCurrentUser(c);
  if (user) return c.redirect(roleHomeUrl(user.role));
  const err = c.req.query('err');
  const msg = c.req.query('msg');
  return c.html(<LoginPage err={err} msg={msg} />);
});

app.post('/login', async (c) => {
  const body = await c.req.parseBody();
  const email = String(body.email || '').trim().toLowerCase();
  const password = String(body.password || '');
  if (!email || !password) return c.redirect('/login?err=Missing+credentials');

  const u = await c.env.DB.prepare('SELECT * FROM users WHERE lower(email) = ? AND active = 1').bind(email).first<any>();
  if (!u) return c.redirect('/login?err=Invalid+email+or+password');
  const ok = await verifyPassword(password, u.password_hash);
  if (!ok) return c.redirect('/login?err=Invalid+email+or+password');

  await createSession(c, u.id);
  await c.env.DB.prepare('UPDATE users SET last_login_at = CURRENT_TIMESTAMP WHERE id = ?').bind(u.id).run();
  await logActivity(c.env.DB, u.id, 'user', u.id, 'login');

  // NOTE (April 2026): The forced-change flow was removed per the district's
  // preview-testing feedback. Users can keep their current password for demos, or
  // change their password any time from Profile. If the DB still has the
  // legacy flag set, we clear it here instead of redirecting — so existing
  // sessions aren't bounced to /profile every sign-in.
  if (u.must_change_password) {
    await c.env.DB.prepare('UPDATE users SET must_change_password = 0 WHERE id = ?').bind(u.id).run();
  }
  // Pass welcome=1 on login — each role's home page uses this to auto-launch
  // the guided tour on the user's very first sign-in (gated by localStorage).
  // pwreminder=1 shows a one-time "You can change your password anytime"
  // banner on the role home page (dismissable client-side via localStorage).
  return c.redirect(roleHomeUrl(u.role) + '?welcome=1&pwreminder=1');
});

app.post('/logout', async (c) => {
  const u = await getCurrentUser(c);
  if (u) await logActivity(c.env.DB, u.id, 'user', u.id, 'logout');
  await destroySession(c);
  return c.redirect('/login?msg=Signed+out');
});

export default app;

function LoginPage(props: { err?: string; msg?: string }) {
  return (
    <Layout title="Sign In" user={null}>
      <div class="min-h-[70vh] flex items-center justify-center">
        <div class="w-full max-w-md">
          <div class="text-center mb-6">
            <div class="inline-flex items-center justify-center w-16 h-16 rounded-full bg-aps-navy text-aps-gold font-display text-2xl font-bold">A</div>
            <h1 class="mt-4 font-display text-2xl text-aps-navy">Alexander Public Schools</h1>
            <p class="text-slate-600 text-sm">Marshall Growth Platform · Sign in to continue</p>
          </div>
          {props.err && <div class="mb-4 p-3 rounded bg-red-50 border border-red-200 text-red-800 text-sm">{props.err}</div>}
          {props.msg && <div class="mb-4 p-3 rounded bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm">{props.msg}</div>}
          <form method="post" action="/login" class="bg-white p-6 rounded-lg shadow-sm border border-slate-200 space-y-4">
            <label class="block">
              <span class="block text-sm font-medium text-slate-700 mb-1">Email</span>
              <input name="email" type="email" required autocomplete="username" class="w-full border border-slate-300 rounded-md px-3 py-2 focus:outline-none focus:ring-2 focus:ring-aps-blue" />
            </label>
            <label class="block">
              <span class="block text-sm font-medium text-slate-700 mb-1">Password</span>
              <div class="relative">
                <input id="aps-login-pw" name="password" type="password" required autocomplete="current-password"
                  class="w-full border border-slate-300 rounded-md px-3 py-2 pr-10 focus:outline-none focus:ring-2 focus:ring-aps-blue" />
                <button type="button" id="aps-login-pw-eye"
                  class="absolute right-2 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-800 p-1"
                  aria-label="Show password" title="Show / hide password">
                  <i class="fas fa-eye"></i>
                </button>
              </div>
            </label>
            <button class="w-full bg-aps-navy text-white rounded-md py-2 font-medium hover:bg-aps-blue">Sign in</button>
          </form>
          <p class="text-xs text-slate-500 mt-4 text-center">
            Need access? Contact your district administrator.
          </p>
          {/* Eye toggle for the login password field. */}
          <script dangerouslySetInnerHTML={{ __html: `
            (function(){
              var pw = document.getElementById('aps-login-pw');
              var btn = document.getElementById('aps-login-pw-eye');
              if (!pw || !btn) return;
              btn.addEventListener('click', function(){
                if (pw.type === 'password') { pw.type = 'text';  btn.innerHTML = '<i class="fas fa-eye-slash"></i>'; btn.setAttribute('aria-label','Hide password'); }
                else                        { pw.type = 'password'; btn.innerHTML = '<i class="fas fa-eye"></i>';       btn.setAttribute('aria-label','Show password'); }
              });
            })();
          `}} />
        </div>
      </div>
    </Layout>
  );
}
