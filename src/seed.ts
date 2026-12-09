import { pool } from './db.ts';
import { hashPassword } from './password.ts';

// Idempotente: credenciais documentadas no README.
export const SEED_USERS = [
  { id: 'usr_org_a', name: 'Organizadora A', email: 'org.a@catraca.dev', password: 'catraca123', role: 'organizer' },
  { id: 'usr_org_b', name: 'Organizador B', email: 'org.b@catraca.dev', password: 'catraca123', role: 'organizer' },
  { id: 'usr_part', name: 'Participante Seed', email: 'participante@catraca.dev', password: 'catraca123', role: 'participant' },
] as const;

export async function seed(): Promise<void> {
  for (const u of SEED_USERS) {
    await pool.query(
      `INSERT INTO users (id, name, email, password_hash, role) VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (email) DO NOTHING`,
      [u.id, u.name, u.email, hashPassword(u.password), u.role],
    );
  }
}
