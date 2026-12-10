import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { pool, tx } from '../db.ts';
import { newId } from '../ids.ts';
import { err, esc, msg, page } from '../html.ts';
import {
  EVENT_COLS, editGuards, findOwnedEvent, formatDate, formatPrice, listPublicEvents, manageSections, parseEventForm,
  showcaseExtras, toDateInput, toPriceInput, type Event,
} from '../events.ts';

type Form = Record<string, string | undefined>;
type Params = { id: string };

export const STATUS_LABEL = { draft: 'rascunho', published: 'publicado', cancelled: 'cancelado' } as const;

const eventForm = (action: string, f: Form, button: string) => `
<form method="post" action="${esc(action)}">
  <label>Nome <input name="name" value="${esc(f.name)}" required></label>
  <label>Local <input name="venue" value="${esc(f.venue)}" required></label>
  <label>Data <input name="startsAt" type="datetime-local" value="${esc(f.startsAt)}" required></label>
  <label>Lotação <input name="capacity" type="number" min="1" value="${esc(f.capacity)}" required></label>
  <label>Preço (R$) <input name="price" value="${esc(f.price)}" required></label>
  <button>${esc(button)}</button>
</form>`;

const formOf = (ev: Event): Form => ({
  name: ev.name, venue: ev.venue, startsAt: toDateInput(ev.startsAt), capacity: String(ev.capacity), price: toPriceInput(ev.priceCents),
});

const html = (reply: FastifyReply, req: FastifyRequest, title: string, body: string, code = 200) =>
  reply.code(code).type('text/html').send(page(title, body, req.user));

const notFound = (req: FastifyRequest, reply: FastifyReply) =>
  html(reply, req, 'Evento não encontrado', '<p>Evento não encontrado.</p>', 404);

const CANCELLED = 'Evento cancelado não pode ser alterado.';

async function managePage(req: FastifyRequest, ev: Event, opts: { error?: string; notice?: string; form?: Form } = {}) {
  const editable = ev.status !== 'cancelled';
  const sections = await Promise.all(manageSections.map((s) => s(ev, req)));
  return `${msg(opts.notice)}${err(opts.error)}
<dl id="event">
  <dt>ID</dt><dd id="event-id">${esc(ev.id)}</dd>
  <dt>Nome</dt><dd>${esc(ev.name)}</dd>
  <dt>Local</dt><dd>${esc(ev.venue)}</dd>
  <dt>Data</dt><dd>${esc(formatDate(ev.startsAt))}</dd>
  <dt>Lotação</dt><dd>${ev.capacity}</dd>
  <dt>Preço</dt><dd>${esc(formatPrice(ev.priceCents))}</dd>
  <dt>Status</dt><dd id="status">${STATUS_LABEL[ev.status]}</dd>
</dl>
${ev.status === 'draft' ? `<form method="post" action="/org/events/${esc(ev.id)}/publish"><button>Publicar</button></form>` : ''}
${editable ? `<h2>Editar</h2>${eventForm(`/org/events/${ev.id}`, opts.form ?? formOf(ev), 'Salvar')}` : ''}
${sections.join('\n')}`;
}

