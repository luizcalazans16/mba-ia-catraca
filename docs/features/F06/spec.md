# F06 — Spec: Cancelamento de evento

Regras: R11, R05. Critérios: F06-AC1..AC5, X09, X10. Consome F02 (gestão, bloqueio de edição de `cancelled` já em F02, vitrine só `published`), F03 (ingressos; worker só altera `pending`; `availableSeats` = 0 em cancelado).

Arquivo: `src/features/06-cancel.ts` (auto-carregado).

- `manageSections`: evento não cancelado → botão "Cancelar evento" (`POST /org/events/:id/cancel`, com aviso de que é irreversível); cancelado → aviso "Evento cancelado.".
- `POST /org/events/:id/cancel` (dono; outro → 404): numa `tx` com `SELECT ... FOR UPDATE` no evento: se já cancelado → 409; senão `status='cancelled'` e, na mesma transação, `confirmed → refunded` e `pending → cancelled` para os ingressos do evento. Redireciona para a gestão.
- Como a transição é imediata, o prazo de 10 s de R11 é cumprido com folga; como o worker de F03 só atualiza `pending`, uma resposta tardia do gateway não muda `cancelled`/`refunded`. Como `purchaseTicket` trava a mesma linha do evento, nenhuma compra entra depois do cancelamento.
