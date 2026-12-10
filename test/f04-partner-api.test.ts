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

test('C2: compra válida → 202 pending pelo canal partner', async () => {
  const id = await createEvent(app, orgA, {}, true);
  const res = await purchase(id);
  assert.equal(res.statusCode, 202);
  const body = res.json();
  assert.deepEqual(Object.keys(body).sort(), ['code', 'status', 'ticketId']);
  assert.equal(body.status, 'pending');
  const { rows } = await pool.query('SELECT channel, buyer_email, code FROM tickets WHERE id = $1', [body.ticketId]);
  assert.deepEqual(rows[0], { channel: 'partner', buyer_email: 'parceiro@example.com', code: body.code });
});

test('C3: 401 sem/errada nas 3 rotas, antes de qualquer validação; 422, 404, 409', async () => {
  const id = await createEvent(app, orgA, { capacity: '1' }, true);
  for (const key of [null, 'wrong']) {
    for (const res of [
      await api('GET', '/events', { key }),
      await purchase(id, { buyerEmail: 'x@example.com', cardNumber: '4111111111110001' }, key),
      await purchase(id, { cardNumber: '123' }, key),
      await api('POST', `/events/${id}/purchases`, { key, raw: '{quebrado' }),
      await api('GET', '/tickets/tkt_nope', { key }),
    ]) {
      assert.equal(res.statusCode, 401);
      assert.deepEqual(res.json(), { error: 'unauthorized' });
    }
  }
  const invalid = { error: 'invalid_request' };
  for (const payload of [
    { buyerEmail: 'x@example.com', cardNumber: '123' },
    { buyerEmail: 'não-é-email', cardNumber: '4111111111110001' },
    { buyerEmail: 'x@example.com', cardNumber: 4111111111110001 },
    { buyerEmail: 'x@example.com' }, [], 'texto',
  ]) {
    const res = await purchase(id, payload);
    assert.equal(res.statusCode, 422, JSON.stringify(payload));
    assert.deepEqual(res.json(), invalid);
  }
  for (const raw of ['{quebrado', '']) {
    const res = await api('POST', `/events/${id}/purchases`, { raw });
    assert.equal(res.statusCode, 422, `raw ${JSON.stringify(raw)}`);
    assert.deepEqual(res.json(), invalid);
  }
  const noBody = await api('POST', `/events/${id}/purchases`);
  assert.equal(noBody.statusCode, 422);
  assert.deepEqual(noBody.json(), invalid);
  // 422 vem antes de 404 (ordem do contrato).
  assert.equal((await purchase('evt_inexistente', { cardNumber: '123' })).statusCode, 422);

  const draft = await createEvent(app, orgA);
  for (const target of ['evt_inexistente', draft]) {
    const res = await purchase(target);
    assert.equal(res.statusCode, 404);
    assert.deepEqual(res.json(), { error: 'event_not_available' });
  }
  assert.equal((await purchase(id)).statusCode, 202);
  const sold = await purchase(id);
  assert.equal(sold.statusCode, 409);
  assert.deepEqual(sold.json(), { error: 'sold_out' });
});

test('C4: consulta ingresso da API e da vitrine; inexistente → 404', async () => {
  const id = await createEvent(app, orgA, {}, true);
  const viaApi = (await purchase(id)).json();
  assert.equal((await buy(app, part, id, '4111111111110003')).statusCode, 302);
  const { rows } = await pool.query(`SELECT id, code FROM tickets WHERE event_id = $1 AND channel = 'web'`, [id]);
  for (const t of [{ id: viaApi.ticketId, code: viaApi.code }, rows[0]]) {
    const res = await api('GET', `/tickets/${t.id}`);
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.json(), { ticketId: t.id, code: t.code, eventId: id, status: 'pending', checkedIn: false });
  }
  const missing = await api('GET', '/tickets/tkt_inexistente');
  assert.equal(missing.statusCode, 404);
  assert.deepEqual(missing.json(), { error: 'ticket_not_found' });
});

test('C5: rajada de 30 compras simultâneas em 2 eventos de lotação 5 → 5×202 e 25×409 cada', async () => {
  const ids = [await createEvent(app, orgA, { capacity: '5' }, true), await createEvent(app, orgA, { capacity: '5' }, true)];
  const results = await Promise.all(ids.map((id) => Promise.all(Array.from({ length: 30 }, () => purchase(id)))));
  for (const [i, id] of ids.entries()) {
    const codes = results[i].map((r) => r.statusCode);
    assert.equal(codes.filter((c) => c === 202).length, 5);
    assert.equal(codes.filter((c) => c === 409).length, 25);
    const { rows } = await pool.query('SELECT count(*)::int AS n FROM tickets WHERE event_id = $1', [id]);
    assert.equal(rows[0].n, 5);
    assert.equal((await find(id))!.availableSeats, 0);
  }
});

test('C6 (X05): evento aparece na API só depois de publicado por F02', async () => {
  const id = await createEvent(app, orgA);
  assert.equal(await find(id), undefined);
  await app.inject({ method: 'POST', url: `/org/events/${id}/publish`, headers: { cookie: orgA } });
  assert.ok(await find(id));
});

test('C7 (X06): compra pendente na vitrine reduz vagas na API e divide a lotação', async () => {
  const id = await createEvent(app, orgA, { capacity: '2' }, true);
  assert.equal((await find(id))!.availableSeats, 2);
  assert.equal((await buy(app, part, id, '4111111111110003')).statusCode, 302);
  assert.equal((await find(id))!.availableSeats, 1);
  assert.equal((await purchase(id)).statusCode, 202);
  assert.equal((await purchase(id)).statusCode, 409);
  assert.equal((await find(id))!.availableSeats, 0);
});
