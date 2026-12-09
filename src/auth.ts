import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { pool } from './db.ts';
import { newId, newToken } from './ids.ts';
import { hashPassword, verifyPassword } from './password.ts';
import { err, esc, page } from './html.ts';

export type User = { id: string; name: string; email: string; role: 'participant' | 'organizer' };

declare module 'fastify' {
  interface FastifyRequest {
    user: User | null;
  }
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const isEmail = (v: unknown): v is string => typeof v === 'string' && EMAIL_RE.test(v);

type Form = Record<string, string | undefined>;

async function startSession(reply: FastifyReply, userId: string) {
  const sid = newToken();
  await pool.query('INSERT INTO sessions (id, user_id) VALUES ($1, $2)', [sid, userId]);
  reply.setCookie('sid', sid, { path: '/', httpOnly: true, sameSite: 'lax' });
}

const signupForm = (e?: string, f: Form = {}) => `${err(e)}
<form method="post" action="/signup">
  <label>Nome <input name="name" value="${esc(f.name)}" required></label>
  <label>E-mail <input name="email" type="email" value="${esc(f.email)}" required></label>
  <label>Senha <input name="password" type="password" required></label>
  <button>Criar conta</button>
</form>`;

const loginForm = (e?: string) => `${err(e)}
<form method="post" action="/login">
  <label>E-mail <input name="email" type="email" required></label>
  <label>Senha <input name="password" type="password" required></label>
  <button>Entrar</button>
</form>`;

export function authRoutes(app: FastifyInstance) {
  app.decorateRequest('user', null);

  app.addHook('preHandler', async (req) => {
    const sid = req.cookies.sid;
    if (!sid) return;
    const { rows } = await pool.query<User>(
      'SELECT u.id, u.name, u.email, u.role FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.id = $1',
      [sid],
    );
    req.user = rows[0] ?? null;
  });

  // R13: área de organizador só para organizadores.
  app.addHook('preHandler', async (req, reply) => {
    if (!req.url.startsWith('/org')) return;
    if (!req.user) return reply.redirect('/login');
    if (req.user.role !== 'organizer') {
      return reply.code(403).type('text/html').send(page('Acesso restrito', '<p>Área exclusiva de organizadores.</p>', req.user));
    }
  });

  app.get('/signup', async (req, reply) => reply.type('text/html').send(page('Criar conta', signupForm(), req.user)));

  app.post('/signup', async (req, reply) => {
    const f = (req.body ?? {}) as Form;
    const name = f.name?.trim();
    const fail = (e: string) => reply.code(422).type('text/html').send(page('Criar conta', signupForm(e, f), req.user));
    if (!name) return fail('Informe o nome.');
    if (!isEmail(f.email)) return fail('E-mail inválido.');
    if (!f.password || f.password.length < 6) return fail('A senha precisa ter pelo menos 6 caracteres.');
    const id = newId('usr');
    const r = await pool.query(
      `INSERT INTO users (id, name, email, password_hash, role) VALUES ($1, $2, lower($3), $4, 'participant')
       ON CONFLICT (email) DO NOTHING`,
      [id, name, f.email, hashPassword(f.password)],
    );
    if (r.rowCount === 0) return fail('Já existe uma conta com este e-mail.');
    await startSession(reply, id);
    return reply.redirect('/');
  });

  app.get('/login', async (req, reply) => reply.type('text/html').send(page('Entrar', loginForm(), req.user)));

  app.post('/login', async (req, reply) => {
    const f = (req.body ?? {}) as Form;
    const { rows } = await pool.query<User & { password_hash: string }>(
      'SELECT * FROM users WHERE email = lower($1)',
      [f.email ?? ''],
    );
    const u = rows[0];
    if (!u || !verifyPassword(f.password ?? '', u.password_hash)) {
      return reply.code(401).type('text/html').send(page('Entrar', loginForm('E-mail ou senha inválidos.'), req.user));
    }
    await startSession(reply, u.id);
    return reply.redirect(u.role === 'organizer' ? '/org' : '/');
  });

  app.post('/logout', async (req, reply) => {
    if (req.cookies.sid) await pool.query('DELETE FROM sessions WHERE id = $1', [req.cookies.sid]);
    reply.clearCookie('sid', { path: '/' });
    return reply.redirect('/');
  });
}

export const requireParticipant = async (req: FastifyRequest, reply: FastifyReply) => {
  if (!req.user) return reply.redirect('/login');
  if (req.user.role !== 'participant') return reply.code(403).type('text/html').send(page('Acesso restrito', '<p>Área de participantes.</p>', req.user));
};
