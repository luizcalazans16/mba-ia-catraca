import { createHash, timingSafeEqual } from 'node:crypto';
import type { FastifyInstance, FastifyReply } from 'fastify';
import { pool } from '../db.ts';
import { listPublicEvents } from '../events.ts';
import { availableSeats, getTicket, occupiedSeats, purchaseTicket, type PurchaseError } from '../tickets.ts';

const PURCHASE_STATUS: Record<PurchaseError, number> = { invalid_request: 422, event_not_available: 404, sold_out: 409 };

const fail = (reply: FastifyReply, code: number, error: string) => reply.code(code).send({ error });

// Compara hashes de tamanho fixo: sem vazar a chave por tempo de resposta.
const digest = (v: string) => createHash('sha256').update(v).digest();
const validKey = (got: unknown) => {
  const key = process.env.PARTNER_API_KEY;
  return !!key && typeof got === 'string' && timingSafeEqual(digest(got), digest(key));
};

export default function partnerApi(app: FastifyInstance) {
  return app.register(async (api) => {
    // onRequest roda antes do parse do corpo: chave inválida dá 401 mesmo com JSON quebrado.
    api.addHook('onRequest', async (req, reply) => {
      if (!validKey(req.headers['x-api-key'])) return fail(reply, 401, 'unauthorized');
    });

    // Erros 4xx do Fastify (JSON malformado, corpo vazio, content-type) viram 422 no contrato.
    api.setErrorHandler((error: { statusCode?: number }, _req, reply) => {
      if (error.statusCode && error.statusCode < 500) return fail(reply, 422, 'invalid_request');
      throw error;
    });

    api.get('/events', async () => {
      const events = await listPublicEvents();
      return Promise.all(events.map(async (ev) => ({
        id: ev.id, name: ev.name, startsAt: ev.startsAt.toISOString(), priceCents: ev.priceCents,
        availableSeats: availableSeats(ev, await occupiedSeats(pool, ev.id)),
      })));
    });

    api.post<{ Params: { id: string }; Body: { buyerEmail?: unknown; cardNumber?: unknown } | null }>(
      '/events/:id/purchases', async (req, reply) => {
        const r = await purchaseTicket({
          eventId: req.params.id, buyerEmail: req.body?.buyerEmail as string, cardNumber: req.body?.cardNumber as string,
          channel: 'partner',
        });
        if (r.error) return fail(reply, PURCHASE_STATUS[r.error], r.error);
        return reply.code(202).send({ ticketId: r.ticket.id, code: r.ticket.code, status: r.ticket.status });
      });

    api.get<{ Params: { id: string } }>('/tickets/:id', async (req, reply) => {
      const t = await getTicket(req.params.id);
      if (!t) return fail(reply, 404, 'ticket_not_found');
      return { ticketId: t.id, code: t.code, eventId: t.eventId, status: t.status, checkedIn: t.checkedIn };
    });
  }, { prefix: '/api/partner' });
}
