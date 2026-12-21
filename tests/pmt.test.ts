import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildCtx, check, refuses } from '../src/engine/rules';
import { parsePmt, parseWindows, toMinutes, type Schedule } from '../src/parse/pmt';

const html = readFileSync(join(import.meta.dirname, 'fixtures/pmt-dez-2026.html'), 'utf8');
const s: Schedule = parsePmt(html);
const person = (name: string) => s.people.find((p) => p.name === name)!;

describe('parsePmt — header', () => {
  it('reads month and year', () => {
    expect(s.month).toEqual({ name: 'Dezembro', number: 12 });
    expect(s.year).toBe(2026);
  });

  it('has 31 days with letters and computed weekdays', () => {
    expect(s.days).toHaveLength(31);
    expect(s.days.map((d) => d.d)).toEqual(Array.from({ length: 31 }, (_, i) => i + 1));
    expect(s.days[0]).toMatchObject({ d: 1, weekdayLetter: 'T', weekday: 2 }); // terça
    expect(s.days[30]).toMatchObject({ d: 31, weekdayLetter: 'Q', weekday: 4 });
  });

  it('marks holidays and weekends', () => {
    const kinds = Object.fromEntries(s.days.map((d) => [d.d, d.kind]));
    expect(kinds[1]).toBe('holiday');
    expect(kinds[8]).toBe('holiday');
    expect(kinds[25]).toBe('holiday');
    expect(s.days.filter((d) => d.kind === 'holiday').map((d) => d.d)).toEqual([1, 8, 25]);
    expect(s.days.filter((d) => d.kind === 'sat').map((d) => d.d)).toEqual([5, 12, 19, 26]);
    expect(s.days.filter((d) => d.kind === 'sun').map((d) => d.d)).toEqual([6, 13, 20, 27]);
    expect(kinds[2]).toBe('weekday');
  });
});

describe('parsePmt — people', () => {
  it('has 45 people × 31 day cells', () => {
    expect(s.people).toHaveLength(44); // 45 rows minus the author
    for (const p of s.people) expect(p.cells).toHaveLength(31);
  });

  it('parses idx, mec and name', () => {
    expect(s.people[0]).toMatchObject({ idx: 1, mec: '900038', name: 'DIANA NOGUEIRA' });
    expect(s.people.some((p) => p.name === 'ALICE ALVES')).toBe(false); // drew up the schedule
    expect(s.people.at(-1)!.idx).toBe(46); // gaps in numbering are kept
  });

  it('splits double-code cells', () => {
    const p = s.people[0];
    expect(p.cells[0]).toEqual(['Fer']);
    expect(p.cells[2]).toEqual(['M', 'T64']);
    const q = s.people[1];
    expect(q.cells[9]).toEqual(['N8', 'S6']);
    expect(q.cells[12]).toEqual(['N8', 'T59']);
  });

  it('every cell has 1–2 codes', () => {
    for (const p of s.people) for (const c of p.cells) expect(c.length === 1 || c.length === 2).toBe(true);
  });
});

describe('parsePmt — legend', () => {
  it('has the 7 shifts', () => {
    expect(s.legend.shifts.map((x) => x.code)).toEqual(['M', 'M2', 'MT22', 'N8', 'S6', 'T59', 'T64']);
    expect(s.legend.shifts.find((x) => x.code === 'N8')).toEqual({ code: 'N8', start: '00:00', end: '08:30', hours: 8.5 });
    expect(s.legend.shifts.find((x) => x.code === 'S6')).toMatchObject({ start: '21:00', end: '24:00', hours: 3 });
  });

  it('has absence codes', () => {
    expect(s.legend.absences).toContainEqual({ code: 'DC', label: 'Descanso Complementar' });
    expect(s.legend.absences).toContainEqual({ code: 'LIp', label: 'Licença Sem Vencimento / Formativas (Planeada)' });
    expect(s.legend.absences).toHaveLength(10);
  });

  it('every code used in cells is in the legend', () => {
    const known = new Set([...s.legend.shifts, ...s.legend.absences].map((x) => x.code));
    const used = new Set(s.people.flatMap((p) => p.cells.flat()));
    expect([...used].filter((c) => !known.has(c))).toEqual([]);
  });
});

