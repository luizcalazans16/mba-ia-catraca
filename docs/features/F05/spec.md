# F05 — Spec: Check-in

Regras: R10. Critérios: F05-AC1, F05-AC2, X07, X08. Consome F02 (página de gestão via `manageSections`, `findOwnedEvent`), F03 (ingressos).

Arquivo: `src/features/05-checkin.ts` (auto-carregado).

- `manageSections`: seção "Check-in" com formulário `POST /org/events/:id/checkin` (campo `code`).
- `POST /org/events/:id/checkin` (guarda de organizador de F01; evento de outro organizador → 404 sem dados): busca o ingresso pelo código (sem diferenciar maiúsculas) **dentro deste evento** e responde 200 com a página de check-in mostrando em `#msg` exatamente uma mensagem, na ordem de R10:
  1. código inexistente ou de outro evento → `Ingresso inválido para este evento`;
  2. evento `cancelled` → `Evento cancelado`;
  3. status ≠ `confirmed` → `Ingresso não confirmado`;
  4. já usado → `Ingresso já utilizado`;
  5. senão marca `checked_in = true` → `Entrada liberada`.
  A marcação é atômica (`UPDATE ... WHERE checked_in = false RETURNING`): duas leituras simultâneas do mesmo código liberam uma só entrada.
- A página de resposta mantém o formulário e um link para a gestão do evento.
