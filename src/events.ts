import type { FastifyRequest } from 'fastify';
import type pg from 'pg';
import { pool } from './db.ts';

export type EventStatus = 'draft' | 'published' | 'cancelled';
export type Event = {
  id: string;
  organizerId: string;
  name: string;
  venue: string;
  startsAt: Date;
  capacity: number;
  priceCents: number;
  status: EventStatus;
  createdAt: Date;
};
export type EventValues = Pick<Event, 'name' | 'venue' | 'startsAt' | 'capacity' | 'priceCents'>;

// Pontos de extensão preenchidos por outras features (F03, F05, F06, F07).
export const manageSections: ((ev: Event, req: FastifyRequest) => Promise<string>)[] = [];
export const editGuards: ((ev: Event, next: EventValues, client: pg.PoolClient) => Promise<string | null>)[] = [];
export const showcaseExtras: ((ev: Event, req: FastifyRequest) => Promise<string>)[] = [];

export const EVENT_COLS = `id, organizer_id AS "organizerId", name, venue, starts_at AS "startsAt", capacity,
  price_cents AS "priceCents", status, created_at AS "createdAt"`;

export async function findOwnedEvent(orgId: string, eventId: string): Promise<Event | null> {
  const { rows } = await pool.query<Event>(`SELECT ${EVENT_COLS} FROM events WHERE id = $1 AND organizer_id = $2`, [eventId, orgId]);
  return rows[0] ?? null;
}

export async function listPublicEvents(): Promise<Event[]> {
  const { rows } = await pool.query<Event>(`SELECT ${EVENT_COLS} FROM events WHERE status = 'published' ORDER BY starts_at, id`);
  return rows;
}

// Fuso fixo do produto: -03:00 (sem horário de verão).
const TZ_MS = -3 * 3600_000;
const local = (d: Date) => new Date(d.getTime() + TZ_MS).toISOString();
export const toDateInput = (d: Date) => local(d).slice(0, 16);
export const formatDate = (d: Date) => {
  const s = local(d);
  return `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)} ${s.slice(11, 16)}`;
};
export const formatPrice = (cents: number) => `R$ ${(cents / 100).toFixed(2).replace('.', ',')}`;
export const toPriceInput = (cents: number) => (cents / 100).toFixed(2).replace('.', ',');

export function parseDate(v: unknown): Date | null {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(v)) return null;
  const d = new Date(`${v.length === 16 ? `${v}:00` : v}-03:00`);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function parsePrice(v: unknown): number | null {
  if (typeof v !== 'string' || !/^\d+([.,]\d{1,2})?$/.test(v.trim())) return null;
  return Math.round(Number(v.trim().replace(',', '.')) * 100);
}

type Form = Record<string, string | undefined>;

export function parseEventForm(body: unknown): { values: EventValues; error?: undefined } | { error: string; values?: undefined } {
  const f = (body ?? {}) as Form;
  const name = f.name?.trim();
  const venue = f.venue?.trim();
  if (!name) return { error: 'Informe o nome do evento.' };
  if (!venue) return { error: 'Informe o local.' };
  const capacity = /^\d+$/.test(f.capacity?.trim() ?? '') ? Number(f.capacity) : NaN;
  if (!(capacity >= 1) || capacity > 2_147_483_647) return { error: 'A lotação precisa ser um número inteiro maior ou igual a 1.' };
  const priceCents = parsePrice(f.price);
  if (priceCents === null || priceCents <= 0 || priceCents > 2_147_483_647) return { error: 'O preço precisa ser maior que zero.' };
  const startsAt = parseDate(f.startsAt);
  if (!startsAt) return { error: 'Data inválida.' };
  if (startsAt.getTime() <= Date.now()) return { error: 'A data do evento precisa estar no futuro.' };
  return { values: { name, venue, startsAt, capacity, priceCents } };
}
