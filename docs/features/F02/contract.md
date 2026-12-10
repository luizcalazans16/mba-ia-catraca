# F02 — Contrato de avaliação

| Item | Critério | Como verificar |
|------|----------|----------------|
| C1 | F02-AC1 (R01) | Como org A: POST `/org/events` sem nome, sem local, lotação 0, preço 0 e data de ontem → cada um 422 e nenhum evento novo em `/org`; dados válidos → 302 para `/org/events/evt_*` com status rascunho. |
| C2 | F02-AC2 (R01) | POST de edição do evento com data no passado → 422; data futura → aceito. |
| C3 | F02-AC3 (R02) | Evento em rascunho não aparece em `GET /` (deslogado); após POST `/publish`, aparece. |
| C4 | F02-AC4 (R04) | `GET /org/events/:id` mostra formulário de edição e botão Publicar; editar nome reflete na página. |
| C5 | F02-AC5 (R13) | Como org B: `/org` não lista o evento de A; `GET /org/events/<id de A>` → 404 sem o nome; POST de edição/publicação no evento de A → 404 e o evento não muda. |
| C6 | X01 (F02←F01) | Participante logado em `GET /org/events/new` e POST `/org/events` → 403; visitante → 302 `/login`; nenhum evento criado. |
| C7 | Evento cancelado | Com status `cancelled` (via SQL), a gestão não tem formulário e POST de edição → 409. |
| C8 | Testes | `npm run gates` passa e `test/f02-events.test.ts` cobre C1–C6. |
