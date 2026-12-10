import { randomInt } from 'node:crypto';
import type pg from 'pg';
import { pool, tx } from './db.ts';
import { newId, newTicketCode } from './ids.ts';
import { isEmail } from './auth.ts';
import { EVENT_COLS, type Event } from './events.ts';

export type TicketStatus = 'pending' | 'confirmed' | 'declined' | 'cancelled' | 'refunded';
export type Channel = 'web' | 'partner';
export type Ticket = {
  id: string;
  eventId: string;
  userId: string | null;
  buyerEmail: string;
  code: string;
  status: TicketStatus;
  checkedIn: boolean;
  priceCents: number;
  channel: Channel;
  createdAt: Date;
};

export const TICKET_COLS = `id, event_id AS "eventId", user_id AS "userId", buyer_email AS "buyerEmail", code, status,
  checked_in AS "checkedIn", price_cents AS "priceCents", channel, created_at AS "createdAt"`;

type Gateway = { result: 'confirmed' | 'declined'; minMs: number; maxMs: number };
export function gatewayPlan(card: string): Gateway {
  const end = card.slice(-4);
  if (end === '0001') return { result: 'confirmed', minMs: 2000, maxMs: 5000 };
  if (end === '0003') return { result: 'confirmed', minMs: 30000, maxMs: 40000 };
  if (end === '0004') return { result: 'declined', minMs: 30000, maxMs: 40000 };
  return { result: 'declined', minMs: 2000, maxMs: 5000 }; // 0002 e qualquer outro final
}

export const isCard = (v: unknown): v is string => typeof v === 'string' && /^\d{16}$/.test(v);

// R05: pendentes também seguram vaga.
export async function occupiedSeats(client: pg.Pool | pg.PoolClient, eventId: string): Promise<number> {
  const { rows } = await client.query(`SELECT count(*)::int AS n FROM tickets WHERE event_id = $1 AND status IN ('pending', 'confirmed')`, [eventId]);
  return rows[0].n;
}

export const availableSeats = (ev: Pick<Event, 'status' | 'capacity'>, occupied: number) =>
  ev.status === 'cancelled' ? 0 : Math.max(0, ev.capacity - occupied);

export type PurchaseInput = { eventId: string; buyerEmail: string; userId?: string | null; cardNumber: string; channel: Channel };
export type PurchaseError = 'invalid_request' | 'event_not_available' | 'sold_out';

const delayScale = () => Number(process.env.GATEWAY_DELAY_SCALE ?? 1);

export async function purchaseTicket(input: PurchaseInput): Promise<{ ticket: Ticket; error?: undefined } | { error: PurchaseError; ticket?: undefined }> {
  if (!isEmail(input.buyerEmail) || !isCard(input.cardNumber)) return { error: 'invalid_request' };
  const plan = gatewayPlan(input.cardNumber);
  const delayMs = randomInt(plan.minMs, plan.maxMs + 1) * delayScale();
  return tx(async (c) => {
    // R07: lock na linha do evento serializa compras do mesmo evento (web e parceiro).
    const { rows } = await c.query<Event>(`SELECT ${EVENT_COLS} FROM events WHERE id = $1 FOR UPDATE`, [input.eventId]);
    const ev = rows[0];
    if (!ev || ev.status !== 'published') return { error: 'event_not_available' } as const;
    if (availableSeats(ev, await occupiedSeats(c, ev.id)) <= 0) return { error: 'sold_out' } as const;
    for (;;) {
      // ON CONFLICT em vez de capturar o erro: uma violação abortaria a transação.
      const r = await c.query<Ticket>(
        `INSERT INTO tickets (id, event_id, user_id, buyer_email, code, price_cents, gateway_result, gateway_due_at, channel)
         VALUES ($1, $2, $3, $4, $5, $6, $7, now() + make_interval(secs => $8::float8 / 1000), $9)
         ON CONFLICT (code) DO NOTHING RETURNING ${TICKET_COLS}`,
        [newId('tkt'), ev.id, input.userId ?? null, input.buyerEmail, newTicketCode(), ev.priceCents, plan.result, delayMs, input.channel]);
      if (r.rows[0]) return { ticket: r.rows[0] };
    }
  });
}

export async function getTicket(id: string): Promise<Ticket | null> {
  const { rows } = await pool.query<Ticket>(`SELECT ${TICKET_COLS} FROM tickets WHERE id = $1`, [id]);
  return rows[0] ?? null;
}

export async function listEventTickets(eventId: string): Promise<Ticket[]> {
  const { rows } = await pool.query<Ticket>(`SELECT ${TICKET_COLS} FROM tickets WHERE event_id = $1 ORDER BY created_at, id`, [eventId]);
  return rows;
}

export async function listUserTickets(userId: string): Promise<(Ticket & { eventName: string })[]> {
  const { rows } = await pool.query<Ticket & { eventName: string }>(
    `SELECT t.*, e.name AS "eventName" FROM (SELECT ${TICKET_COLS} FROM tickets WHERE user_id = $1) t
     JOIN events e ON e.id = t."eventId" ORDER BY t."createdAt" DESC, t.id`, [userId]);
  return rows;
}

// Só toca 'pending': cancelado/estornado nunca volta (R11).
export const settleDueTickets = () =>
  pool.query(`UPDATE tickets SET status = gateway_result WHERE status = 'pending' AND gateway_due_at <= now()`);

// Polling no banco em vez de timers em memória: sobrevive a restart do app.
export function startGatewayWorker(everyMs = 100): () => Promise<void> {
  let running: Promise<unknown> | null = null;
  const timer = setInterval(() => {
    if (running) return; // não empilha ciclos se o banco estiver lento
    running = settleDueTickets().catch(() => {}).finally(() => { running = null; });
  }, everyMs);
  timer.unref();
  return async () => {
    clearInterval(timer);
    await running;
  };
}
