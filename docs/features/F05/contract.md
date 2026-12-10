# F05 — Contrato de avaliação

| Item | Critério | Como verificar |
|------|----------|----------------|
| C1 | F05-AC1 (R10) | Na gestão: confirmado → `Entrada liberada`; `ZZZZZZZZ` → `Ingresso inválido para este evento`; pendente/recusado → `Ingresso não confirmado`; código de ingresso de evento cancelado → `Evento cancelado` (status cancelado setado via SQL ou por F06). |
| C2 | F05-AC2 | Após `Entrada liberada`, `checked_in = true` no banco/API e o mesmo código → `Ingresso já utilizado`. |
| C3 | Ordem R10 | Ingresso pendente em evento cancelado → `Evento cancelado` (2 antes de 3); ingresso usado em evento cancelado → `Evento cancelado` (2 antes de 4). |
| C4 | X07 (F05←F02) | O formulário está na página de gestão; código válido de outro evento → `Ingresso inválido para este evento`; organizador B no POST de check-in do evento de A → 404. |
| C5 | X08 (F05←F03) | Ingresso comprado (vitrine ou `purchaseTicket` canal partner) pendente → `Ingresso não confirmado`; após confirmar → `Entrada liberada`. |
| C6 | Testes | `npm run gates` passa; `test/f05-checkin.test.ts` cobre C1–C5. |