describe('parsePmt — coverage target', () => {
  it('reads DISTRIBUICAO per day', () => {
    expect(s.coverageTarget.M).toEqual(Array(31).fill(10));
    expect(s.coverageTarget.T).toEqual(Array(31).fill(6));
    expect(s.coverageTarget.S).toEqual(Array(31).fill(5));
    expect(s.coverageTarget.N).toEqual(Array(31).fill(5));
  });
});

describe('parsePmt — restrictions', () => {
  it('reads Especificidades and Amamentação lines', () => {
    expect(s.restrictions.filter((r) => r.kind === 'horario')).toHaveLength(4);
    expect(s.restrictions.filter((r) => r.kind === 'amamentacao')).toHaveLength(3);
    for (const r of s.restrictions) expect(s.people.some((p) => p.mec === r.mec)).toBe(true);
  });

  it('parses weekday-only windows', () => {
    const p = s.people.find((x) => x.idx === 22)!;
    const r = s.restrictions.find((x) => x.mec === p.mec)!;
    expect(r.name).toBe(p.name);
    expect(r.text).toMatch(/^Horário Flexivel \(Parentalidade\)/);
    expect(r.windows).toEqual([
      null,
      { start: '08:00', end: '20:00' },
      { start: '08:00', end: '20:00' },
      { start: '08:00', end: '20:00' },
      { start: '08:00', end: '20:00' },
      { start: '08:00', end: '20:00' },
      null,
    ]);
  });

  it('parses windows that include the weekend', () => {
    const p = s.people.find((x) => x.idx === 34)!;
    const r = s.restrictions.find((x) => x.mec === p.mec)!;
    expect(r.windows![0]).toEqual({ start: '08:00', end: '21:30' });
    expect(r.windows![1]).toEqual({ start: '08:00', end: '15:00' });
    expect(r.windows![6]).toEqual({ start: '08:00', end: '21:30' });
  });

  it('has null windows when the line has none', () => {
    const r = s.restrictions.find((x) => x.text.startsWith('Estatuto Trabalhador Estudante'))!;
    expect(r.windows).toBeNull();
    for (const a of s.restrictions.filter((x) => x.kind === 'amamentacao')) expect(a.windows).toBeNull();
  });

  it('resolves a typo’d staff number by name', () => {
    const r = s.restrictions.find((x) => x.rawMec !== x.mec)!;
    expect(r.kind).toBe('amamentacao');
    expect(r.rawMec.endsWith(r.mec)).toBe(true);
    expect(person(r.name).mec).toBe(r.mec);
  });
});

describe('helpers', () => {
  it('parseWindows handles -feira and unknown text', () => {
    expect(parseWindows('Segunda-feira (09:00-13:00)')![1]).toEqual({ start: '09:00', end: '13:00' });
    expect(parseWindows('nada')).toBeNull();
  });

  it('toMinutes', () => {
    expect(toMinutes('08:30')).toBe(510);
    expect(toMinutes('24:00')).toBe(1440);
  });

  it('rejects non-PMT input', () => {
    expect(() => parsePmt('<html><body><p>olá</p></body></html>')).toThrow(/mês/);
  });
});

describe('cell colours and the boss', () => {
  const row = (head: string, cells: string[]) => `<tr><td>${head}</td><td></td><td></td><td></td>${cells.join('')}</tr>`;
  const td = (text: string, colour?: string) => `<td${colour ? ` style="background:${colour};"` : ''}>${text}</td>`;
  const html = `<table>
    <tr><td>Dezembro</td><td></td><td></td>${[1, 2, 3, 4, 5].map((d) => td(String(d))).join('')}</tr>
    <tr><td>2026</td><td></td><td></td>${['T', 'Q', 'Q', 'S', 'S'].map((d) => td(d)).join('')}</tr>
    ${row('000 100 CHEFE TESTE', [td('M'), td('M'), td('M'), td('M'), td('M')])}
    ${row('001 101 ANA TESTE', [td('M2', '#008000'), td('M', '#80FF80'), td('M', '#9966FF'), td('DC', '#FF8080'), td('T59', '#FF80FF')])}
    <tr><td>Horário elaborado por CHEFE TESTE em .</td></tr></table>`;

  it('leaves out whoever drew up the schedule', () => {
    expect(parsePmt(html).people.map((p) => p.name)).toEqual(['ANA TESTE']);
  });

  it('reads vacation over the written shift, and marks days that cannot change', () => {
    const [ana] = parsePmt(html).people;
    expect(ana.cells).toEqual([['Fe'], ['M'], ['M'], ['DC'], ['T59']]);
    expect(ana.marks).toEqual([undefined, 'reabilitacao', 'gestao', 'aniversario', undefined]);
    expect(buildCtx(parsePmt(html)).people[0].units.map((u) => u.day)).toEqual([5]);
  });
});

