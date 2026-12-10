// Fluxo do avaliador (passos 2–16) contra o produto no ar. Node 22 puro, só HTTP.
const PORT = process.env.CATRACA_PORT || 3000;
const WEB = process.env.WEB || `http://localhost:${PORT}`;
const API = (process.env.API || `http://localhost:${PORT}`) + '/api/partner';
const KEY = process.env.KEY || 'catraca-partner-key-123';
const RUN = Date.now().toString(36); // nomes e e-mails únicos: o banco persiste entre execuções
const CARD = (end) => `411111111111${end}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const t0 = Date.now();

let passed = 0;
const failed = [];
function check(step, cond, label, detail = '') {
  if (cond) passed++;
  else failed.push(`${step} ${label}`);
  console.log(`${cond ? 'ok     ' : 'FALHOU '} [${step}] ${label}${!cond && detail ? ` — ${detail}` : ''}`);
  return cond;
}
async function waitFor(fn, ms, every = 250) {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v || Date.now() >= end) return v;
    await sleep(every);
  }
}
const waitUntil = (at) => sleep(Math.max(0, at - Date.now()));

// --- cliente web com cookie jar (só o `sid` importa) ---
function browser() {
  let sid = '';
  const req = async (method, path, form) => {
    const res = await fetch(WEB + path, {
      method, redirect: 'manual',
      headers: { ...(sid && { cookie: `sid=${sid}` }), ...(form && { 'content-type': 'application/x-www-form-urlencoded' }) },
      body: form && new URLSearchParams(form).toString(),
    });
    for (const c of res.headers.getSetCookie()) {
      const m = /^sid=([^;]*)/.exec(c);
      if (m) sid = m[1];
    }
    return { status: res.status, location: res.headers.get('location') ?? '', html: await res.text() };
  };
  return { get: (p) => req('GET', p), post: (p, f = {}) => req('POST', p, f) };
}
const text = (html, id) => (new RegExp(`id="${id}"[^>]*>([^<]*)<`).exec(html)?.[1] ?? '').trim();
const ticketRows = (html) => [...html.matchAll(/<tr id="(tkt_[^"]+)"><td>([^<]*)<\/td><td class="status">([^<]*)<\/td><td class="code">([^<]*)<\/td>/g)]
  .map(([, id, event, status, code]) => ({ id, event, status, code }));
const article = (html, id) => new RegExp(`<article class="event" id="${id}">[\\s\\S]*?</article>`).exec(html)?.[0] ?? '';

// --- API de parceiros ---
async function api(method, path, body, key = KEY) {
  const res = await fetch(API + path, {
    method,
    headers: { ...(key !== null && { 'x-api-key': key }), ...(body && { 'content-type': 'application/json' }) },
    body: body && JSON.stringify(body),
  });
  return { status: res.status, body: await res.json().catch(() => null) };
}
const buyApi = (eventId, end, email = `parceiro.${RUN}@catraca.dev`) => api('POST', `/events/${eventId}/purchases`, { buyerEmail: email, cardNumber: CARD(end) });
const apiEvent = async (id) => (await api('GET', '/events')).body?.find((e) => e.id === id);
const apiTicket = async (id) => (await api('GET', `/tickets/${id}`)).body;

// --- helpers de organizador ---
const pad = (n) => String(n).padStart(2, '0');
const local = (d) => new Date(d.getTime() - 3 * 3600_000); // fuso do produto: -03:00
const fmt = (d) => { const l = local(d); return `${l.getUTCFullYear()}-${pad(l.getUTCMonth() + 1)}-${pad(l.getUTCDate())}T20:00`; };
const now = local(new Date());
const NEXT_MONTH = `${new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 15)).toISOString().slice(0, 10)}T20:00`;
const YESTERDAY = fmt(new Date(Date.now() - 86400_000));

async function login(email, password = 'catraca123') {
  const b = browser();
  const r = await b.post('/login', { email, password });
  if (r.status !== 302) throw new Error(`login ${email} falhou (${r.status})`);
  return b;
}
const eventForm = (name, capacity, price, startsAt = NEXT_MONTH) => ({ name, venue: 'Teatro Catraca', startsAt, capacity: String(capacity), price });
async function createEvent(org, name, capacity, price) {
  const r = await org.post('/org/events', eventForm(name, capacity, price));
  return /\/org\/events\/(evt_[^/]+)$/.exec(r.location)?.[1];
}
const publish = (org, id) => org.post(`/org/events/${id}/publish`);
const panel = async (org, id) => {
  const h = (await org.get(`/org/events/${id}`)).html;
  return ['confirmed', 'pending', 'checkins', 'available', 'revenue', 'refunded'].map((k) => text(h, `panel-${k}`)).join('/');
};
const checkin = async (org, id, code) => text((await org.post(`/org/events/${id}/checkin`, { code })).html, 'msg');

async function main() {
  console.log(`Catraca e2e — ${WEB} (rodada ${RUN})`);
  const orgA = await login('org.a@catraca.dev');

  // Passo 2: E1 em rascunho fica fora da vitrine e da API.
  const e1Name = `E1 Show ${RUN}`;
  const E1 = await createEvent(orgA, e1Name, 2, '100,00');
  check(2, !!E1, 'E1 criado (lotação 2, R$ 100,00)');
  check(2, text((await orgA.get(`/org/events/${E1}`)).html, 'status') === 'rascunho', 'E1 nasce em rascunho');
  check(2, !(await browser().get('/')).html.includes(E1), 'E1 rascunho fora da vitrine');
  check(2, !(await apiEvent(E1)), 'E1 rascunho fora da API');

  // Passo 3: data de ontem é rejeitada.
  const bad = await orgA.post('/org/events', eventForm(`Ontem ${RUN}`, 2, '100,00', YESTERDAY));
  check(3, bad.status === 422 && text(bad.html, 'err') !== '', 'evento com data de ontem rejeitado', `status ${bad.status}`);

  // Passo 4: publicar E1.
  await publish(orgA, E1);
  const e1 = await apiEvent(E1);
  check(4, e1?.availableSeats === 2 && e1?.priceCents === 10000, 'E1 publicado na API com availableSeats 2 e priceCents 10000', JSON.stringify(e1));
  check(4, (await browser().get('/')).html.includes(`id="${E1}"`), 'E1 publicado na vitrine');

  // Passo 5: participante novo compra na vitrine com ...0001.
  const part = browser();
  const su = await part.post('/signup', { name: `Participante ${RUN}`, email: `p.${RUN}@catraca.dev`, password: 'senha123' });
  check(5, su.status === 302, 'participante novo cadastrado');
  const buy = await part.post(`/events/${E1}/buy`, { cardNumber: CARD('0001') });
  check(5, buy.status === 302 && buy.location === '/me/tickets', 'compra na vitrine aceita');
  const mine = async () => ticketRows((await part.get('/me/tickets')).html).find((t) => t.event === e1Name);
  const c1 = await mine();
  check(5, c1?.status === 'pendente', 'ingresso pendente em "Meus ingressos"', c1?.status);
  const c1ok = await waitFor(async () => (await mine())?.status === 'confirmado', 5000);
  check(5, c1ok, 'ingresso confirmado em até 5 s');
  const C1 = c1?.code;
  check(5, /^[A-Z0-9]{8}$/.test(C1 ?? ''), `código C1 exibido (${C1})`);

  // Passo 6: compra pela API com ...0004 (T2) ocupa a última vaga.
  const t2At = Date.now();
  const t2 = await buyApi(E1, '0004');
  check(6, t2.status === 202 && t2.body?.status === 'pending', 'T2 (…0004) → 202 pending', JSON.stringify(t2));
  const T2 = t2.body?.ticketId, C2 = t2.body?.code;
  check(6, (await apiEvent(E1))?.availableSeats === 0, 'E1 com 0 vagas na API');

  // Passo 7: antes de 30 s, sem vaga.
  const so = await buyApi(E1, '0001');
  check(7, so.status === 409 && so.body?.error === 'sold_out', '…0001 pela API → 409 sold_out', JSON.stringify(so));
  check(7, article((await part.get('/')).html, E1).includes('Ingressos esgotados'), 'vitrine mostra "Ingressos esgotados"');
  const soWeb = await part.post(`/events/${E1}/buy`, { cardNumber: CARD('0001') });
  check(7, soWeb.status === 409, 'compra na vitrine recusada (409)', `status ${soWeb.status}`);
  check(7, (await apiTicket(T2))?.status === 'pending', 'T2 ainda pendente');
  check(7, Date.now() - t2At < 30000, 'verificações feitas antes de 30 s');

  // Passo 8: após 45 s T2 recusado e a vaga volta; T3 confirma.
  await waitUntil(t2At + 45000);
  check(8, (await apiTicket(T2))?.status === 'declined', 'T2 declined após 45 s');
  check(8, (await apiEvent(E1))?.availableSeats === 1, 'E1 volta a 1 vaga');
  const t3 = await buyApi(E1, '0001');
  check(8, t3.status === 202, 'T3 (…0001) → 202', JSON.stringify(t3));
  check(8, await waitFor(async () => (await apiTicket(t3.body?.ticketId))?.status === 'confirmed', 5000), 'T3 confirmado em até 5 s');

  // Passo 9: lotação mínima, preço novo e receita com preço vigente.
  const low = await orgA.post(`/org/events/${E1}`, eventForm(e1Name, 1, '100,00'));
  check(9, low.status === 422 && text(low.html, 'err') !== '', 'reduzir lotação para 1 rejeitado', `status ${low.status}`);
  const up = await orgA.post(`/org/events/${E1}`, eventForm(e1Name, 3, '150,00'));
  check(9, up.status === 302, 'preço R$ 150,00 e lotação 3 aceitos', `status ${up.status}`);
  const t4 = await buyApi(E1, '0001');
  check(9, t4.status === 202, 'T4 (…0001) → 202', JSON.stringify(t4));
  check(9, await waitFor(async () => (await apiTicket(t4.body?.ticketId))?.status === 'confirmed', 5000), 'T4 confirmado em até 5 s');
  const p9 = await panel(orgA, E1);
  check(9, p9 === '3/0/0/0/R$ 350,00/0', 'painel E1 3/0/0/0/R$ 350,00/0', p9);

  // Passo 10: check-in.
  check(10, (await checkin(orgA, E1, C1)) === 'Entrada liberada', 'C1 → Entrada liberada');
  check(10, (await checkin(orgA, E1, C1)) === 'Ingresso já utilizado', 'C1 de novo → Ingresso já utilizado');
  check(10, (await checkin(orgA, E1, C2)) === 'Ingresso não confirmado', 'C2 → Ingresso não confirmado');
  check(10, (await checkin(orgA, E1, 'ZZZZZZZZ')) === 'Ingresso inválido para este evento', 'ZZZZZZZZ → Ingresso inválido para este evento');
  const p10 = await panel(orgA, E1);
  check(10, p10.split('/')[2] === '1', 'painel E1 Check-ins 1', p10);

  // Passo 11: isolamento entre organizadores e acesso restrito.
  const orgB = await login('org.b@catraca.dev');
  check(11, !(await orgB.get('/org')).html.includes(E1), 'B não vê E1 na lista');
  const bE1 = await orgB.get(`/org/events/${E1}`);
  check(11, bE1.status === 404 && !bE1.html.includes(e1Name), 'B não vê E1 pela URL (404, sem nome)', `status ${bE1.status}`);
  const E2 = await createEvent(orgB, `E2 Palestra ${RUN}`, 10, '50,00');
  await publish(orgB, E2);
  check(11, (await apiEvent(E2))?.availableSeats === 10, 'B cria e publica E2');
  const t3b = await buyApi(E2, '0001');
  const C3 = t3b.body?.code;
  check(11, t3b.status === 202 && !!C3, `compra em E2 pela API (C3 ${C3})`);
  const seedPart = await login('participante@catraca.dev');
  const sE1 = await seedPart.get(`/org/events/${E1}`);
  check(11, sE1.status === 403 && !sE1.html.includes(e1Name), 'participante da seed não vê E1 (403)', `status ${sE1.status}`);
  const vE1 = await browser().get(`/org/events/${E1}`);
  check(11, vE1.status === 302 && vE1.location === '/login' && !vE1.html.includes(e1Name), 'visitante não vê E1 (redirect /login)', `status ${vE1.status}`);
  check(11, (await checkin(orgA, E1, C3)) === 'Ingresso inválido para este evento', 'A: C3 no check-in de E1 → Ingresso inválido');

  // Passo 12: E3 com pendente lento e confirmado; cancelar antes de 30 s.
  const E3 = await createEvent(orgA, `E3 Festival ${RUN}`, 10, '100,00');
  await publish(orgA, E3);
  const t5At = Date.now();
  const t5 = await buyApi(E3, '0003');
  const t6 = await buyApi(E3, '0001');
  check(12, t5.status === 202 && t6.status === 202, 'T5 (…0003) e T6 (…0001) → 202');
  const T5 = t5.body?.ticketId, T6 = t6.body?.ticketId, C6 = t6.body?.code;
  check(12, await waitFor(async () => (await apiTicket(T6))?.status === 'confirmed', 5000), 'T6 confirmado em até 5 s');
  const cancel = await orgA.post(`/org/events/${E3}/cancel`);
  check(12, cancel.status === 302 && Date.now() - t5At < 30000, 'E3 cancelado antes de 30 s', `status ${cancel.status}`);
  check(12, (await apiTicket(T5))?.status !== 'confirmed', 'T5 ainda não respondido pelo gateway no cancelamento');

  // Passo 13: E3 fora de vitrine/API, estornos e sem edição.
  check(13, !(await browser().get('/')).html.includes(E3), 'E3 fora da vitrine');
  check(13, !(await apiEvent(E3)), 'E3 fora da API');
  const b3 = await buyApi(E3, '0001');
  check(13, b3.status === 404 && b3.body?.error === 'event_not_available', 'compra em E3 → 404 event_not_available', JSON.stringify(b3));
  const settled = await waitFor(async () => (await apiTicket(T6))?.status === 'refunded' && (await apiTicket(T5))?.status === 'cancelled', 10000);
  check(13, settled, 'em até 10 s T6 refunded e T5 cancelled');
  const m3 = (await orgA.get(`/org/events/${E3}`)).html;
  check(13, !m3.includes(`action="/org/events/${E3}"`) && !m3.includes('/publish'), 'gestão de E3 sem edição nem publicar');
  const ed3 = await orgA.post(`/org/events/${E3}`, eventForm(`E3 Festival ${RUN}`, 10, '100,00'));
  check(13, ed3.status === 409, 'POST de edição em E3 rejeitado (409)', `status ${ed3.status}`);
  const pub3 = await publish(orgA, E3);
  check(13, pub3.status === 409 && !(await apiEvent(E3)), 'republicar E3 rejeitado', `status ${pub3.status}`);

  // Passo 14: resposta tardia do gateway não muda T5.
  await waitUntil(t5At + 45000);
  check(14, (await apiTicket(T5))?.status === 'cancelled', 'T5 continua cancelled após 45 s');
  check(14, (await apiTicket(T6))?.status === 'refunded', 'T6 continua refunded');
  check(14, (await checkin(orgA, E3, C6)) === 'Evento cancelado', 'C6 no check-in de E3 → Evento cancelado');
  const p14 = await panel(orgA, E3);
  check(14, p14 === '0/0/0/0/R$ 0,00/1', 'painel E3 0/0/0/0/R$ 0,00/1', p14);

  // Passo 15: duas rajadas de 30 compras simultâneas em eventos novos de lotação 5.
  const bursts = [];
  for (const label of ['E4', 'E5']) {
    const id = await createEvent(orgA, `${label} Rajada ${RUN}`, 5, '100,00');
    await publish(orgA, id);
    const res = await Promise.all(Array.from({ length: 30 }, (_, i) => buyApi(id, '0001', `rajada.${label}.${i}.${RUN}@catraca.dev`)));
    const n202 = res.filter((r) => r.status === 202).length;
    const n409 = res.filter((r) => r.status === 409 && r.body?.error === 'sold_out').length;
    bursts.push(`${label}: ${n202}×202 ${n409}×409`);
    check(15, n202 === 5 && n409 === 25, `${label}: 30 POSTs simultâneos → ${n202}×202 e ${n409}×409`);
    let p = '';
    const ok = await waitFor(async () => { p = await panel(orgA, id); const [c, , , v] = p.split('/'); return c === '5' && v === '0'; }, 10000);
    check(15, ok, `${label}: painel Confirmados 5, Vagas 0 em até 10 s`, p);
  }

  // Passo 16: erros da API.
  for (const [label, key] of [['sem chave', null], ['chave errada', 'chave-errada']]) {
    const rs = await Promise.all([
      api('GET', '/events', undefined, key),
      api('POST', `/events/${E1}/purchases`, { buyerEmail: `x.${RUN}@catraca.dev`, cardNumber: CARD('0001') }, key),
      api('GET', `/tickets/${T2}`, undefined, key),
    ]);
    check(16, rs.every((r) => r.status === 401 && r.body?.error === 'unauthorized'), `${label} → 401 unauthorized nas 3 rotas`, rs.map((r) => r.status).join(','));
  }
  const inv = await api('POST', `/events/${E1}/purchases`, { buyerEmail: `x.${RUN}@catraca.dev`, cardNumber: '123' });
  check(16, inv.status === 422 && inv.body?.error === 'invalid_request', 'cardNumber "123" → 422 invalid_request', JSON.stringify(inv));
  const nf = await api('GET', '/tickets/tkt_nao_existe');
  check(16, nf.status === 404 && nf.body?.error === 'ticket_not_found', 'ticket inexistente → 404 ticket_not_found', JSON.stringify(nf));

  return bursts;
}

main().then((bursts) => {
  const s = ((Date.now() - t0) / 1000).toFixed(0);
  console.log(`\n${passed} ok, ${failed.length} falharam em ${s} s. Rajadas: ${bursts.join(' | ')}`);
  if (failed.length) { console.log(`FALHOU: ${failed.join('; ')}`); process.exit(1); }
}, (e) => {
  console.log(`FALHOU erro inesperado: ${e.stack ?? e}`);
  process.exit(1);
});
