# PRD — Catraca MVP

Fonte: brief da fundadora (regras R01–R13, gateway simulado e contrato fixo da API de parceiros).
Este PRD divide o produto em features com ID, declara o que cada uma provê (Provides) e consome (Consumes),
o grafo de dependências, as waves e os critérios de aceite — inclusive os cross-feature.

## Papéis

- **Visitante**: sem login, vê a vitrine.
- **Participante**: cria conta (nome, e-mail, senha), entra, sai, compra, vê "Meus ingressos".
- **Organizador**: contas só pela seed; cria e opera os próprios eventos.
- **Parceiro**: sistema externo, API `/api/partner/*` com `X-Api-Key`.

## Modelo de domínio (compartilhado)

- `users(id, name, email unique, password_hash, role ∈ {participant, organizer})`
- `sessions(id, user_id, created_at)` — cookie `sid`.
- `events(id 'evt_*', organizer_id, name, starts_at timestamptz, venue, capacity int ≥1, price_cents int >0, status ∈ {draft, published, cancelled})`
- `tickets(id 'tkt_*', event_id, user_id null, buyer_email, code unique 8 chars, status ∈ {pending, confirmed, declined, cancelled, refunded}, checked_in bool, price_cents, gateway_result, gateway_due_at, channel ∈ {web, partner})`

## Features

### F01 — Fundação, contas e acesso
- **Provides**: harness (`npm run up/down/gates`), schema do banco, seed (2 organizadores + 1 participante, idempotente), cadastro/login/logout de participante, login de organizador, sessão (`request.user`), guarda `requireOrganizer` da área `/org/*`, layout HTML.
- **Consumes**: —
- **Regras**: R13 (participante e visitante fora da área de organizador).

### F02 — Eventos do organizador e vitrine
- **Provides**: CRUD de evento do próprio organizador, publicação, página de gestão `/org/events/:id` (com pontos de extensão para check-in, painel e cancelamento), vitrine `/` com eventos publicados e não cancelados, função `findOwnedEvent(orgId, eventId)` e `listPublicEvents()`.
- **Consumes**: F01 (sessão, `requireOrganizer`, schema, layout).
- **Regras**: R01, R02, R04, R13 (isolamento entre organizadores).

### F03 — Compra na vitrine, vagas e gateway
- **Provides**: `purchaseTicket({eventId, buyerEmail, userId?, cardNumber, channel})` com lotação garantida sob concorrência, cálculo de vagas (`availableSeats`), worker do gateway simulado (resposta assíncrona), código único por ingresso, "Meus ingressos", regra de lotação mínima na edição e snapshot de preço por ingresso.
- **Consumes**: F01 (sessão do participante), F02 (eventos publicados, edição de evento).
- **Regras**: R03, R05, R06, R07, R08, R09.

### F04 — API de parceiros
- **Provides**: `GET /api/partner/events`, `POST /api/partner/events/:id/purchases`, `GET /api/partner/tickets/:id` com o contrato fixo e `X-Api-Key`.
- **Consumes**: F02 (`listPublicEvents`, status do evento), F03 (`purchaseTicket`, `availableSeats`, ingressos).
- **Regras**: R02, R05, R06, R07.

### F05 — Check-in
- **Provides**: formulário de check-in na página de gestão com a ordem exata de mensagens de R10.
- **Consumes**: F02 (página de gestão, dono do evento, status), F03 (ingressos, código, status).
- **Regras**: R10.

### F06 — Cancelamento de evento
- **Provides**: ação "Cancelar evento" (irreversível), transição em lote confirmed→refunded e pending→cancelled, bloqueio de edição/republicação.
- **Consumes**: F02 (evento, página de gestão, edição), F03 (ingressos e worker do gateway, que só altera `pending`).
- **Regras**: R11, R05 (vagas zero em cancelado).

### F07 — Painel do evento
- **Provides**: painel na página de gestão: Confirmados, Pendentes, Check-ins, Vagas disponíveis, Receita, Estornados.
- **Consumes**: F02 (página de gestão), F03 (ingressos, preço por ingresso, vagas).
- **Regras**: R12, R03 (receita com preço vigente).

### F08 — Fluxo do avaliador ponta a ponta
- **Provides**: `npm run e2e` — script que executa os passos 2–16 do Fluxo do avaliador contra o produto rodando, incluindo duas rajadas de 30 compras simultâneas.
- **Consumes**: F04, F05, F06, F07 (e, por transitividade, F01–F03).
- **Regras**: R01–R13 integradas.

## Grafo de dependências

```
F01 ──► F02 ──► F03
 │        │      │
 └────────┼──────┤
          ▼      ▼
   ┌──── F04 F05 F06 F07 ────┐
   └──────────► F08 ◄────────┘
```

Arestas (consumidor ← provedor): F02←F01, F03←F01, F03←F02, F04←F02, F04←F03, F05←F02, F05←F03,
F06←F02, F06←F03, F07←F02, F07←F03, F08←F04, F08←F05, F08←F06, F08←F07.

## Waves

