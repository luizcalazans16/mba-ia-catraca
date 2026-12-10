import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import {
  setup, teardown, login, signup, createEvent, eventForm, uniq, buy, waitFor, showcaseCard, ORG_A,
} from './helpers.ts';
import { pool } from '../src/db.ts';
import { gatewayPlan, occupiedSeats, purchaseTicket } from '../src/tickets.ts';

const app = await setup();
after(() => teardown(app));

const orgA = await login(app, ORG_A);
const get = (url: string, cookie?: string) => app.inject({ url, headers: cookie ? { cookie } : {} });
const edit = (id: string, overrides: Parameters<typeof eventForm>[0]) =>
  app.inject({ method: 'POST', url: `/org/events/${id}`, headers: { cookie: orgA }, payload: eventForm(overrides) });
const ticketsOf = async (eventId: string) =>
  (await pool.query('SELECT * FROM tickets WHERE event_id = $1 ORDER BY created_at', [eventId])).rows;
const myStatus = async (cookie: string, code: string) =>
  new RegExp(`class="status">(\\w+)</td><td class="code">${code}<`).exec((await get('/me/tickets', cookie)).body)?.[1];

test('C1 F03-AC1: compra 0001 aparece pendente e confirma, com evento e código', async () => {
  const name = `Show ${uniq()}`;
  const id = await createEvent(app, orgA, { name }, true);
  const p = await signup(app);
  assert.match(await showcaseCard(app, id, p), new RegExp(`action="/events/${id}/buy"`));
  const r = await buy(app, p, id, '4000000000000001');
  assert.equal(r.statusCode, 302);
  assert.equal(r.headers.location, '/me/tickets');
  const [t] = await ticketsOf(id);
  assert.match(t.code, /^[A-Z0-9]{8}$/);
  assert.equal(t.channel, 'web');
  const page = (await get('/me/tickets', p)).body;
  assert.match(page, new RegExp(`<td>${name}</td><td class="status">pendente</td><td class="code">${t.code}<`));
  await waitFor(async () => (await myStatus(p, t.code)) === 'confirmado', 5000, 'confirmado');
});

test('C2 F03-AC2: pendente 0004 ocupa a vaga; recusado libera', async () => {
  const id = await createEvent(app, orgA, { capacity: '1' }, true);
  const p = await signup(app);
  assert.equal((await buy(app, p, id, '4000000000000004')).statusCode, 302);
  const [t] = await ticketsOf(id);
  assert.equal(t.status, 'pending');
  assert.match(await showcaseCard(app, id, p), /Ingressos esgotados/);
  await waitFor(async () => (await myStatus(p, t.code)) === 'recusado', 5000, 'recusado');
  const card = await showcaseCard(app, id, p);
  assert.doesNotMatch(card, /Ingressos esgotados/);
  assert.match(card, new RegExp(`action="/events/${id}/buy"`));
});

test('C3 F03-AC3: sem vaga, vitrine esgotada e compra 409 sem criar ingresso', async () => {
  const id = await createEvent(app, orgA, { capacity: '1' }, true);
  assert.equal((await buy(app, await signup(app), id, '4000000000000001')).statusCode, 302);
  const p2 = await signup(app);
  assert.match(await showcaseCard(app, id, p2), /Ingressos esgotados/);
  assert.match(await showcaseCard(app, id), /Ingressos esgotados/);
  const r = await buy(app, p2, id, '4000000000000001');
  assert.equal(r.statusCode, 409);
  assert.match(r.body, /Ingressos esgotados/);
  assert.equal((await ticketsOf(id)).length, 1);
});

test('C4 F03-AC4 (R07): 30 compras concorrentes em lotação 5 → exatamente 5, em 5 eventos', async () => {
  for (let round = 0; round < 5; round++) {
    const id = await createEvent(app, orgA, { capacity: '5' }, true);
    let maxSeen = 0;
    let done = false;
    // Amostra as vagas ocupadas durante a rajada: nunca pode passar da lotação.
    const sampler = (async () => {
      while (!done) {
        maxSeen = Math.max(maxSeen, await occupiedSeats(pool, id));
        await new Promise((r) => setImmediate(r));
      }
    })();
    const results = await Promise.all(Array.from({ length: 30 }, (_, i) => purchaseTicket({
      eventId: id, buyerEmail: `burst${i}@example.com`, cardNumber: '4000000000000003', channel: i % 2 ? 'web' : 'partner',
    })));
    done = true;
    await sampler;
    assert.equal(results.filter((r) => r.ticket).length, 5, `rodada ${round}`);
    assert.equal(results.filter((r) => r.error === 'sold_out').length, 25, `rodada ${round}`);
    assert.equal((await ticketsOf(id)).length, 5);
    assert.ok(maxSeen <= 5, `ocupadas ${maxSeen}`);
  }
});

test('C5/C12 F03-AC5 (R03): lotação abaixo das ocupadas é rejeitada; igual ou acima aceita', async () => {
  const id = await createEvent(app, orgA, { capacity: '3' }, true);
  const p = await signup(app);
  await buy(app, p, id, '4000000000000003');
  await buy(app, p, id, '4000000000000003');
  const low = await edit(id, { capacity: '1' });
  assert.equal(low.statusCode, 422);
  assert.match(low.body, /A lotação não pode ficar abaixo das vagas ocupadas \(2\)\./);
  assert.equal((await pool.query('SELECT capacity FROM events WHERE id = $1', [id])).rows[0].capacity, 3);
  assert.equal((await edit(id, { capacity: '2' })).statusCode, 302);
  assert.equal((await edit(id, { capacity: '10' })).statusCode, 302);
  assert.equal((await pool.query('SELECT capacity FROM events WHERE id = $1', [id])).rows[0].capacity, 10);
});

