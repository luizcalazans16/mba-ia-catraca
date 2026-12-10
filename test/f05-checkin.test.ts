import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { setup, teardown, login, signup, createEvent, buy, waitFor, ORG_A, ORG_B } from './helpers.ts';
import { pool } from '../src/db.ts';
import { purchaseTicket } from '../src/tickets.ts';

const app = await setup();
after(() => teardown(app));

const orgA = await login(app, ORG_A);
const orgB = await login(app, ORG_B);

const checkin = (eventId: string, code: string, cookie = orgA) =>
  app.inject({ method: 'POST', url: `/org/events/${eventId}/checkin`, headers: { cookie }, payload: { code } });
const msgOf = async (eventId: string, code: string) => {
  const r = await checkin(eventId, code);
  assert.equal(r.statusCode, 200);
  return /<p class="msg" id="msg">([^<]*)<\/p>/.exec(r.body)?.[1];
};
const statusOf = async (code: string) => (await pool.query('SELECT status FROM tickets WHERE code = $1', [code])).rows[0]?.status;
const checkedIn = async (code: string) => (await pool.query('SELECT checked_in FROM tickets WHERE code = $1', [code])).rows[0]?.checked_in;
const cancelEvent = (id: string) => pool.query(`UPDATE events SET status = 'cancelled' WHERE id = $1`, [id]);

// Compra pela vitrine e devolve o código; `until` espera o gateway chegar ao status.
async function ticket(eventId: string, card: string, until?: string): Promise<string> {
  const p = await signup(app);
  assert.equal((await buy(app, p, eventId, card)).statusCode, 302);
  const { rows } = await pool.query(
    `SELECT code FROM tickets WHERE event_id = $1 ORDER BY created_at DESC LIMIT 1`, [eventId]);
  const code = rows[0].code as string;
  if (until) await waitFor(async () => (await statusOf(code)) === until, 5000, until);
  return code;
}

test('C4: formulário de check-in na gestão; outro organizador → 404', async () => {
  const id = await createEvent(app, orgA, {}, true);
  const page = (await app.inject({ url: `/org/events/${id}`, headers: { cookie: orgA } })).body;
  assert.match(page, new RegExp(`<form method="post" action="/org/events/${id}/checkin"`));
  assert.match(page, /name="code"/);
  const code = await ticket(id, '4000000000000001', 'confirmed');
  const r = await checkin(id, code, orgB);
  assert.equal(r.statusCode, 404);
  assert.doesNotMatch(r.body, /id="msg"/);
  assert.equal(await checkedIn(code), false);
});

test('C1/C2: confirmado libera uma vez; inválido; pendente/recusado; cancelado', async () => {
  const id = await createEvent(app, orgA, {}, true);
  const ok = await ticket(id, '4000000000000001', 'confirmed');
  const pending = await ticket(id, '4000000000000004');
  const declined = await ticket(id, '4000000000000002', 'declined');
  assert.equal(await msgOf(id, 'ZZZZZZZZ'), 'Ingresso inválido para este evento');
  assert.equal(await msgOf(id, pending), 'Ingresso não confirmado');
  assert.equal(await msgOf(id, declined), 'Ingresso não confirmado');
  const r = await checkin(id, ` ${ok.toLowerCase()} `);
  assert.match(r.body, /<p class="msg" id="msg">Entrada liberada<\/p>/);
  assert.match(r.body, new RegExp(`action="/org/events/${id}/checkin"`));
  assert.match(r.body, new RegExp(`href="/org/events/${id}"`));
  assert.equal(await checkedIn(ok), true);
  assert.equal(await msgOf(id, ok), 'Ingresso já utilizado');

  const id2 = await createEvent(app, orgA, {}, true);
  const ok2 = await ticket(id2, '4000000000000001', 'confirmed');
  await cancelEvent(id2);
  assert.equal(await msgOf(id2, ok2), 'Evento cancelado');
  assert.equal(await checkedIn(ok2), false);
});

test('C3: ordem R10 — cancelado antes de não confirmado e de já utilizado', async () => {
  const id = await createEvent(app, orgA, {}, true);
  const pending = await ticket(id, '4000000000000004');
  const used = await ticket(id, '4000000000000001', 'confirmed');
  assert.equal(await msgOf(id, used), 'Entrada liberada');
  await cancelEvent(id);
  assert.equal(await statusOf(pending), 'pending');
  assert.equal(await msgOf(id, pending), 'Evento cancelado');
  assert.equal(await msgOf(id, used), 'Evento cancelado');
});

test('C4 X07: código válido de outro evento → inválido', async () => {
  const a = await createEvent(app, orgA, {}, true);
  const b = await createEvent(app, orgA, {}, true);
  const code = await ticket(a, '4000000000000001', 'confirmed');
  assert.equal(await msgOf(b, code), 'Ingresso inválido para este evento');
  assert.equal(await checkedIn(code), false);
});

test('C5 X08: ingresso do canal partner pendente → não confirmado; confirmado → liberada', async () => {
  const id = await createEvent(app, orgA, {}, true);
  const r = await purchaseTicket({ eventId: id, buyerEmail: 'parceiro@example.com', cardNumber: '4000000000000003', channel: 'partner' });
  const code = r.ticket!.code;
  assert.equal(await msgOf(id, code), 'Ingresso não confirmado');
  await waitFor(async () => (await statusOf(code)) === 'confirmed', 5000, 'confirmed');
  assert.equal(await msgOf(id, code), 'Entrada liberada');
});

test('concorrência: check-ins simultâneos do mesmo código liberam uma só entrada', async () => {
  const id = await createEvent(app, orgA, {}, true);
  const code = await ticket(id, '4000000000000001', 'confirmed');
  const msgs = await Promise.all(Array.from({ length: 10 }, () => msgOf(id, code)));
  assert.equal(msgs.filter((m) => m === 'Entrada liberada').length, 1);
  assert.equal(msgs.filter((m) => m === 'Ingresso já utilizado').length, 9);
});
