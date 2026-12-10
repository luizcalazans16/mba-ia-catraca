import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { pool } from '../db.ts';
import { requireParticipant } from '../auth.ts';
import { esc, err, page } from '../html.ts';
import { editGuards, showcaseExtras } from '../events.ts';
import { availableSeats, listUserTickets, occupiedSeats, purchaseTicket, startGatewayWorker, type PurchaseError } from '../tickets.ts';

export const TICKET_STATUS_LABEL = {
  pending: 'pendente', confirmed: 'confirmado', declined: 'recusado', cancelled: 'cancelado', refunded: 'estornado',
} as const;

const BUY_ERRORS: Record<PurchaseError, [number, string]> = {
  invalid_request: [422, 'Cartão inválido: informe 16 dígitos.'],
  event_not_available: [404, 'Evento indisponível.'],
  sold_out: [409, 'Ingressos esgotados'],
};

const html = (reply: FastifyReply, req: FastifyRequest, title: string, body: string, code = 200) =>
  reply.code(code).type('text/html').send(page(title, body, req.user));

export default function purchaseRoutes(app: FastifyInstance) {
  showcaseExtras.push(async (ev, req) => {
    if (availableSeats(ev, await occupiedSeats(pool, ev.id)) === 0) return '<p class="soldout">Ingressos esgotados</p>';
    if (!req.user) return '<p><a href="/login">Entre para comprar</a></p>';
    if (req.user.role !== 'participant') return '';
    return `<form method="post" action="/events/${esc(ev.id)}/buy">
  <label>Número do cartão <input name="cardNumber" inputmode="numeric" pattern="\\d{16}" maxlength="16" required></label>
  <button>Comprar</button>
</form>`;
  });

  // R03: a lotação não pode cair abaixo do ocupado (o evento já está travado pela edição).
  editGuards.push(async (ev, next, client) => {
    const occupied = await occupiedSeats(client, ev.id);
    return next.capacity < occupied ? `A lotação não pode ficar abaixo das vagas ocupadas (${occupied}).` : null;
  });

  app.post<{ Params: { id: string }; Body: { cardNumber?: string } }>(
    '/events/:id/buy', { preHandler: requireParticipant }, async (req, reply) => {
      const r = await purchaseTicket({
        eventId: req.params.id, buyerEmail: req.user!.email, userId: req.user!.id,
        cardNumber: String(req.body?.cardNumber ?? '').replace(/\s/g, ''), channel: 'web',
      });
      if (r.ticket) return reply.redirect('/me/tickets');
      const [code, text] = BUY_ERRORS[r.error];
      return html(reply, req, 'Compra não realizada', `${err(text)}<p><a href="/">Voltar para a vitrine</a></p>`, code);
    });

  app.get('/me/tickets', { preHandler: requireParticipant }, async (req, reply) => {
    const tickets = await listUserTickets(req.user!.id);
    const body = tickets.length
      ? `<table id="tickets"><tr><th>Evento</th><th>Status</th><th>Código</th></tr>${tickets.map((t) =>
          `<tr id="${esc(t.id)}"><td>${esc(t.eventName)}</td><td class="status">${TICKET_STATUS_LABEL[t.status]}</td><td class="code">${esc(t.code)}</td></tr>`).join('')}</table>`
      : '<p>Nenhum ingresso ainda.</p>';
    return html(reply, req, 'Meus ingressos', body);
  });

  const stop = startGatewayWorker();
  app.addHook('onClose', stop);
}
