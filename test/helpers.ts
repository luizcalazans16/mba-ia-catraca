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

// datetime-local (-03:00) ~30 dias à frente; `days` negativo dá uma data passada.
export const futureDate = (days = 30) => new Date(Date.now() + days * 86400_000 - 3 * 3600_000).toISOString().slice(0, 16);

export type EventForm = { name: string; venue: string; startsAt: string; capacity: string; price: string };
export const eventForm = (overrides: Partial<EventForm> = {}): EventForm => ({
  name: `Evento ${uniq()}`, venue: 'Teatro Central', startsAt: futureDate(), capacity: '100', price: '100,00', ...overrides,
});

// Cria um evento (rascunho) como o organizador do cookie e devolve o id; `publish` já publica.
export async function createEvent(app: App, cookie: string, overrides: Partial<EventForm> = {}, publish = false): Promise<string> {
  const res = await app.inject({ method: 'POST', url: '/org/events', headers: { cookie }, payload: eventForm(overrides) });
  const id = /^\/org\/events\/(evt_[0-9a-f]+)$/.exec(String(res.headers.location ?? ''))?.[1];
  if (res.statusCode !== 302 || !id) throw new Error(`createEvent failed: ${res.statusCode} ${res.body}`);
  if (publish) await app.inject({ method: 'POST', url: `/org/events/${id}/publish`, headers: { cookie } });
  return id;
}

// Compra pela vitrine como o participante do cookie.
export const buy = (app: App, cookie: string | undefined, eventId: string, cardNumber: string) =>
  app.inject({ method: 'POST', url: `/events/${eventId}/buy`, headers: cookie ? { cookie } : {}, payload: { cardNumber } });

// Espera `fn` devolver algo verdadeiro (polling curto), ou falha após `timeoutMs`.
export async function waitFor<T>(fn: () => Promise<T>, timeoutMs = 5000, label = 'condição'): Promise<T> {
  const end = Date.now() + timeoutMs;
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > end) throw new Error(`timeout esperando ${label}`);
    await sleep(20);
  }
}

// Card do evento na vitrine (HTML do <article>).
export const showcaseCard = async (app: App, eventId: string, cookie?: string) => {
  const res = await app.inject({ url: '/', headers: cookie ? { cookie } : {} });
  return new RegExp(`<article class="event" id="${eventId}">[\\s\\S]*?</article>`).exec(res.body)?.[0] ?? '';
};
