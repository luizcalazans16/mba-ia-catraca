import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { setup, teardown, login, signup, createEvent, eventForm, buy, waitFor, showcaseCard, sleep, ORG_A, ORG_B } from './helpers.ts';
import { pool } from '../src/db.ts';
import { findOwnedEvent } from '../src/events.ts';
import { availableSeats, occupiedSeats, purchaseTicket, settleDueTickets } from '../src/tickets.ts';

const app = await setup();
after(() => teardown(app));

const orgA = await login(app, ORG_A);
const orgB = await login(app, ORG_B);
const post = (url: string, cookie: string, payload?: object) => app.inject({ method: 'POST', url, headers: { cookie }, payload });
const cancel = (id: string, cookie = orgA) => post(`/org/events/${id}/cancel`, cookie);
const statuses = async (eventId: string) =>
  (await pool.query<{ status: string }>('SELECT status FROM tickets WHERE event_id = $1 ORDER BY created_at, id', [eventId])).rows.map((r) => r.status);
const eventStatus = async (id: string) => (await pool.query('SELECT status FROM events WHERE id = $1', [id])).rows[0].status;

test('C1 F06-AC1: cancelado sai da vitrine e não aceita compra', async () => {
  const id = await createEvent(app, orgA, {}, true);
  const p = await signup(app);
  assert.notEqual(await showcaseCard(app, id, p), '');
  const manage = (await app.inject({ url: `/org/events/${id}`, headers: { cookie: orgA } })).body;
  assert.match(manage, new RegExp(`action="/org/events/${id}/cancel"`));
  assert.match(manage, /irreversível/);
  const r = await cancel(id);
  assert.equal(r.statusCode, 302);
  assert.equal(r.headers.location, `/org/events/${id}`);
  assert.equal(await showcaseCard(app, id, p), '');
  assert.equal((await buy(app, p, id, '4000000000000001')).statusCode, 404);
  assert.deepEqual(await statuses(id), []);
});

test('C2/C6 F06-AC2, X09: gestão sem edição nem Publicar; edição, publicação e novo cancelamento → 409', async () => {
  for (const publish of [true, false]) {
    const id = await createEvent(app, orgA, {}, publish);
    assert.equal((await cancel(id)).statusCode, 302);
    const manage = (await app.inject({ url: `/org/events/${id}`, headers: { cookie: orgA } })).body;
    assert.match(manage, /Evento cancelado\./);
    assert.doesNotMatch(manage, /name="name"/);
    assert.doesNotMatch(manage, /Publicar/);
    assert.doesNotMatch(manage, /\/cancel"/);
    assert.equal((await post(`/org/events/${id}`, orgA, eventForm({ name: 'Mudou' }))).statusCode, 409);
    assert.equal((await post(`/org/events/${id}/publish`, orgA)).statusCode, 409);
    assert.equal((await cancel(id)).statusCode, 409);
    assert.equal(await eventStatus(id), 'cancelled');
    assert.notEqual((await pool.query('SELECT name FROM events WHERE id = $1', [id])).rows[0].name, 'Mudou');
  }
});

test('C3 F06-AC3: confirmado → refunded, pendente → cancelled (imediato)', async () => {
  const id = await createEvent(app, orgA, {}, true);
  const p = await signup(app);
  await buy(app, p, id, '4000000000000001');
  await waitFor(async () => (await statuses(id))[0] === 'confirmed', 5000, 'confirmado');
  await buy(app, p, id, '4000000000000003');
  assert.deepEqual(await statuses(id), ['confirmed', 'pending']);
  assert.equal((await cancel(id)).statusCode, 302);
  assert.deepEqual(await statuses(id), ['refunded', 'cancelled']);
});

test('C4/C7 F06-AC4, X10: pendente 0003 cancelado continua cancelled após o prazo do gateway', async () => {
  const id = await createEvent(app, orgA, {}, true);
  const p = await signup(app);
  await buy(app, p, id, '4000000000000003');
  await buy(app, p, id, '4000000000000004');
  assert.equal((await cancel(id)).statusCode, 302);
  // Espera o prazo do gateway passar (escala de teste) e força mais um ciclo do worker.
  await waitFor(async () => (await pool.query(
    `SELECT bool_and(gateway_due_at < now() - interval '200 milliseconds') AS ok FROM tickets WHERE event_id = $1`, [id])).rows[0].ok,
  5000, 'prazo do gateway');
  await settleDueTickets();
  await sleep(300);
  assert.deepEqual(await statuses(id), ['cancelled', 'cancelled']);
});

test('C5 F06-AC5: evento cancelado tem 0 vagas', async () => {
  const id = await createEvent(app, orgA, { capacity: '10' }, true);
  await cancel(id);
  const ev = (await findOwnedEvent((await pool.query('SELECT organizer_id FROM events WHERE id = $1', [id])).rows[0].organizer_id, id))!;
  assert.equal(availableSeats(ev, await occupiedSeats(pool, id)), 0);
});

test('R11: compra concorrente com cancelamento nunca deixa ingresso ativo em evento cancelado', async () => {
  for (let round = 0; round < 5; round++) {
    const id = await createEvent(app, orgA, {}, true);
    const buys = Array.from({ length: 20 }, (_, i) => purchaseTicket({
      eventId: id, buyerEmail: `race${i}@example.com`, cardNumber: i % 2 ? '4000000000000001' : '4000000000000003', channel: 'web',
    }));
    const [c] = await Promise.all([cancel(id), ...buys]);
    assert.equal(c.statusCode, 302);
    assert.equal(await eventStatus(id), 'cancelled');
    assert.deepEqual((await statuses(id)).filter((s) => s === 'pending' || s === 'confirmed'), [], `rodada ${round}`);
  }
});

test('C8: organizador B não cancela evento de A', async () => {
  const id = await createEvent(app, orgA, {}, true);
  assert.equal((await cancel(id, orgB)).statusCode, 404);
  assert.equal(await eventStatus(id), 'published');
});
