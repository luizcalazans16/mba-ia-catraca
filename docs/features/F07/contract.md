# F07 — Contrato de avaliação

| Item | Critério | Como verificar |
|------|----------|----------------|
| C1 | F07-AC1 (R12) | Os seis números presentes na gestão com os ids da spec e valores batendo com os ingressos (consulta SQL de conferência). |
| C2 | F07-AC2 (R12, R03) | 2 compras confirmadas a R$100, preço → R$150, mais 1 confirmada → Receita `R$ 350,00`. |
| C3 | X11 (F07←F02) | Painel só na gestão do dono; organizador B → 404 sem números. |
| C4 | X12 (F07←F03) | Pendente conta em Pendentes e reduz Vagas; recusado não conta em nada e devolve a vaga; check-in conta em Check-ins e continua em Confirmados; estornado conta só em Estornados. |
| C5 | Testes | `npm run gates` passa; `test/f07-panel.test.ts` cobre C1–C4. |