export default function eventRoutes(app: FastifyInstance) {
  app.get('/', async (req, reply) => {
    const events = await listPublicEvents();
    if (!events.length) return html(reply, req, 'Eventos', '<p>Nenhum evento à venda.</p>');
    const cards = await Promise.all(events.map(async (ev) => {
      const extras = await Promise.all(showcaseExtras.map((x) => x(ev, req)));
      return `<article class="event" id="${esc(ev.id)}"><h2>${esc(ev.name)}</h2>
<p>${esc(formatDate(ev.startsAt))} · ${esc(ev.venue)} · ${esc(formatPrice(ev.priceCents))}</p>${extras.join('\n')}</article>`;
    }));
    return html(reply, req, 'Eventos', cards.join('\n'));
  });

  app.get('/org', async (req, reply) => {
    const { rows } = await pool.query<Event>(
      `SELECT ${EVENT_COLS} FROM events WHERE organizer_id = $1 ORDER BY starts_at, id`, [req.user!.id]);
    const list = rows.length
      ? `<table><tr><th>Evento</th><th>Data</th><th>Status</th></tr>${rows.map((ev) =>
          `<tr><td><a href="/org/events/${esc(ev.id)}">${esc(ev.name)}</a></td><td>${esc(formatDate(ev.startsAt))}</td><td>${STATUS_LABEL[ev.status]}</td></tr>`).join('')}</table>`
      : '<p>Nenhum evento ainda.</p>';
    return html(reply, req, 'Meus eventos', `<p><a href="/org/events/new">Novo evento</a></p>${list}`);
  });

  app.get('/org/events/new', async (req, reply) => html(reply, req, 'Novo evento', eventForm('/org/events', {}, 'Criar')));

  app.post('/org/events', async (req, reply) => {
    const r = parseEventForm(req.body);
    if (r.error !== undefined) return html(reply, req, 'Novo evento', err(r.error) + eventForm('/org/events', req.body as Form, 'Criar'), 422);
    const v = r.values;
    const id = newId('evt');
    await pool.query(
      `INSERT INTO events (id, organizer_id, name, venue, starts_at, capacity, price_cents) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [id, req.user!.id, v.name, v.venue, v.startsAt, v.capacity, v.priceCents]);
    return reply.redirect(`/org/events/${id}`);
  });

  app.get<{ Params: Params }>('/org/events/:id', async (req, reply) => {
    const ev = await findOwnedEvent(req.user!.id, req.params.id);
    if (!ev) return notFound(req, reply);
    return html(reply, req, ev.name, await managePage(req, ev));
  });

  app.post<{ Params: Params }>('/org/events/:id', async (req, reply) => {
    // Lock no evento: guardas de outras features (ex.: lotação vs. vendidos) leem o estado sem corrida.
    const out = await tx(async (c) => {
      const { rows } = await c.query<Event>(
        `SELECT ${EVENT_COLS} FROM events WHERE id = $1 AND organizer_id = $2 FOR UPDATE`, [req.params.id, req.user!.id]);
      const ev = rows[0];
      if (!ev) return { code: 404 } as const;
      if (ev.status === 'cancelled') return { code: 409, ev, error: CANCELLED } as const;
      const r = parseEventForm(req.body);
      if (r.error !== undefined) return { code: 422, ev, error: r.error } as const;
      for (const g of editGuards) {
        const e = await g(ev, r.values, c);
        if (e) return { code: 422, ev, error: e } as const;
      }
      const v = r.values;
      await c.query('UPDATE events SET name = $2, venue = $3, starts_at = $4, capacity = $5, price_cents = $6 WHERE id = $1',
        [ev.id, v.name, v.venue, v.startsAt, v.capacity, v.priceCents]);
      return { code: 302 } as const;
    });
    if (out.code === 404) return notFound(req, reply);
    if (out.code === 302) return reply.redirect(`/org/events/${req.params.id}`);
    const form = out.code === 422 ? (req.body as Form) : undefined;
    return html(reply, req, out.ev.name, await managePage(req, out.ev, { error: out.error, form }), out.code);
  });

  app.post<{ Params: Params }>('/org/events/:id/publish', async (req, reply) => {
    const ev = await findOwnedEvent(req.user!.id, req.params.id);
    if (!ev) return notFound(req, reply);
    if (ev.status === 'cancelled') return html(reply, req, ev.name, await managePage(req, ev, { error: CANCELLED }), 409);
    // Condicional no status: um cancelamento concorrente vence a publicação.
    await pool.query(`UPDATE events SET status = 'published' WHERE id = $1 AND status = 'draft'`, [ev.id]);
    return reply.redirect(`/org/events/${ev.id}`);
  });
}
