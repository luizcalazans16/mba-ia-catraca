# F07 — Spec: Painel do evento

Regras: R12, R03, R05. Critérios: F07-AC1, F07-AC2, X11, X12. Consome F02 (gestão via `manageSections`, só o dono a vê), F03 (ingressos com `price_cents` por compra, `availableSeats`).

Arquivo: `src/features/07-panel.ts` (auto-carregado).

`manageSections`: seção "Painel" com uma lista `dl` e um `dd` com id para cada número:
- `#panel-confirmed` Confirmados: status `confirmed` (inclui os com check-in);
- `#panel-pending` Pendentes: `pending`;
- `#panel-checkins` Check-ins: `checked_in = true` entre os `confirmed`;
- `#panel-available` Vagas disponíveis: `availableSeats` de F03 (0 se cancelado);
- `#panel-revenue` Receita: soma de `price_cents` dos `confirmed`, formatada `R$ 350,00` (preço vigente em cada compra);
- `#panel-refunded` Estornados: `refunded`.
Recusados e cancelados não entram em nenhum número. Uma consulta agregada por evento.
