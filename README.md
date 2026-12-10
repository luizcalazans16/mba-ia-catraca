# Catraca

MVP de venda de ingressos: organizadores criam e operam eventos, participantes compram na vitrine, parceiros vendem pela API, a portaria faz check-in. Construído em modo agente (PRD → spec/plano/contrato por feature → implementação por agente → avaliação independente).

## Como rodar

Pré-requisitos: Docker (com Compose v2), Git e Node.js LTS (só para o `npm run`; nenhum `npm install` é necessário para subir, derrubar ou rodar os gates — tudo roda em container).

| Ação | Comando |
|------|---------|
| Subir (banco + app, aplica schema e seed, espera ficar saudável) | `npm run up` |
| Derrubar (encerra todos os containers do projeto) | `npm run down` |
| Gates (typecheck + testes automatizados em Postgres descartável) | `npm run gates` |
| Fluxo do avaliador automatizado (com o produto no ar) | `npm run e2e` |

Se a porta 3000 já estiver em uso na máquina: `CATRACA_PORT=3100 npm run up` (e `CATRACA_PORT=3100 npm run e2e`).

## Endereços

- Produto (`$WEB`): http://localhost:3000
- API de parceiros (`$API`): http://localhost:3000 (rotas em `/api/partner/*`)

## Credenciais

| Conta | E-mail | Senha |
|-------|--------|-------|
| Organizador A | `org.a@catraca.dev` | `catraca123` |
| Organizador B | `org.b@catraca.dev` | `catraca123` |
| Participante (seed) | `participante@catraca.dev` | `catraca123` |
| Chave de parceiro (`$KEY`, cabeçalho `X-Api-Key`) | `catraca-partner-key-123` | — |

O gateway é simulado; nenhuma chave de pagamento é necessária. Cartões de teste: final `0001` aprova em 2–5 s, `0002` recusa em 2–5 s, `0003` aprova em 30–40 s, `0004` recusa em 30–40 s, outros recusam em 2–5 s.

## Mapa dos artefatos

| Artefato | Onde |
|----------|------|
| PRD (features, Provides/Consumes, grafo, waves, critérios, cross-feature, fora de escopo) | [docs/prd.md](docs/prd.md) |
| Feature F01..F08: spec, plano, contrato | `docs/features/FNN/{spec,plan,contract}.md` — [F01](docs/features/F01) · [F02](docs/features/F02) · [F03](docs/features/F03) · [F04](docs/features/F04) · [F05](docs/features/F05) · [F06](docs/features/F06) · [F07](docs/features/F07) · [F08](docs/features/F08) |
| Relatórios de avaliação | `docs/features/FNN/reports/*.md` |
| Arquivo de estado | [docs/state.json](docs/state.json) |
| Instruções para agentes | [AGENTS.md](AGENTS.md) (o [CLAUDE.md](CLAUDE.md) aponta para ele) |
| Código | `src/` (núcleo), `src/features/NN-*.ts`, `src/sql/NNN-*.sql`, `test/` |

PRs da wave paralela (W4):

- F04 — API de parceiros: https://github.com/luizcalazans16/mba-ia-catraca/pull/2
- F05 — Check-in: https://github.com/luizcalazans16/mba-ia-catraca/pull/3
- F06 — Cancelamento de evento: https://github.com/luizcalazans16/mba-ia-catraca/pull/4
- F07 — Painel do evento: https://github.com/luizcalazans16/mba-ia-catraca/pull/1

## Decisões

- **Stack**: Node 22 + TypeScript (via `tsx`, sem build), Fastify, Postgres 16, HTML renderizado no servidor, tudo em Docker Compose. Node já está na máquina do avaliador; Postgres dá transações e locks de linha de verdade, que é o que R07 e R11 pedem; HTML no servidor dispensa build de front e torna cada tela testável com `app.inject`.
- **R07 sob concorrência**: toda compra (vitrine e API) passa por `purchaseTicket` (`src/tickets.ts`), que numa transação faz `SELECT ... FROM events WHERE id = $1 FOR UPDATE`, conta os ingressos `pending` + `confirmed` e só então insere. O lock na linha do evento serializa as compras daquele evento — a contagem e o insert nunca intercalam com os de outra compra. A edição de lotação (R03) e o cancelamento (R11) pegam o mesmo lock. Testado com rajadas de 30 compras concorrentes em vários eventos (automatizado e com `curl` em paralelo).
- **Resposta assíncrona do gateway**: na compra o ingresso nasce `pending` com o resultado e o instante da resposta já sorteados (`gateway_result`, `gateway_due_at`, atraso × `GATEWAY_DELAY_SCALE`, padrão 1). Um worker no processo do app roda a cada 100 ms `UPDATE tickets SET status = gateway_result WHERE status = 'pending' AND gateway_due_at <= now()`. Como só toca `pending`, uma resposta que chega depois do cancelamento não muda `cancelled`/`refunded` (R11), e o estado sobrevive a restart do app. Os testes usam escala 0,02 para os cartões lentos.
- **Isolamento da avaliação**: cada feature foi implementada por um subagente e avaliada por outro subagente, em contexto vazio, que recebeu só o caminho do repositório, a feature, o commit e o contrato. O avaliador clona o repositório numa pasta nova, faz checkout do commit exato, sobe o produto num projeto Compose e porta próprios, roda os gates e verifica cada item do contrato com comandos próprios; ele não altera código e o relatório é commitado sem edição, num commit próprio.
- **Wave paralela sem conflito**: `buildApp()` carrega automaticamente todo `src/features/*.ts` e `migrate()` aplica todo `src/sql/*.sql`; a página de gestão e a vitrine são estendidas por registros (`manageSections`, `showcaseExtras`, `editGuards`). Assim F04–F07 só criaram arquivos novos, em worktrees separadas, e os PRs mergearam sem conflito.
