import type { FastifyInstance } from 'fastify';
import { tx } from '../db.ts';
import { esc, err, page } from '../html.ts';
import { EVENT_COLS, manageSections, type Event } from '../events.ts';

export default function cancelRoutes(app: FastifyInstance) {
  manageSections.push(async (ev) => ev.status === 'cancelled'
    ? '<p class="msg" id="cancelled">Evento cancelado.</p>'
    : `<h2>Cancelar evento</h2>
<p>Atenção: o cancelamento é irreversível. Ingressos confirmados serão estornados e pendentes, cancelados.</p>
<form method="post" action="/org/events/${esc(ev.id)}/cancel"><button>Cancelar evento</button></form>`);

  app.post<{ Params: { id: string } }>('/org/events/:id/cancel', async (req, reply) => {
    // R11: mesmo lock de purchaseTicket; nenhuma compra entra depois e ingressos mudam junto com o evento.
    const code = await tx(async (c) => {
      const { rows } = await c.query<Event>(
        `SELECT ${EVENT_COLS} FROM events WHERE id = $1 AND organizer_id = $2 FOR UPDATE`, [req.params.id, req.user!.id]);
      const ev = rows[0];
      if (!ev) return 404;
      if (ev.status === 'cancelled') return 409;
      await c.query(`UPDATE events SET status = 'cancelled' WHERE id = $1`, [ev.id]);
      await c.query(`UPDATE tickets SET status = CASE status WHEN 'confirmed' THEN 'refunded' ELSE 'cancelled' END
        WHERE event_id = $1 AND status IN ('confirmed', 'pending')`, [ev.id]);
      return 302;
    });
    if (code === 302) return reply.redirect(`/org/events/${req.params.id}`);
    const text = code === 404 ? 'Evento não encontrado.' : 'Evento já está cancelado.';
    return reply.code(code).type('text/html').send(page('Cancelar evento', err(text), req.user));
  });
}
