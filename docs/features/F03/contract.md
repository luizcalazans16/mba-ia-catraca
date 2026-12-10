# F03 — Contrato de avaliação

Gateway real (escala 1) onde o item cita tempo; testes automatizados usam `GATEWAY_DELAY_SCALE=0.02`.

| Item | Critério | Como verificar |
|------|----------|----------------|
| C1 | F03-AC1 (R06, R08, R09) | Com `npm run up`: participante novo compra evento publicado com `4000000000000001`; `/me/tickets` mostra `pendente` logo após e `confirmado` em ≤ 5 s, com nome do evento e código de 8 caracteres. |
| C2 | F03-AC2 (R05, R06, R08) | Evento de lotação 1: compra com final `0004`; enquanto pendente a vitrine mostra "Ingressos esgotados"; após ~40 s o ingresso fica `recusado` e o formulário de compra volta. |
| C3 | F03-AC3 (R07) | Sem vaga, vitrine exibe "Ingressos esgotados" e POST `/events/:id/buy` → 409 sem criar ingresso. |
| C4 | F03-AC4 (R07) | Teste automatizado: 30 `purchaseTicket` concorrentes em evento de lotação 5 → 5 ingressos e 25 `sold_out`, repetido em 5 eventos. |
| C5 | F03-AC5 (R03) | Com 1 vaga ocupada, editar lotação para 0/abaixo → 422; para cima → aceito. |
| C6 | F03-AC6 (R03) | Ingresso comprado a R$100; editar preço para R$150; `price_cents` do antigo continua 10000, compra nova grava 15000. |
| C7 | F03-AC7 (R09) | `\d tickets` mostra UNIQUE em `code`. |
| C8 | F03-AC8 | Cartão `123` → 422 e nenhum ingresso criado. |
| C9 | F03-AC9 | Teste unitário de `gatewayPlan` cobre os 5 casos; leitura do código confirma escala padrão 1 no `docker-compose.yml`. |
| C10 | X02 (F03←F01) | Visitante em POST `/events/:id/buy` → 302 `/login`; ingresso de um participante não aparece em "Meus ingressos" de outro. |
| C11 | X03 (F03←F02) | POST `/events/<rascunho>/buy` → 404 e nenhum ingresso. |
| C12 | X04 (F03←F02) | A edição de F02 aplica a regra de C5 e o preço novo de C6. |
| C13 | Testes | `npm run gates` passa. |
