import type { FastifyInstance } from 'fastify';
import { pool } from '../db.ts';
import { formatPrice, manageSections } from '../events.ts';
import { availableSeats } from '../tickets.ts';

type Counts = { confirmed: number; pending: number; checkins: number; revenue: number; refunded: number };

// R12: só aparece na gestão (F02), que já restringe ao dono do evento.
export default function panelRoutes(_app: FastifyInstance) {
  manageSections.push(async (ev) => {
    const { rows } = await pool.query<Counts>(
      `SELECT count(*) FILTER (WHERE status = 'confirmed')::int AS confirmed,
              count(*) FILTER (WHERE status = 'pending')::int AS pending,
              count(*) FILTER (WHERE status = 'confirmed' AND checked_in)::int AS checkins,
              coalesce(sum(price_cents) FILTER (WHERE status = 'confirmed'), 0)::int AS revenue,
              count(*) FILTER (WHERE status = 'refunded')::int AS refunded
       FROM tickets WHERE event_id = $1`, [ev.id]);
    const n = rows[0];
    return `<h2>Painel</h2>
<dl id="panel">
  <dt>Confirmados</dt><dd id="panel-confirmed">${n.confirmed}</dd>
  <dt>Pendentes</dt><dd id="panel-pending">${n.pending}</dd>
  <dt>Check-ins</dt><dd id="panel-checkins">${n.checkins}</dd>
  <dt>Vagas disponíveis</dt><dd id="panel-available">${availableSeats(ev, n.confirmed + n.pending)}</dd>
  <dt>Receita</dt><dd id="panel-revenue">${formatPrice(n.revenue)}</dd>
  <dt>Estornados</dt><dd id="panel-refunded">${n.refunded}</dd>
</dl>`;
  });
}
