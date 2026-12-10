# F06 — Contrato de avaliação

| Item | Critério | Como verificar |
|------|----------|----------------|
| C1 | F06-AC1 (R11) | Cancelar evento publicado → some de `GET /`; compra pela vitrine → 404 e nenhum ingresso novo. |
| C2 | F06-AC2 (R11) | Gestão do cancelado sem formulário de edição nem Publicar; POST de edição/publicação → 409; novo POST de cancelar → 409. |
| C3 | F06-AC3 (R11) | Com 1 confirmado e 1 pendente, após cancelar (≤ 10 s) os status são `refunded` e `cancelled`. |
| C4 | F06-AC4 (R11) | Pendente com final `0003` (escala 1: ~30–40 s) cancelado continua `cancelled` 45 s depois da compra. |
| C5 | F06-AC5 (R05) | `availableSeats` do cancelado = 0. |
| C6 | X09 (F06←F02) | Vitrine de F02 não lista o cancelado; edição de F02 rejeita. |
| C7 | X10 (F06←F03) | O worker de F03 não altera ingressos `cancelled`/`refunded` (C4 + teste em escala reduzida). |
| C8 | Isolamento | Organizador B no POST de cancelar do evento de A → 404, evento intacto. |
| C9 | Testes | `npm run gates` passa; `test/f06-cancel.test.ts` cobre C1–C8. |
