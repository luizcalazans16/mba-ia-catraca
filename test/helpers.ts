import { buildApp } from '../src/app.ts';
import { migrate, pool } from '../src/db.ts';
import { seed } from '../src/seed.ts';

export type App = Awaited<ReturnType<typeof buildApp>>;

export async function setup(): Promise<App> {
  await migrate();
  await seed();
  return buildApp();
}

export async function teardown(app: App) {
  await app.close();
  await pool.end();
}

export const uniq = () => Math.random().toString(36).slice(2, 10);

const cookieOf = (res: { headers: Record<string, unknown> }) => {
  const sc = res.headers['set-cookie'];
  const raw = Array.isArray(sc) ? sc.join(';') : String(sc ?? '');
  return /sid=([^;]+)/.exec(raw)?.[1] ?? '';
};

export async function login(app: App, email: string, password = 'catraca123'): Promise<string> {
  const res = await app.inject({ method: 'POST', url: '/login', payload: { email, password } });
  const sid = cookieOf(res);
  if (!sid) throw new Error(`login failed for ${email}: ${res.statusCode}`);
  return `sid=${sid}`;
}

export async function signup(app: App, email = `p_${uniq()}@example.com`): Promise<string> {
  const res = await app.inject({ method: 'POST', url: '/signup', payload: { name: 'Pessoa', email, password: 'segredo1' } });
  const sid = cookieOf(res);
  if (!sid) throw new Error(`signup failed: ${res.statusCode} ${res.body}`);
  return `sid=${sid}`;
}

export const ORG_A = 'org.a@catraca.dev';
export const ORG_B = 'org.b@catraca.dev';
export const PART = 'participante@catraca.dev';

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