| Wave | Features | Modo |
|------|----------|------|
| W1 | F01 | sequencial |
| W2 | F02 | sequencial |
| W3 | F03 | sequencial |
| W4 | F04, F05, F06, F07 | **paralelo** (uma branch/worktree por feature, integradas por PR) |
| W5 | F08 | sequencial, na `main` após W4 |

## Critérios de aceite por feature

### F01
- **F01-AC1**: em clone limpo, `npm run up` sobe banco e app com a seed carregada; `GET /` responde 200.
- **F01-AC2**: `npm run down` encerra todos os containers do projeto e a porta 3000 deixa de responder; `npm run up` de novo sobe sem erro e a seed roda de novo sem erro.
- **F01-AC3**: `npm run gates` roda typecheck e testes automatizados e termina com código 0.
- **F01-AC4**: um visitante cria conta de participante (nome, e-mail, senha), sai e entra de novo; e-mail duplicado é rejeitado.
- **F01-AC5** (R13): visitante e participante que acessam `/org` ou `/org/events/:id` não veem conteúdo da área de organizador (redirecionados para login ou 403).
- **F01-AC6**: as credenciais de seed do README (organizador A, organizador B, participante) entram.

### F02
- **F02-AC1** (R01): criar evento sem nome, local, com lotação < 1, preço ≤ 0 ou data no passado é rejeitado; com dados válidos é aceito e nasce `draft`.
- **F02-AC2** (R01): editar um evento para data no passado é rejeitado.
- **F02-AC3** (R02): evento em rascunho não aparece na vitrine; após publicar, aparece.
- **F02-AC4** (R04): cada evento tem página de gestão em `/org/events/:id` onde o organizador edita e publica.
- **F02-AC5** (R13): a lista `/org` do organizador B não mostra eventos de A, e `/org/events/<id de A>` como B não exibe nome nem dados do evento (404).

### F03
- **F03-AC1** (R06, R08, R09): participante compra na vitrine com cartão final `0001`; o ingresso aparece `pendente` em "Meus ingressos" e `confirmado` em até 5 s, com evento, status e código.
- **F03-AC2** (R05, R06, R08): compra com final `0004` ocupa vaga enquanto pendente; após a recusa fica `recusado` e a vaga volta.
- **F03-AC3** (R07): sem vaga, a vitrine exibe `Ingressos esgotados` e a tentativa de compra é recusada.
- **F03-AC4** (R07): 30 compras concorrentes em evento de lotação 5 geram exatamente 5 ingressos; vagas ocupadas nunca passam da lotação (teste automatizado, repetido em vários eventos).
- **F03-AC5** (R03): editar a lotação para baixo das vagas ocupadas é rejeitado; para cima é aceito.
- **F03-AC6** (R03): mudar o preço não altera o `price_cents` de ingressos já comprados; compras novas usam o novo preço.
- **F03-AC7** (R09): códigos de ingresso são únicos (restrição no banco).
- **F03-AC8**: cartão sem 16 dígitos é rejeitado antes de criar ingresso.
- **F03-AC9** (gateway): finais `0001`/`0002` respondem em 2–5 s, `0003`/`0004` em 30–40 s, outros finais recusam em 2–5 s (com `GATEWAY_DELAY_SCALE=1`, o padrão).

### F04
- **F04-AC1** (R02): `GET /api/partner/events` lista só publicados e não cancelados, com `id, name, startsAt, priceCents, availableSeats`.
- **F04-AC2** (R06): `POST /api/partner/events/:id/purchases` válido responde `202` `{ticketId, code, status:"pending"}`.
- **F04-AC3**: erros na ordem: `401 unauthorized` (sem chave/chave inválida, nas 3 rotas) → `422 invalid_request` → `404 event_not_available` (inexistente, rascunho, cancelado) → `409 sold_out`.
- **F04-AC4**: `GET /api/partner/tickets/:id` responde `{ticketId, code, eventId, status, checkedIn}` para ingressos de qualquer canal; inexistente → `404 ticket_not_found`.
- **F04-AC5** (R07): 30 POSTs simultâneos em evento de lotação 5 → exatamente 5×`202` e 25×`409`, em duas rodadas com eventos novos.

### F05
- **F05-AC1** (R10): na página de gestão, o check-in devolve exatamente: `Ingresso inválido para este evento` (código inexistente ou de outro evento), `Evento cancelado`, `Ingresso não confirmado`, `Ingresso já utilizado`, `Entrada liberada`, respeitando a ordem de R10.
- **F05-AC2**: `Entrada liberada` marca `checked_in = true`; o mesmo código depois retorna `Ingresso já utilizado`.

### F06
- **F06-AC1** (R11): o organizador cancela um evento publicado; ele sai da vitrine e não aceita mais compra.
- **F06-AC2** (R11): após cancelar, a página de gestão não permite editar nem republicar (formulário ausente e POST rejeitado).
- **F06-AC3** (R11): em até 10 s, confirmados viram `refunded` e pendentes viram `cancelled`.
- **F06-AC4** (R11): resposta do gateway que chega depois do cancelamento não altera o status.
- **F06-AC5** (R05): evento cancelado tem 0 vagas disponíveis.

