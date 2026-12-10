# F03 — Spec: Compra na vitrine, vagas e gateway

Regras: R03, R05, R06, R07, R08, R09. Critérios: F03-AC1..AC9, X02, X03, X04. Consome F01 (sessão, `requireParticipant`), F02 (eventos, registros `showcaseExtras`/`editGuards`, auto-carregamento).

## Dados
`src/sql/030-tickets.sql`: `tickets(id 'tkt_*' pk, event_id → events, user_id → users null, buyer_email, code char(8) UNIQUE, status CHECK pending|confirmed|declined|cancelled|refunded DEFAULT 'pending', checked_in bool DEFAULT false, price_cents int, gateway_result CHECK confirmed|declined, gateway_due_at timestamptz, channel CHECK web|partner, created_at)`, índice em `(event_id, status)`.

## `src/tickets.ts`
- `gatewayPlan(card)` → `{result, minMs, maxMs}` pelo final: `0001` confirmed 2–5 s; `0002` declined 2–5 s; `0003` confirmed 30–40 s; `0004` declined 30–40 s; outro declined 2–5 s.
- `isCard(v)`: string de exatamente 16 dígitos.
- `occupiedSeats(client, eventId)`: ingressos `pending` + `confirmed`. `availableSeats(ev, occupied)`: `cancelled` → 0, senão `capacity - occupied` (mín. 0).
- `purchaseTicket({eventId, buyerEmail, userId?, cardNumber, channel})` → `{ticket}` ou `{error: 'invalid_request' | 'event_not_available' | 'sold_out'}`, nessa ordem de checagem:
  1. e-mail válido e cartão de 16 dígitos, senão `invalid_request`;
  2. em `tx`: `SELECT * FROM events WHERE id=$1 FOR UPDATE`; inexistente ou não `published` → `event_not_available`;
  3. ocupadas ≥ lotação → `sold_out`;
  4. insere `pending` com `price_cents` do evento (snapshot), `gateway_result` e `gateway_due_at = now() + atraso aleatório × GATEWAY_DELAY_SCALE` e código único (8 chars, nova tentativa em colisão).
  O lock na linha do evento serializa compras do mesmo evento (R07), nos dois canais.
- Worker: a cada 100 ms, `UPDATE tickets SET status = gateway_result WHERE status='pending' AND gateway_due_at <= now()`. Só toca `pending`: cancelado/estornado nunca muda (R11). Inicia com o app e para no `onClose`.

## Rotas (`src/features/03-purchase.ts`)
- `showcaseExtras`: vagas = 0 → "Ingressos esgotados"; senão participante vê formulário (número do cartão + Comprar) para `POST /events/:id/buy`; visitante vê link "Entre para comprar".
- `POST /events/:id/buy` (participante): `purchaseTicket(channel 'web', buyerEmail = e-mail do usuário)`. Sucesso → 302 `/me/tickets`. Erros: `invalid_request` 422 "Cartão inválido: informe 16 dígitos."; `event_not_available` 404 "Evento indisponível."; `sold_out` 409 "Ingressos esgotados".
- `GET /me/tickets` (participante): tabela com evento, status (pendente, confirmado, recusado, cancelado, estornado), código. Só ingressos do usuário.
- `editGuards` (R03): nova lotação < ocupadas → "A lotação não pode ficar abaixo das vagas ocupadas (N)." O preço novo só vale para compras seguintes (snapshot).
