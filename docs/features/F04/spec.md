# F04 — Spec: API de parceiros

Regras: R02, R05, R06, R07. Critérios: F04-AC1..AC5, X05, X06. Consome F02 (`listPublicEvents`, status), F03 (`purchaseTicket`, `availableSeats`, ingressos).

Arquivo: `src/features/04-partner-api.ts` (auto-carregado). Nenhuma alteração em arquivos de outras features.

## Autenticação
Hook em `/api/partner/*`: `X-Api-Key` ausente ou diferente de `PARTNER_API_KEY` → `401 {"error":"unauthorized"}`. Vale nas três rotas, antes de qualquer outra validação.

## Rotas (JSON; erros sempre `{"error":"<código>"}`)
- `GET /api/partner/events` → `200 [{id, name, startsAt (ISO 8601), priceCents, availableSeats}]` dos eventos `published` (rascunho e cancelado fora).
- `POST /api/partner/events/:id/purchases` body `{buyerEmail, cardNumber}` → `purchaseTicket({channel:'partner'})`:
  - corpo inválido (e-mail inválido, cartão que não é string de 16 dígitos) → `422 invalid_request`;
  - evento inexistente, rascunho ou cancelado → `404 event_not_available`;
  - sem vaga → `409 sold_out`;
  - sucesso → `202 {ticketId, code, status:"pending"}`.
  A ordem 401 → 422 → 404 → 409 é a do contrato; `purchaseTicket` já checa nessa ordem.
- `GET /api/partner/tickets/:id` → `200 {ticketId, code, eventId, status, checkedIn}` (qualquer canal; `status` em inglês); inexistente → `404 ticket_not_found`.

`availableSeats` vem do mesmo cálculo de F03 (pendentes da vitrine contam).