### F07
- **F07-AC1** (R12): o painel mostra Confirmados (inclui check-in), Pendentes, Check-ins, Vagas disponíveis (R05), Receita (soma de `price_cents` dos confirmados, em R$) e Estornados.
- **F07-AC2** (R12, R03): após mudar o preço, a receita soma o preço vigente de cada compra (ex.: 2×R$100 + 1×R$150 = R$350,00).

### F08
- **F08-AC1**: `npm run e2e` executa o Fluxo do avaliador (passos 2–16) contra o produto rodando e termina com código 0.
- **F08-AC2** (R07): o e2e roda as duas rajadas do passo 15 (E4 e E5), cada uma com exatamente 5×`202` e 25×`409`.

## Critérios cross-feature (um ou mais por aresta)

| ID | Aresta | Critério |
|----|--------|----------|
| X01 | F02←F01 | Só um usuário com `role=organizer` logado (sessão de F01) cria eventos em `/org/events/new`; participante logado recebe a mesma recusa de F01-AC5 (R13). |
| X02 | F03←F01 | A compra pela vitrine exige sessão de participante de F01; o ingresso fica vinculado ao usuário e aparece só em "Meus ingressos" dele (R09). |
| X03 | F03←F02 | Só evento publicado e não cancelado de F02 aceita compra pela vitrine; rascunho responde como indisponível (R02, R06). |
| X04 | F03←F02 | A edição de evento de F02 aplica a regra de lotação mínima de F03 (R03) e o novo preço vale só para compras seguintes. |
| X05 | F04←F02 | Evento publicado por F02 aparece na listagem da API; rascunho não (R02). |
| X06 | F04←F03 | `availableSeats` na API é o mesmo cálculo de vagas de F03, incluindo pendentes da vitrine (R05); compra pela API usa o mesmo `purchaseTicket` e respeita a lotação junto com a vitrine (R07). |
| X07 | F05←F02 | O check-in roda na página de gestão do evento de F02 e só aceita códigos daquele evento (R10 item 1). |
| X08 | F05←F03 | Ingresso pendente/recusado de F03 → `Ingresso não confirmado`; confirmado → `Entrada liberada` (R10). |
| X09 | F06←F02 | Evento cancelado some da vitrine de F02 e a edição de F02 rejeita mudanças (R11, R02). |
| X10 | F06←F03 | O worker do gateway de F03 não altera ingressos cancelados/estornados: um pendente com final `0003` cancelado continua `cancelled` após 45 s (R11). |
| X11 | F07←F02 | O painel aparece na página de gestão de F02 e só para o dono do evento (R12, R13). |
| X12 | F07←F03 | Os números do painel batem com os status dos ingressos de F03 (pendente, confirmado, check-in, recusado não conta) (R12, R05). |
| X13 | F08←F04 | O e2e usa a API de F04 para comprar, consultar e checar `401/422/404/409` (passos 6–8, 16). |
| X14 | F08←F05 | O e2e verifica as quatro mensagens de check-in do passo 10 e a de evento cancelado do passo 14 (R10). |
| X15 | F08←F06 | O e2e cancela E3 e verifica `refunded`/`cancelled` em até 10 s, `404 event_not_available` e status estável após 45 s (R11). |
| X16 | F08←F07 | O e2e confere os números do painel nos passos 9, 10, 14 e 15 (R12). |
| X17 | F04↔F06 (integração na `main`, via F08) | Após cancelar, o evento sai da listagem da API e a compra pela API responde `404 event_not_available` (R11). |
| X18 | F04↔F05/F07 (integração na `main`, via F08) | Compras pela API contam no painel e passam no check-in como as da vitrine (R10, R12). |

## Rastreabilidade das regras

| Regra | Critérios |
|-------|-----------|
| R01 | F02-AC1, F02-AC2 |
| R02 | F02-AC3, F04-AC1, X03, X05, X09 |
| R03 | F03-AC5, F03-AC6, F07-AC2, X04 |
| R04 | F02-AC4 |
| R05 | F03-AC2, F06-AC5, X06, X12 |
| R06 | F03-AC1, F04-AC2, X03 |
| R07 | F03-AC3, F03-AC4, F04-AC5, F08-AC2, X06 |
| R08 | F03-AC1, F03-AC2 |
| R09 | F03-AC1, F03-AC7, X02 |
| R10 | F05-AC1, X07, X08, X14, X18 |
| R11 | F06-AC1..AC4, X09, X10, X15, X17 |
| R12 | F07-AC1, F07-AC2, X11, X12, X16, X18 |
| R13 | F01-AC5, F02-AC5, X01, X11 |

## Fora de escopo

- Deploy e qualquer ambiente além do local.
- Gateway de pagamento real, e-mail e notificações.
- App mobile e qualidade visual.
- Cadastro de organizador pelo produto.
- Mais de um ingresso por compra, mapa de assentos, cancelamento ou transferência pelo participante.
- Atualização em tempo real (recarregar a página basta).
- Fuso horário configurável: o produto usa `-03:00` (America/Sao_Paulo) em entradas e saídas.
- Recuperação de senha, edição de perfil, paginação.