describe('the saved "Editar PMT" page', () => {
  const cell = (day: number, code: string, title: string, style = '') =>
    `<td id="td_7_${day}_99_0" title="${title}" style="${style}"><font></font> ${code}</td>`;
  const note = 'background-image: url(nota.gif);';
  const person = (mec: string, name: string, cells: string, role = '', extra = '') =>
    `<tr><td id="tdNumMec_${mec}" title="${role}"><div id="divNumMec_${mec}">001 ${mec} ${name}</div>${extra}</td>${cells}</tr>`;
  const m = 'M (08:00 -&gt; 15:00) (7H) \n';
  const page = parsePmt(`<table>
    <tr><th>Dezembro 2026</th></tr>
    <tr><th>O.S.</th><th>30</th><th class="TableRowDarkGreyPMTCabecalho">1</th><th>2</th><th>3</th><th>4</th><th class="TableRowLightGreyPMTCabecalho">5</th></tr>
    ${person('100', 'CHEFE TESTE', cell(1, 'M', m), 'ENF. GESTOR')}
    ${person('101', 'ANA TESTE',
      cell(1, 'DC', 'DC - Descanso Complementar\n\nNão mexer', note) +
      cell(2, 'M', m + 'Não T - apoio', note) +
      cell(3, 'DC', 'DC - Descanso Complementar\nM ou F', note) +
      cell(4, 'M', m, 'background-color: rgb(128, 255, 128) !important;') +
      cell(5, 'M', m + 'consulta', note),
      '', `<div id="divEspec_101" onmouseover="javascript:sMostrarEspecifidade(&quot;Flexível&lt;br/&gt;Segunda (08:00-15:00)&quot;,&quot;tdNumMec_101&quot;);"></div>`)}
  </table>`);
  const [ana] = page.people;
  const t = (day: number) => ({ family: 'T' as const, day, parts: [{ day, code: 'T59' }] });

  it('reads month, days, people and restrictions, leaving the manager out', () => {
    expect(page.month).toEqual({ name: 'Dezembro', number: 12 });
    expect(page.days[0].kind).toBe('holiday');
    expect(page.days[4].kind).toBe('sat');
    expect(page.people.map((p) => p.name)).toEqual(['ANA TESTE']);
    expect(page.restrictions[0].windows?.[1]).toEqual({ start: '08:00', end: '15:00' });
  });

  it('reads comments and colours', () => {
    expect(ana.notes!.slice(0, 5)).toEqual(['Não mexer', 'Não T - apoio', 'M ou F', undefined, 'consulta']);
    expect(ana.marks!.slice(0, 5)).toEqual([undefined, undefined, undefined, 'reabilitacao', undefined]);
    expect(buildCtx(page).people[0].marks.slice(0, 5)).toEqual(['fixo', undefined, undefined, 'reabilitacao', undefined]);
  });

  it('lets the requester overrule her own comments, not the colours', () => {
    const c = buildCtx(page, { me: 0 });
    const me = c.people[0];
    me.families.add('T').add('N');
    expect(me.marks.slice(0, 5)).toEqual([undefined, undefined, undefined, 'reabilitacao', undefined]);
    me.windows = null;
    expect(check(c, me, [], [t(1)]).ok).toBe(true);
    expect(check(c, me, [], [t(3)]).ok).toBe(true);
    expect(me.notes[0]).toBe('Não mexer');
  });

  it('applies what the comments forbid', () => {
    const me = buildCtx(page).people[0];
    me.families.add('T').add('N');
    expect(check(buildCtx(page), me, [], [t(2)])).toMatchObject({ ok: false, why: 'nota' });
    expect(check(buildCtx(page), me, [], [t(3)])).toMatchObject({ ok: false, why: 'nota' });
    expect(refuses('Não T ou N', { family: 'N', day: 1, parts: [] }, 1)).toBe(true);
    expect(refuses('Não mexer', t(1), 1)).toBe(false);
    expect(refuses('Férias não em', t(1), 1)).toBe(false);
    expect(refuses('consulta', t(5), 5)).toBe(false);
  });
});
