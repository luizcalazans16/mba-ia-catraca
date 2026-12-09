# F01 — Contrato de avaliação

O avaliador verifica cada item de forma independente e registra veredito (PASS/FAIL) com evidência (comando + saída).

| Item | Critério | Como verificar |
|------|----------|----------------|
| C1 | F01-AC1 | Em clone limpo: `npm install && npm run up`; `curl -s -o /dev/null -w '%{http_code}' localhost:3000/` = 200. |
| C2 | F01-AC2 | `npm run down`; curl na porta 3000 falha; `docker ps` sem containers `catraca-*`; `npm run up` de novo sobe (seed roda de novo sem erro, ver `docker compose logs app`). |
| C3 | F01-AC3 | `npm run gates` termina com código 0 e lista os testes passando. |
| C4 | F01-AC4 | Via curl com cookie jar: POST `/signup` → 302 + `sid`; POST `/logout`; POST `/login` → 302; novo POST `/signup` com o mesmo e-mail → 422 com "Já existe uma conta". |
| C5 | F01-AC5 / R13 | `GET /org` sem cookie → 302 `/login`; com sessão de participante, `GET /org` e `GET /org/events/qualquer` → 403 sem conteúdo de organizador. |
| C6 | F01-AC6 | Login com as três credenciais da seed (`catraca123`) → 302 (organizadores para `/org`). Senha errada → 401. |
| C7 | Teste automatizado | `test/f01-auth.test.ts` cobre C4–C6. |
