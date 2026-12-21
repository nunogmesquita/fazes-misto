# Fazes misto?

Encontra com quem trocar um turno, a partir da escala mensal exportada do PMT (a página «Editar PMT» guardada, ou o relatório `PMTReport.xls`).

1. Carrega a escala do mês (fica só no teu aparelho — nada é enviado para lado nenhum). O ecrã inicial mostra os passos, com ou sem comentários. Sem comentários: «Horário Realizado» → Exportar. Para ter os comentários: no Chrome, abre «Editar PMT», guarda com ⌘S / Ctrl+S como «Página Web, completa» e carrega `Editar PMT_files/PMTLinhas_N.html`.
2. Escolhe o teu nome.
3. Toca num dia: **Largar** um turno teu, ou **Quero** um turno nesse dia. Se já tens outro turno nesse dia (ex.: M e queres T), aparecem as duas hipóteses: ficar com os dois (MT, mesmo com «Posso fazer turnos duplos» desligada, porque foste tu a pedir) ou dar a M pela T.
4. Escolhe o modo:
   - **Direta** — troca com uma colega, mesmo tipo de turno (ou turnos diferentes no mesmo dia).
   - **Indireta** — troca em cadeia de 3 a 5 pessoas; toda a gente fica com o mesmo número de turnos.
   - **Ficar a dever** — uma colega faz o teu turno (ou tu o dela) sem troca.
5. Copia a mensagem e envia. Se a colega disser que não, fecha a tentativa (só essa, ou todas com essa colega); fica guardado no aparelho e podes mostrar de novo.

Filtros do dia: **Dias que aceito em troca** (com «Todos» para depois tirares os que não podes), **Trocar com…** (uma ou mais colegas) e, ao largar, **Não quero trabalhar nesse dia** (sem trocas que te deixem outro turno nesse dia).

Duas opções definem o que tu aceitas (começam desligadas e ficam guardadas no aparelho):

- **Posso fazer turnos duplos** (MT ou MN) — ligada, contam como trocas normais; desligada, nunca te é proposto um turno duplo novo (trocar um dia MT inteiro por outro continua a ser possível).
- **Aceito noites seguidas** — desligada, nenhuma troca te cria uma noite nova a começar no dia em que a anterior acaba.

## Regras usadas

- Só se trocam turnos que ainda não começaram, com pelo menos 1 hora de antecedência — os teus e os de colegas.
- Quem chefia fica de fora: «ENF. GESTOR» na página, ou «Horário elaborado por …» no relatório.
- Uma noite é S6 (21–24) + N8 do dia seguinte (00–08:30) e troca-se sempre inteira.
- M e M2 contam como manhã; T59 como tarde; M T64 é um misto e pode largar-se a manhã, a tarde ou o dia todo. MT22 não se troca.
- Ninguém trabalha em férias, baixa, licenças, exames ou comissão de serviço (Fe, Ap, LPp, LIp, Ex, VEx, CGS). Feriado, DC e DS contam como folga.
- Ninguém recebe um tipo de turno que não faz no mês (ex.: quem não faz noites não recebe noites).
- Horários especiais da escala (ex.: só dias úteis 08–20) são respeitados.
- Pelo menos 10h30 de descanso entre turnos e nenhum misto novo, para toda a gente (salvo os turnos duplos que tu aceitares).
- Primeiro aparecem as trocas em que todos trocam igual por igual: fim de semana/feriado por fim de semana/feriado, dia útil por dia útil.

### Cores das células

| Cor | Significado |
|---|---|
| `#008000` | Férias, mesmo que tenha um turno escrito |
| `#80FF80` | Reabilitação — não se troca |
| `#9966FF` | Gestão — não se troca |
| `#CC6600` | Não se troca |
| `#FF8080` | Aniversário — folga, não se troca |

As outras cores são ignoradas. Num dia que não se troca, nada sai nem entra. 
### Comentários

Só vêm na página «Editar PMT», não no relatório. Aparecem no dia e nas trocas que tocam nesse dia, e não vão na mensagem. Os comentários nos teus próprios dias só são mostrados: a decisão é tua (as cores continuam a valer).

| Comentário | Efeito |
|---|---|
| «Não mexer» | Nada sai nem entra nesse dia |
| «Não T», «Não T ou N» | Não recebe esses turnos nesse dia |
| «M ou F» | Nesse dia só pode receber manhã |
| Outros | Só são mostrados |

## Desenvolvimento

```bash
npm install
npm run dev      # http://localhost:5173
npm test         # parser + motor de trocas (usa uma escala anonimizada em tests/fixtures)
npm run deploy   # publica no GitHub Pages (branch gh-pages)
```

As exportações reais (`*.xls`, `PMTReport*`, `Editar PMT*`) estão no `.gitignore` — têm dados pessoais de colegas e nunca devem ir para o repositório. Para criar um novo ficheiro de teste a partir de uma escala real: `npm run anonymise`.
