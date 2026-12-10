import Fastify, { type FastifyInstance } from 'fastify';
import cookie from '@fastify/cookie';
import formbody from '@fastify/formbody';
import { readdirSync } from 'node:fs';
import { authRoutes } from './auth.ts';

export async function buildApp() {
  const app = Fastify({ logger: process.env.NODE_ENV !== 'test' && !!process.env.LOG });
  await app.register(cookie);
  await app.register(formbody);
  app.get('/health', async () => ({ ok: true }));
  authRoutes(app);
  // Cada feature é um arquivo em src/features/ (ordem alfabética), sem editar este arquivo.
  const dir = new URL('./features/', import.meta.url);
  for (const f of readdirSync(dir).filter((f) => f.endsWith('.ts')).sort()) {
    const mod = (await import(new URL(f, dir).href)) as { default: (app: FastifyInstance) => unknown };
    await mod.default(app);
  }
  return app;
}
