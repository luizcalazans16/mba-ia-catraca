# F08 — Contrato de avaliação

Executado na `main`, a partir de clone limpo, com o produto no ar (`npm run up`).

| Item | Critério | Como verificar |
|------|----------|----------------|
| C1 | F08-AC1 | `npm run e2e` termina com código 0; cada passo 2–16 impresso como `ok`. |
| C2 | F08-AC2 (R07) | A saída do passo 15 mostra 5×202 e 25×409 para E4 e E5; o avaliador repete a rajada manualmente com o comando `seq 30 | xargs -P 30 curl …` do brief em um evento novo. |
| C3 | X13 (F08←F04) | O e2e compra, consulta e testa 401/422/404/409 pela API (passos 6–8, 16). |
| C4 | X14 (F08←F05) | Passos 10 e 14: as quatro mensagens de check-in e `Evento cancelado`. |
| C5 | X15 (F08←F06) | Passos 12–14: refunded/cancelled em ≤ 10 s, 404 event_not_available, T5 estável após 45 s. |
| C6 | X16 (F08←F07) | Painel conferido nos passos 9, 10, 14 e 15. |
| C7 | X17 (F04↔F06) | Após cancelar E3, ele some da listagem da API e a compra pela API → 404 event_not_available. |
| C8 | X18 (F04↔F05/F07) | Compras da API (T3, T4, E4/E5) entram no painel; C2 (API) aparece no check-in como `Ingresso não confirmado`. |
| C9 | Leitura | O script implementa os passos como no brief (sem atalhos como SQL direto ou escala de gateway reduzida). |
