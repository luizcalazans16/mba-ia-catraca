# F03 — Plano

1. `src/sql/030-tickets.sql`.
2. `src/tickets.ts`: `gatewayPlan`, `isCard`, `occupiedSeats`, `availableSeats`, `purchaseTicket`, `startGatewayWorker`.
3. `src/features/03-purchase.ts`: registra `showcaseExtras`, `editGuards`, rotas de compra e "Meus ingressos", inicia o worker.
4. `test/f03-purchase.test.ts` com `GATEWAY_DELAY_SCALE=0.02`: AC1–AC8, X02–X04 e rajada de 30 `purchaseTicket` concorrentes em 5 eventos novos (lotação 5 → exatamente 5).
5. AC9: teste unitário de `gatewayPlan` para os 5 casos.

Decisão: lotação garantida por lock pessimista na linha do evento (`FOR UPDATE`) dentro da transação que conta e insere. Resposta assíncrona via colunas `gateway_result`/`gateway_due_at` + worker por polling (sobrevive a restart do app; sem timers em memória).