test('C6/C12 F03-AC6 (R03): novo preço só vale para compras seguintes', async () => {
  const id = await createEvent(app, orgA, { price: '100,00' }, true);
  const p = await signup(app);
  await buy(app, p, id, '4000000000000001');
  assert.equal((await edit(id, { price: '150,00' })).statusCode, 302);
  await buy(app, p, id, '4000000000000001');
  assert.deepEqual((await ticketsOf(id)).map((t) => t.price_cents), [10000, 15000]);
});

test('C7 F03-AC7 (R09): código é UNIQUE no banco', async () => {
  const { rows } = await pool.query(`SELECT indexdef FROM pg_indexes WHERE tablename = 'tickets'`);
  assert.ok(rows.some((r) => /UNIQUE INDEX .* \(code\)/.test(r.indexdef)), JSON.stringify(rows));
  const id = await createEvent(app, orgA, {}, true);
  const r = await purchaseTicket({ eventId: id, buyerEmail: 'a@example.com', cardNumber: '4000000000000001', channel: 'web' });
  await assert.rejects(pool.query(
    `INSERT INTO tickets (id, event_id, buyer_email, code, price_cents, gateway_result, gateway_due_at, channel)
     VALUES ('tkt_dup', $1, 'b@example.com', $2, 1, 'confirmed', now(), 'web')`, [id, r.ticket!.code]), /duplicate key/);
});

test('C8 F03-AC8: cartão sem 16 dígitos → 422 e nenhum ingresso', async () => {
  const id = await createEvent(app, orgA, {}, true);
  const p = await signup(app);
  for (const card of ['123', '40000000000000011', '400000000000000a', '']) {
    const r = await buy(app, p, id, card);
    assert.equal(r.statusCode, 422, card);
    assert.match(r.body, /Cartão inválido: informe 16 dígitos\./);
  }
  assert.equal((await purchaseTicket({ eventId: id, buyerEmail: 'x', cardNumber: '4000000000000001', channel: 'partner' })).error, 'invalid_request');
  // invalid_request vem antes de event_not_available.
  assert.equal((await purchaseTicket({ eventId: 'evt_nope', buyerEmail: 'a@b.co', cardNumber: '1', channel: 'partner' })).error, 'invalid_request');
  assert.equal((await ticketsOf(id)).length, 0);
});

test('C9 F03-AC9: gatewayPlan cobre os 5 casos', () => {
  assert.deepEqual(gatewayPlan('4000000000000001'), { result: 'confirmed', minMs: 2000, maxMs: 5000 });
  assert.deepEqual(gatewayPlan('4000000000000002'), { result: 'declined', minMs: 2000, maxMs: 5000 });
  assert.deepEqual(gatewayPlan('4000000000000003'), { result: 'confirmed', minMs: 30000, maxMs: 40000 });
  assert.deepEqual(gatewayPlan('4000000000000004'), { result: 'declined', minMs: 30000, maxMs: 40000 });
  assert.deepEqual(gatewayPlan('4000000000009999'), { result: 'declined', minMs: 2000, maxMs: 5000 });
});

test('C10 X02: visitante vai para /login; ingressos só aparecem para o dono', async () => {
  const id = await createEvent(app, orgA, {}, true);
  assert.match(await showcaseCard(app, id), /Entre para comprar/);
  const v = await buy(app, undefined, id, '4000000000000001');
  assert.equal(v.statusCode, 302);
  assert.equal(v.headers.location, '/login');
  assert.equal((await get('/me/tickets')).headers.location, '/login');
  assert.equal((await buy(app, orgA, id, '4000000000000001')).statusCode, 403);
  const a = await signup(app);
  const b = await signup(app);
  await buy(app, a, id, '4000000000000001');
  const [t] = await ticketsOf(id);
  assert.match((await get('/me/tickets', a)).body, new RegExp(t.code));
  assert.doesNotMatch((await get('/me/tickets', b)).body, new RegExp(t.code));
});

test('C11 X03: rascunho, cancelado e inexistente → 404 sem ingresso', async () => {
  const p = await signup(app);
  const draft = await createEvent(app, orgA);
  const cancelled = await createEvent(app, orgA, {}, true);
  await pool.query(`UPDATE events SET status = 'cancelled' WHERE id = $1`, [cancelled]);
  for (const id of [draft, cancelled, 'evt_000000000000']) {
    const r = await buy(app, p, id, '4000000000000001');
    assert.equal(r.statusCode, 404, id);
    assert.match(r.body, /Evento indisponível\./);
  }
  assert.equal((await ticketsOf(draft)).length + (await ticketsOf(cancelled)).length, 0);
});

test('worker só altera pendentes (cancelado continua cancelado)', async () => {
  const id = await createEvent(app, orgA, {}, true);
  const r = await purchaseTicket({ eventId: id, buyerEmail: 'w@example.com', cardNumber: '4000000000000001', channel: 'partner' });
  await pool.query(`UPDATE tickets SET status = 'cancelled' WHERE id = $1`, [r.ticket!.id]);
  await pool.query(`UPDATE tickets SET gateway_due_at = now() - interval '1 second' WHERE id = $1`, [r.ticket!.id]);
  const other = await purchaseTicket({ eventId: id, buyerEmail: 'w@example.com', cardNumber: '4000000000000002', channel: 'partner' });
  await waitFor(async () => (await ticketsOf(id)).find((t) => t.id === other.ticket!.id)?.status === 'declined', 5000, 'declined');
  assert.equal((await ticketsOf(id)).find((t) => t.id === r.ticket!.id)?.status, 'cancelled');
});
