# F08 — Spec: Fluxo do avaliador ponta a ponta

Regras: R01–R13 integradas. Critérios: F08-AC1, F08-AC2, X13–X18. Consome F04–F07 na `main` (e F01–F03).

`npm run e2e` (`scripts/e2e.mjs`, Node puro, sem dependências) roda contra o produto já no ar (`WEB`/`API` = `http://localhost:${CATRACA_PORT:-3000}`, `KEY` = `catraca-partner-key-123` por padrão; sobrescrevíveis por env). Executa os passos 2–16 do Fluxo do avaliador com o gateway em escala real (1), usando HTTP (fetch com cookies) para a interface e a API:

- 2–4: E1 rascunho fora da vitrine/API; data de ontem rejeitada; publicar → `availableSeats` 2, `priceCents` 10000.
- 5: participante novo compra E1 na vitrine com `…0001`; pendente e depois confirmado em ≤ 5 s em "Meus ingressos" (C1).
- 6–8: compra API `…0004` (T2) → 202 pending, vagas 0; antes de 30 s, `…0001` → 409 sold_out e vitrine "Ingressos esgotados"; após 45 s T2 `declined`, vagas 1; T3 `…0001` confirmado em ≤ 5 s.
- 9: reduzir lotação para 1 rejeitado; preço R$150 e lotação 3 aceitos; T4 confirmado; painel 3/0/0/0/R$ 350,00/0.
- 10: check-in C1 → liberada, de novo → já utilizado, C2 → não confirmado, `ZZZZZZZZ` → inválido; painel Check-ins 1.
- 11: org B não vê E1 (lista e URL); cria/publica E2, compra pela API (C3); participante da seed e visitante não veem E1; A: C3 no check-in de E1 → inválido.
- 12–14: E3, T5 `…0003`, T6 `…0001` confirmado, cancelar antes de 30 s; E3 fora da vitrine/API, compra → 404 event_not_available; ≤ 10 s T6 refunded, T5 cancelled; sem edição; após 45 s T5 cancelled; check-in C6 → Evento cancelado; painel 0/0/0/0/R$ 0,00/1.
- 15: E4 e E5 (lotação 5): 30 POSTs simultâneos cada → exatamente 5×202 e 25×409; ≤ 10 s painel Confirmados 5, Vagas 0.
- 16: 401 nas 3 rotas sem chave e com chave errada; `cardNumber "123"` → 422 invalid_request; ticket inexistente → 404 ticket_not_found.

Cada verificação imprime `ok`/`FALHOU` com o passo; termina com código ≠ 0 se algo falhar. Passos que esperam o gateway correm em paralelo quando possível (≈ 2 min no total).
