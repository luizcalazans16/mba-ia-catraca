# F02 — Spec: Eventos do organizador e vitrine

Regras: R01, R02, R04, R13. Critérios: F02-AC1..AC5, X01. Consome F01 (sessão, guarda `/org*`, `page()`, `tx`).

## Dados
Tabela `events` em `src/sql/020-events.sql` (idempotente):
`id text pk ('evt_'+12 hex), organizer_id → users, name, venue, starts_at timestamptz, capacity int CHECK ≥1, price_cents int CHECK >0, status text CHECK draft|published|cancelled DEFAULT 'draft', created_at`.

## Extensibilidade (para a wave paralela não conflitar)
- `migrate()` aplica `src/schema.sql` e depois todo `src/sql/*.sql` em ordem alfabética.
- `buildApp()` importa automaticamente todo `src/features/*.ts` (ordem alfabética) e chama o `default export (app)` de cada um. Feature nova = arquivo novo, sem editar `app.ts`.
- `src/events.ts` exporta registros que outras features preenchem:
  - `manageSections: ((ev, req) => Promise<string>)[]` — HTML extra na página de gestão (check-in, painel, cancelamento).
  - `editGuards: ((ev, next, client) => Promise<string | null>)[]` — validação extra na edição; texto não nulo rejeita com 422. A edição roda em `tx` com `SELECT ... FOR UPDATE` no evento, e `client` é a conexão dessa transação.
  - `showcaseExtras: ((ev, req) => Promise<string>)[]` — HTML extra no card da vitrine (compra/esgotado).

## Funções
- `findOwnedEvent(orgId, eventId)` → evento ou `null` (dono diferente = `null`).
- `listPublicEvents()` → eventos `published` ordenados por `starts_at`.
- `parseEventForm(body)` → `{values}` ou `{error}`; datas `datetime-local` lidas em `-03:00`; preço aceita `100`, `100,00`, `100.00` (reais → centavos).

## Rotas (todas sob a guarda de F01)
- `GET /org` lista só os eventos do organizador logado, com link para a gestão e para "Novo evento".
- `GET /org/events/new`, `POST /org/events` — cria `draft`; inválido → 422 com mensagem em `#err`, sem criar. Sucesso → 302 `/org/events/:id`.
- `GET /org/events/:id` — página de gestão: dados, status, formulário de edição, botão Publicar (se `draft`) e `manageSections`. Evento de outro organizador ou inexistente → 404 "Evento não encontrado" sem dados.
- `POST /org/events/:id` — edita (mesmas validações + `editGuards`); 422 em erro.
- `POST /org/events/:id/publish` — `draft` → `published`.
- Evento `cancelled`: sem formulário de edição nem botão; POST de edição/publicação → 409 "Evento cancelado não pode ser alterado.".
- `GET /` vitrine: `listPublicEvents()` com nome, data, local, preço e `showcaseExtras`. Sem eventos: "Nenhum evento à venda.".

## Validação (R01)
Nome e local não vazios; lotação inteira ≥ 1; preço > 0; data válida e no futuro (na criação e na edição).
