import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { setup, teardown, login, signup, createEvent, eventForm, futureDate, uniq, ORG_A, ORG_B, PART } from './helpers.ts';
import { pool } from '../src/db.ts';

const app = await setup();
after(() => teardown(app));

const orgA = await login(app, ORG_A);
const orgB = await login(app, ORG_B);
const get = (url: string, cookie?: string) => app.inject({ url, headers: cookie ? { cookie } : {} });
const post = (url: string, cookie: string | undefined, payload: object = {}) =>
  app.inject({ method: 'POST', url, headers: cookie ? { cookie } : {}, payload });
const countEvents = async () => Number((await pool.query('SELECT count(*) FROM events')).rows[0].count);

test('C1 F02-AC1 (R01): criação valida campos e nasce rascunho', async () => {
  const before = await countEvents();
  const invalid = [{ name: '' }, { venue: ' ' }, { capacity: '0' }, { price: '0' }, { startsAt: futureDate(-1) }];
  for (const o of invalid) {
    const name = `Invalido ${uniq()}`;
    const r = await post('/org/events', orgA, eventForm({ name, ...o }));
    assert.equal(r.statusCode, 422, JSON.stringify(o));
    assert.match(r.body, /id="err"/);
  }
  assert.equal(await countEvents(), before);
  const name = `Show ${uniq()}`;
  const r = await post('/org/events', orgA, eventForm({ name, price: '150.50' }));
  assert.equal(r.statusCode, 302);
  assert.match(String(r.headers.location), /^\/org\/events\/evt_[0-9a-f]{12}$/);
  const m = await get(String(r.headers.location), orgA);
  assert.match(m.body, /id="status">rascunho/);
  assert.match(m.body, /R\$ 150,50/);
  assert.match((await get('/org', orgA)).body, new RegExp(name));
});

test('C2 F02-AC2 (R01): edição para data passada é rejeitada; futura aceita', async () => {
  const id = await createEvent(app, orgA);
  const past = await post(`/org/events/${id}`, orgA, eventForm({ startsAt: futureDate(-1) }));
  assert.equal(past.statusCode, 422);
  const startsAt = futureDate(60);
  const ok = await post(`/org/events/${id}`, orgA, eventForm({ startsAt }));
  assert.equal(ok.statusCode, 302);
  assert.match((await get(`/org/events/${id}`, orgA)).body, new RegExp(`value="${startsAt}"`));
});

test('C3 F02-AC3 (R02): rascunho fora da vitrine; publicado aparece', async () => {
  const name = `Vitrine ${uniq()}`;
  const id = await createEvent(app, orgA, { name });
  assert.doesNotMatch((await get('/')).body, new RegExp(name));
  const p = await post(`/org/events/${id}/publish`, orgA);
  assert.equal(p.statusCode, 302);
  const home = await get('/');
  assert.match(home.body, new RegExp(name));
  assert.match(home.body, /R\$ 100,00/);
});

test('C4 F02-AC4 (R04): gestão tem edição e Publicar; editar reflete', async () => {
  const id = await createEvent(app, orgA);
  const m = await get(`/org/events/${id}`, orgA);
  assert.equal(m.statusCode, 200);
  assert.match(m.body, new RegExp(id));
  assert.match(m.body, new RegExp(`action="/org/events/${id}"`));
  assert.match(m.body, />Publicar</);
  const name = `Renomeado ${uniq()}`;
  await post(`/org/events/${id}`, orgA, eventForm({ name }));
  assert.match((await get(`/org/events/${id}`, orgA)).body, new RegExp(name));
});

test('C5 F02-AC5 (R13): organizador B não vê nem altera evento de A', async () => {
  const name = `Privado ${uniq()}`;
  const id = await createEvent(app, orgA, { name });
  assert.doesNotMatch((await get('/org', orgB)).body, new RegExp(name));
  const m = await get(`/org/events/${id}`, orgB);
  assert.equal(m.statusCode, 404);
  assert.doesNotMatch(m.body, new RegExp(name));
  assert.equal((await post(`/org/events/${id}`, orgB, eventForm({ name: 'Hack' }))).statusCode, 404);
  assert.equal((await post(`/org/events/${id}/publish`, orgB)).statusCode, 404);
  const row = (await pool.query('SELECT name, status FROM events WHERE id = $1', [id])).rows[0];
  assert.deepEqual(row, { name, status: 'draft' });
});

test('C6 X01: participante recebe 403 e visitante vai para /login; nada é criado', async () => {
  const before = await countEvents();
  for (const cookie of [await login(app, PART), await signup(app)]) {
    assert.equal((await get('/org/events/new', cookie)).statusCode, 403);
    assert.equal((await post('/org/events', cookie, eventForm())).statusCode, 403);
  }
  for (const r of [await get('/org/events/new'), await post('/org/events', undefined, eventForm())]) {
    assert.equal(r.statusCode, 302);
    assert.equal(r.headers.location, '/login');
  }
  assert.equal(await countEvents(), before);
});

test('C7: evento cancelado não tem formulário e rejeita alterações com 409', async () => {
  const name = `Cancelado ${uniq()}`;
  const id = await createEvent(app, orgA, { name }, true);
  await pool.query(`UPDATE events SET status = 'cancelled' WHERE id = $1`, [id]);
  const m = await get(`/org/events/${id}`, orgA);
  assert.doesNotMatch(m.body, new RegExp(`action="/org/events/${id}"`));
  assert.doesNotMatch(m.body, />Publicar</);
  for (const r of [await post(`/org/events/${id}`, orgA, eventForm()), await post(`/org/events/${id}/publish`, orgA)]) {
    assert.equal(r.statusCode, 409);
    assert.match(r.body, /Evento cancelado não pode ser alterado\./);
  }
  assert.doesNotMatch((await get('/')).body, new RegExp(name));
});
