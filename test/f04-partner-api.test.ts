import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { setup, teardown, login, createEvent, buy, ORG_A, PART } from './helpers.ts';
import { pool } from '../src/db.ts';

const app = await setup();
after(() => teardown(app));

const KEY = process.env.PARTNER_API_KEY ?? 'test-key';
const orgA = await login(app, ORG_A);
const part = await login(app, PART);

type Res = Awaited<ReturnType<typeof app.inject>>;
const api = (method: 'GET' | 'POST', url: string, opts: { key?: string | null; payload?: unknown; raw?: string } = {}): Promise<Res> => {
  const headers: Record<string, string> = {};
  if (opts.key !== null) headers['x-api-key'] = opts.key ?? KEY;
  if (opts.raw !== undefined) headers['content-type'] = 'application/json';
  return app.inject({ method, url: `/api/partner${url}`, headers, payload: opts.raw ?? (opts.payload as object) });
};
const listed = async () => (await api('GET', '/events')).json() as Record<string, unknown>[];
const find = async (id: string) => (await listed()).find((e) => e.id === id);
const purchase = (id: string, payload: unknown = { buyerEmail: 'parceiro@example.com', cardNumber: '4111111111110003' }, key?: string | null) =>
  api('POST', `/events/${id}/purchases`, { payload, key });

test('C1: lista só publicados, com exatamente os campos do contrato', async () => {
  const pub = await createEvent(app, orgA, { capacity: '7', price: '25,50' }, true);
  const draft = await createEvent(app, orgA);
  const cancelled = await createEvent(app, orgA, {}, true);
  await pool.query(`UPDATE events SET status = 'cancelled' WHERE id = $1`, [cancelled]);
  const res = await api('GET', '/events');
  assert.equal(res.statusCode, 200);
  const ids = (res.json() as { id: string }[]).map((e) => e.id);
  assert.ok(!ids.includes(draft) && !ids.includes(cancelled));
  const ev = await find(pub);
  assert.deepEqual(Object.keys(ev!).sort(), ['availableSeats', 'id', 'name', 'priceCents', 'startsAt']);
  assert.equal(ev!.priceCents, 2550);
  assert.equal(ev!.availableSeats, 7);
  assert.equal(new Date(ev!.startsAt as string).toISOString(), ev!.startsAt);
});
