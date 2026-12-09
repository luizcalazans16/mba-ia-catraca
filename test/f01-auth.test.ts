import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { setup, teardown, login, signup, uniq, ORG_A, ORG_B, PART } from './helpers.ts';
import { seed } from '../src/seed.ts';

const app = await setup();
after(() => teardown(app));

test('F01-AC6: credenciais de seed entram; seed roda de novo sem erro', async () => {
  await seed();
  for (const e of [ORG_A, ORG_B, PART]) assert.ok(await login(app, e));
  const bad = await app.inject({ method: 'POST', url: '/login', payload: { email: ORG_A, password: 'errada' } });
  assert.equal(bad.statusCode, 401);
});

test('F01-AC4: cadastro, sair, entrar; e-mail duplicado rejeitado', async () => {
  const email = `novo_${uniq()}@example.com`;
  const cookie = await signup(app, email);
  const home = await app.inject({ url: '/', headers: { cookie } });
  assert.match(home.body, /Meus ingressos/);
  const out = await app.inject({ method: 'POST', url: '/logout', headers: { cookie } });
  assert.equal(out.statusCode, 302);
  const after = await app.inject({ url: '/', headers: { cookie } });
  assert.match(after.body, /Entrar/);
  const again = await app.inject({ method: 'POST', url: '/login', payload: { email, password: 'segredo1' } });
  assert.equal(again.statusCode, 302);
  const dup = await app.inject({ method: 'POST', url: '/signup', payload: { name: 'X', email, password: 'segredo1' } });
  assert.equal(dup.statusCode, 422);
  assert.match(dup.body, /Já existe uma conta/);
});

test('F01-AC5 (R13): visitante e participante não acessam /org', async () => {
  const visitor = await app.inject({ url: '/org' });
  assert.equal(visitor.statusCode, 302);
  assert.equal(visitor.headers.location, '/login');
  const cookie = await login(app, PART);
  for (const url of ['/org', '/org/events/evt_qualquer']) {
    const r = await app.inject({ url, headers: { cookie } });
    assert.equal(r.statusCode, 403);
    assert.match(r.body, /Acesso restrito/);
  }
});

test('health', async () => {
  const r = await app.inject({ url: '/health' });
  assert.equal(r.statusCode, 200);
});
