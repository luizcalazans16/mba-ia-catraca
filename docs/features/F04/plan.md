# F04 — Plano

1. `src/features/04-partner-api.ts`: hook de chave, três rotas, mapeamento de erros de `purchaseTicket` para HTTP.
2. `test/f04-partner-api.test.ts`: AC1–AC5, X05, X06 (incluindo rajada de 30 `inject` simultâneos em 2 eventos novos de lotação 5 → 5×202 e 25×409, e uma compra pela vitrine contando em `availableSeats`).

Decisão: nenhum estado próprio — a API é uma casca HTTP sobre `purchaseTicket`, então lotação e gateway são idênticos aos da vitrine.
