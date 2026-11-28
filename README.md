# Fazes misto?

Encontra com quem trocar um turno, a partir da escala mensal exportada do PMT (`PMTReport.xls`).

1. Carrega a escala do mês (fica só no teu aparelho — nada é enviado para lado nenhum).
2. Escolhe o teu nome.
3. Toca num dia: **Largar** um turno teu, ou **Quero** um turno nesse dia.
4. Escolhe o modo:
   - **Direta** — troca com uma colega, mesmo tipo de turno (ou turnos diferentes no mesmo dia).
   - **Indireta** — troca em cadeia de 3 a 5 pessoas; toda a gente fica com o mesmo número de turnos.
   - **Hardcore** — aceita mistos (M+T), noite colada a manhã, descanso curto, ou fazer o turno sem troca.
5. Copia a mensagem e envia.

## Regras usadas

- Uma noite é S6 (21–24) + N8 do dia seguinte (00–08:30) e troca-se sempre inteira.
- M e M2 contam como manhã; T59 como tarde; M T64 é um misto e pode largar-se a manhã, a tarde ou o dia todo. MT22 não se troca.
- Ninguém trabalha em férias, baixa, licenças, exames ou comissão de serviço (Fe, Ap, LPp, LIp, Ex, VEx, CGS). Feriado, DC e DS contam como folga.
- Ninguém recebe um tipo de turno que não faz no mês (ex.: quem não faz noites não recebe noites).
- Horários especiais da escala (ex.: só dias úteis 08–20) são respeitados.
- Fora do Hardcore: pelo menos 10h30 de descanso entre turnos e nenhum misto novo.

## Desenvolvimento

```bash
npm install
npm run dev      # http://localhost:5173
npm test         # parser + motor de trocas (usa uma escala anonimizada em tests/fixtures)
npm run deploy   # publica no GitHub Pages (branch gh-pages)
```

As exportações reais (`*.xls`, `PMTReport*`) estão no `.gitignore` — têm dados pessoais de colegas e nunca devem ir para o repositório. Para criar um novo ficheiro de teste a partir de uma escala real: `npm run anonymise`.
