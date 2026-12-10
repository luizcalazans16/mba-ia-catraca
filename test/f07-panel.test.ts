import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { setup, teardown, login, signup, createEvent, eventForm, buy, waitFor, ORG_A, ORG_B } from './helpers.ts';
import { pool } from '../src/db.ts';

const app = await setup();
after(() => teardown(app));

const orgA = await login(app, ORG_A);
const orgB = await login(app, ORG_B);
const KEYS = ['confirmed', 'pending', 'checkins', 'available', 'revenue', 'refunded'] as const;

async function panel(id: string, cookie = orgA) {
  const res = await app.inject({ url: `/org/events/${id}`, headers: { cookie } });
  const out: Record<string, string | undefined> = { status: String(res.statusCode) };
  for (const k of KEYS) out[k] = new RegExp(`<dd id="panel-${k}">([^<]*)</dd>`).exec(res.body)?.[1];
  return out;
}
const statusCount = async (id: string, status: string) =>
  (await pool.query(`SELECT count(*)::int AS n FROM tickets WHERE event_id = $1 AND status = $2`, [id, status])).rows[0].n;
const settled = (id: string, n: number) =>
  waitFor(async () => (await pool.query(`SELECT count(*)::int AS n FROM tickets WHERE event_id = $1 AND status <> 'pending'`, [id])).rows[0].n >= n, 5000, 'gateway');

test('C1/C3: painel com os seis números zerados só na gestão do dono', async () => {
  const id = await createEvent(app, orgA, { capacity: '5' }, true);
  assert.deepEqual(await panel(id), { status: '200', confirmed: '0', pending: '0', checkins: '0', available: '5', revenue: 'R$ 0,00', refunded: '0' });
  const b = await app.inject({ url: `/org/events/${id}`, headers: { cookie: orgB } });
  assert.equal(b.statusCode, 404);
  assert.doesNotMatch(b.body, /panel-/);
});

test('C2: receita usa o preço de cada compra (2×100 + 1×150 = R$ 350,00)', async () => {
  const id = await createEvent(app, orgA, { capacity: '10', price: '100,00' }, true);
  const p = await signup(app);
  await buy(app, p, id, '4000000000000001');
  await buy(app, p, id, '4000000000000001');
  await settled(id, 2);
  const e = await app.inject({ method: 'POST', url: `/org/events/${id}`, headers: { cookie: orgA }, payload: eventForm({ capacity: '10', price: '150,00' }) });
  assert.equal(e.statusCode, 302);
  await buy(app, p, id, '4000000000000001');
  await settled(id, 3);
  const n = await panel(id);
  assert.equal(n.confirmed, '3');
  assert.equal(n.revenue, 'R$ 350,00');
  assert.equal(n.available, '7');
});

test('C1/C4: pendente, recusado, check-in e estornado nos números certos', async () => {
  const id = await createEvent(app, orgA, { capacity: '10' }, true);
  const p = await signup(app);
  for (const card of ['4000000000000001', '4000000000000001', '4000000000000001', '4000000000000002']) await buy(app, p, id, card);
  await settled(id, 4);
  await buy(app, p, id, '4000000000000003'); // fica pendente por muito tempo
  let n = await panel(id);
  assert.deepEqual([n.confirmed, n.pending, n.available, n.revenue], ['3', '1', '6', 'R$ 300,00']); // recusado devolveu a vaga

  const ids = (await pool.query(`SELECT id FROM tickets WHERE event_id = $1 AND status = 'confirmed' ORDER BY id`, [id])).rows.map((r) => r.id);
  await pool.query(`UPDATE tickets SET checked_in = true WHERE id = $1`, [ids[0]]);
  await pool.query(`UPDATE tickets SET status = 'refunded' WHERE id = $1`, [ids[1]]);
  n = await panel(id);
  assert.deepEqual(n, { status: '200', confirmed: '2', pending: '1', checkins: '1', available: '7', revenue: 'R$ 200,00', refunded: '1' });

  // Conferência por SQL.
  assert.equal(Number(n.confirmed), await statusCount(id, 'confirmed'));
  assert.equal(Number(n.pending), await statusCount(id, 'pending'));
  assert.equal(Number(n.refunded), await statusCount(id, 'refunded'));
  assert.equal(await statusCount(id, 'declined'), 1);
});

test('C4: evento cancelado mostra 0 vagas', async () => {
  const id = await createEvent(app, orgA, { capacity: '3' }, true);
  await pool.query(`UPDATE events SET status = 'cancelled' WHERE id = $1`, [id]);
  assert.equal((await panel(id)).available, '0');
});
