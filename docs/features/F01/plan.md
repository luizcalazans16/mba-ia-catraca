# F01 — Plano

1. Harness: `package.json` (scripts up/down/gates/test), `Dockerfile`, `docker-compose.yml`, `docker-compose.test.yml`, `scripts/gates.sh`.
2. `src/db.ts` (pool, `migrate`, `tx`), `src/schema.sql` (users, sessions; features seguintes acrescentam tabelas).
3. `src/ids.ts`, `src/password.ts` (scrypt), `src/html.ts` (layout).
4. `src/auth.ts`: hooks de sessão e guarda `/org*`, rotas signup/login/logout.
5. `src/seed.ts` + `src/server.ts` (migrate → seed → listen).
6. Testes `test/f01-auth.test.ts` cobrindo AC4–AC6 via `app.inject`.

Decisões: sessão em tabela (sem JWT) e guarda por prefixo `/org` num único hook — nenhuma rota nova de organizador pode esquecer a checagem.
