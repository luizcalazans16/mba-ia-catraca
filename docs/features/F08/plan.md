# F08 — Plano

1. `scripts/e2e.mjs`: cliente HTTP mínimo com cookie jar, helpers `check(step, cond, detail)`, `waitFor(fn, ms)`, extração de ids/códigos do HTML (ids estáveis das features: `#msg`, `#err`, `#event-id`, `#panel-*`, `article.event`).
2. Passos 2–16 em sequência fiel ao brief.
3. Rodar `npm run up && npm run e2e` várias vezes (rajada do passo 15 repetida) antes de avaliar.
