# F02 — Plano

1. `src/db.ts`: `migrate()` também aplica `src/sql/*.sql` ordenados.
2. `src/sql/020-events.sql`: tabela `events`.
3. `src/app.ts`: carregar `src/features/*.ts` automaticamente; remover o `GET /` provisório.
4. `src/events.ts`: tipos, registros (`manageSections`, `editGuards`, `showcaseExtras`), `findOwnedEvent`, `listPublicEvents`, `parseEventForm`, formatação de data/preço.
5. `src/features/02-events.ts`: rotas `/org`, criação, gestão, edição, publicação e vitrine `/`.
6. `test/f02-events.test.ts`: AC1–AC5 e X01 via `app.inject`.

Decisão: auto-carregamento de features e SQL por pasta evita conflito de merge na W4 (cada feature só cria arquivos).
