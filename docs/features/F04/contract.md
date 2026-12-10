# F04 — Contrato de avaliação

`$API` = endereço do produto, `$KEY` = `PARTNER_API_KEY` do `docker-compose.yml`.

| Item | Critério | Como verificar |
|------|----------|----------------|
| C1 | F04-AC1 (R02) | Rascunho e cancelado ausentes em `GET /api/partner/events`; publicado presente com exatamente `id, name, startsAt, priceCents, availableSeats`. |
| C2 | F04-AC2 (R06) | POST válido → `202` `{ticketId, code, status:"pending"}`. |
| C3 | F04-AC3 | Sem chave e chave errada nas 3 rotas → `401 {"error":"unauthorized"}`; `cardNumber:"123"` → `422 invalid_request`; evento inexistente/rascunho → `404 event_not_available`; esgotado → `409 sold_out`; chave errada + corpo inválido → 401 (ordem). |
| C4 | F04-AC4 | `GET /api/partner/tickets/:id` de ingresso da API e da vitrine → campos `ticketId, code, eventId, status, checkedIn`; id inexistente → `404 ticket_not_found`. |
| C5 | F04-AC5 (R07) | Comando do passo 15 do brief (`seq 30 | xargs -P 30 curl ...`) em 2 eventos novos de lotação 5 → `5 202` e `25 409` cada; também no teste automatizado. |
| C6 | X05 (F04←F02) | Evento publicado pela interface de F02 aparece na listagem; antes de publicar, não. |
| C7 | X06 (F04←F03) | Compra pela vitrine reduz `availableSeats` na API; evento de lotação 2 com 1 compra na vitrine aceita só 1 compra pela API (a seguinte → 409). |
| C8 | Testes | `npm run gates` passa; `test/f04-partner-api.test.ts` cobre C1–C7. |
