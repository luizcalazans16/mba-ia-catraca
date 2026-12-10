import type { FastifyInstance } from 'fastify';
import { pool } from '../db.ts';
import { esc, msg, page } from '../html.ts';
import { findOwnedEvent, manageSections, type Event } from '../events.ts';
import { TICKET_COLS, type Ticket } from '../tickets.ts';

const form = (ev: Event) => `<h2>Check-in</h2>
<form method="post" action="/org/events/${esc(ev.id)}/checkin" id="checkin">
  <label>Código <input name="code" maxlength="8" required autocomplete="off"></label>
  <button>Validar</button>
</form>`;

// R10: a ordem dos testes é a ordem das mensagens.
async function checkIn(ev: Event, rawCode: string): Promise<string> {
  const code = rawCode.trim().toUpperCase();
  const { rows } = await pool.query<Ticket>(`SELECT ${TICKET_COLS} FROM tickets WHERE event_id = $1 AND code = $2`, [ev.id, code]);
  const t = rows[0];
  if (!t) return 'Ingresso inválido para este evento';
  if (ev.status === 'cancelled') return 'Evento cancelado';
  if (t.status !== 'confirmed') return 'Ingresso não confirmado';
  if (t.checkedIn) return 'Ingresso já utilizado';
  // Condicional em checked_in: duas leituras simultâneas liberam uma só entrada.
  const r = await pool.query(`UPDATE tickets SET checked_in = true WHERE id = $1 AND checked_in = false RETURNING id`, [t.id]);
  return r.rowCount ? 'Entrada liberada' : 'Ingresso já utilizado';
}

export default function checkinRoutes(app: FastifyInstance) {
  manageSections.push(async (ev) => form(ev));

  app.post<{ Params: { id: string }; Body: { code?: string } }>('/org/events/:id/checkin', async (req, reply) => {
    const ev = await findOwnedEvent(req.user!.id, req.params.id);
    if (!ev) return reply.code(404).type('text/html').send(page('Evento não encontrado', '<p>Evento não encontrado.</p>', req.user));
    const text = await checkIn(ev, String(req.body?.code ?? ''));
    return reply.type('text/html').send(page(`Check-in · ${ev.name}`,
      `${msg(text)}${form(ev)}<p><a href="/org/events/${esc(ev.id)}">Voltar para a gestão do evento</a></p>`, req.user));
  });
}
