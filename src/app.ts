import Fastify from 'fastify';
import cookie from '@fastify/cookie';
import formbody from '@fastify/formbody';
import { authRoutes } from './auth.ts';
import { page } from './html.ts';

export async function buildApp() {
  const app = Fastify({ logger: process.env.NODE_ENV !== 'test' && !!process.env.LOG });
  await app.register(cookie);
  await app.register(formbody);
  app.get('/health', async () => ({ ok: true }));
  authRoutes(app);
  // Rotas das features — cada feature registra a sua aqui.
  app.get('/', async (req, reply) => reply.type('text/html').send(page('Eventos', '<p>Nenhum evento à venda.</p>', req.user)));
  return app;
}
