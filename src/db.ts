import pg from 'pg';
import { readFileSync, readdirSync } from 'node:fs';

export const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 20 });

export async function migrate(): Promise<void> {
  await pool.query(readFileSync(new URL('./schema.sql', import.meta.url), 'utf8'));
  // Cada feature traz seu SQL em src/sql/ (ordem alfabética), sem editar schema.sql.
  const dir = new URL('./sql/', import.meta.url);
  for (const f of readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) {
    await pool.query(readFileSync(new URL(f, dir), 'utf8'));
  }
}

export async function tx<T>(fn: (c: pg.PoolClient) => Promise<T>): Promise<T> {
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    const r = await fn(c);
    await c.query('COMMIT');
    return r;
  } catch (e) {
    await c.query('ROLLBACK');
    throw e;
  } finally {
    c.release();
  }
}
