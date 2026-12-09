# F01 — Spec: Fundação, contas e acesso

Regras: R13. Critérios: F01-AC1..AC6 (PRD), X01/X02 (consumidos por F02/F03).

## Comportamento
- `npm run up` sobe Postgres + app em `http://localhost:3000` (compose project `catraca`, espera healthcheck). Ao iniciar, o app aplica `src/schema.sql` (idempotente) e roda a seed.
- `npm run down` derruba os containers do projeto (volume preservado). `npm run gates` roda typecheck + testes num projeto compose isolado (`catraca-gates`, banco em tmpfs) e devolve o código de saída dos testes.
- Seed idempotente (`ON CONFLICT DO NOTHING`), senha `catraca123`:
  `org.a@catraca.dev` (organizador A), `org.b@catraca.dev` (organizador B), `participante@catraca.dev` (participante).
- `GET/POST /signup`: nome, e-mail válido, senha ≥ 6. E-mail guardado em minúsculas; duplicado → 422 "Já existe uma conta com este e-mail.". Sucesso cria participante, abre sessão e redireciona para `/`.
- `GET/POST /login`: falha → 401 "E-mail ou senha inválidos."; sucesso → `/org` (organizador) ou `/` (participante).
- `POST /logout`: apaga a sessão e o cookie.
- Sessão: cookie `sid` httpOnly, tabela `sessions`; `request.user` é preenchido em todo request.
- R13: qualquer URL que comece com `/org` → visitante 302 para `/login`; participante 403 "Acesso restrito".
- Layout `page()` com navegação por papel; `msg()`/`err()` para mensagens (`#msg`, `#err`).

## Fora
Cadastro de organizador, recuperação de senha, expiração de sessão.
