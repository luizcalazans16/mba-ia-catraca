# AGENTS.md — Catraca

Produto: venda de ingressos (vitrine, organizador, API de parceiros, check-in). Node 22 + TypeScript (tsx), Fastify, Postgres, HTML no servidor.

## Comandos
- Subir: `npm run up` (Docker; produto em http://localhost:3000; `CATRACA_PORT=3100 npm run up` se a porta estiver ocupada)
- Derrubar: `npm run down`
- Gates: `npm run gates` (typecheck + todos os testes num Postgres descartável, projeto compose próprio por execução)
- Fluxo do avaliador: `npm run e2e` (com o produto no ar)

## Mapa dos artefatos
- PRD: `docs/prd.md` (features, Provides/Consumes, grafo, waves, critérios, fora de escopo)
- Por feature: `docs/features/FNN/{spec,plan,contract}.md` e `docs/features/FNN/reports/*.md`
- Estado: `docs/state.json` (status + relatório mais recente por feature)
- Código: `src/` (núcleo), `src/features/NN-*.ts` (rotas de cada feature, auto-carregadas), `src/sql/NNN-*.sql` (schema por feature, aplicado em ordem), `test/fNN-*.test.ts`

## Regras de trabalho
- Feature nova = arquivos novos em `src/features/`, `src/sql/`, `test/`; estender a gestão/vitrine via `manageSections`, `showcaseExtras`, `editGuards` (`src/events.ts`). Não edite arquivos de outra feature na wave paralela.
- Toda compra passa por `purchaseTicket` (`src/tickets.ts`): lock `FOR UPDATE` na linha do evento garante a lotação (R07).
- O worker do gateway só altera ingressos `pending` (R11).
- Implementador não escreve relatório de avaliação. Avaliador roda em contexto vazio, em clone limpo, não altera código e escreve um relatório novo por avaliação (relatórios nunca são editados).
- `npm run gates` precisa passar antes de cada commit/PR.
