import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parsePmt } from '../src/parse/pmt';
import type { Schedule } from '../src/parse/types';
import { normalise, unitsOf } from '../src/engine/model';
import { buildCtx, check } from '../src/engine/rules';
import { checkProposal, search } from '../src/engine/search';
import { message, prettyName, shortName } from '../src/engine/text';

const real = parsePmt(readFileSync(join(import.meta.dirname, 'fixtures/pmt-dez-2026.html'), 'utf8'));
const ctx = buildCtx(real);
const idx = (name: string) => real.people.findIndex((p) => p.name === name);

/** Tiny hand-made schedule: 7 days starting on a Monday, no holidays. */
function mini(rows: Record<string, string[]>, restrictions: Schedule['restrictions'] = []): Schedule {
  const people = Object.entries(rows).map(([name, cells], i) => ({
    idx: i, mec: String(1000 + i), name, cells: cells.map((c) => (c ? c.split(' ') : [])),
  }));
  const n = people[0].cells.length;
  return {
    month: { name: 'Teste', number: 1 },
    year: 2027,
    days: Array.from({ length: n }, (_, i) => ({ d: i + 1, weekdayLetter: '', weekday: (i + 1) % 7, kind: 'weekday' as const })),
    legend: { shifts: [], absences: [] },
    people,
    restrictions,
    coverageTarget: { M: [], T: [], S: [], N: [] },
  };
}

describe('units', () => {
  it('pairs S6 with the next day N8 as one night, and skips nights crossing the month', () => {
    const u = unitsOf([['N8'], ['S6'], ['N8'], ['M', 'T64'], ['MT22'], ['S6']]);
    expect(u.map((x) => `${x.family}@${x.day}`)).toEqual(['N@2', 'M@4', 'T@4', 'MT@4']);
  });

  it('offers morning, afternoon and whole day for a misto day, and never MT22', () => {
    const u = unitsOf([['M', 'T64'], ['MT22']]);
    expect(u.map((x) => x.family)).toEqual(['M', 'T', 'MT']);
  });

  it('turns a lone T64 into T59 and a joined T into T64', () => {
    expect(normalise([['T64'], ['T59', 'M']])).toEqual([['T59'], ['M', 'T64']]);
  });
});

describe('rules', () => {
  const s = mini({
    A: ['M', 'T59', 'DC', 'M', 'DS', 'M', 'DC'],
    B: ['DC', 'M', 'M', 'DC', 'T59', 'Fe', 'S6'],
    F: ['M', 'M', 'DC', 'M', 'M', 'DC', 'DC'],
    N: ['S6', 'N8', 'DS', 'S6', 'N8', 'DC', 'DC'],
  }, [{ mec: '1002', rawMec: '1002', name: 'F', kind: 'horario', text: '', windows: [null, { start: '08:00', end: '20:00' }, { start: '08:00', end: '20:00' }, { start: '08:00', end: '20:00' }, { start: '08:00', end: '20:00' }, { start: '08:00', end: '20:00' }, null] }]);
  const c = buildCtx(s);
  const [A, B, F, N] = c.people;
  const mOf = (p: typeof A, d: number) => p.units.find((u) => u.family === 'M' && u.day === d)!;

  it('nobody works on holidays/leave codes like Fe', () => {
    expect(check(c, B, [], [mOf(A, 6)]).ok).toBe(false);
  });

  it('nobody gets a shift family they never do (no nights for day-only people)', () => {
    const night = N.units.find((u) => u.family === 'N')!;
    expect(check(c, A, [], [night])).toMatchObject({ ok: false, why: 'familia' });
  });

  it('respects weekday-only windows (no Saturday/Sunday for F)', () => {
    const sun = { family: 'M' as const, day: 7, parts: [{ day: 7, code: 'M' }] };
    expect(check(c, F, [], [sun])).toMatchObject({ ok: false, why: 'horario' });
  });

  it('flags a new misto and short rest as relaxations, not errors', () => {
    const v = check(c, A, [], [mOf(B, 2)]); // A has T59 on day 2 → M + T64
    expect(v).toMatchObject({ ok: true, relax: ['misto'] });
    const t5 = B.units.find((u) => u.family === 'T' && u.day === 5)!;
    expect(check(c, A, [], [t5]).ok).toBe(true); // day 5 DS → T, next day M: 10h30 rest is fine
  });

  it('flags M followed by a night the same day as short rest', () => {
    const s2 = mini({ X: ['M', 'DC'], Y: ['S6', 'N8'] });
    const c2 = buildCtx(s2);
    c2.people[0].families.add('N');
    const v = check(c2, c2.people[0], [], [c2.people[1].units[0]]);
    expect(v).toMatchObject({ ok: true, relax: ['descanso'] });
  });
});

describe('search on the real (anonymised) December', () => {
  const me = idx('NOÉMIA VALENTE'); // day-only nurse, M and T59
  const m17 = ctx.people[me].units.find((u) => u.family === 'M' && u.day === 17)!;

  it('finds direct swaps for an M, all valid for both people', () => {
    const r = search(ctx, { kind: 'largar', me, unit: m17 }, { budgetMs: 3000 });
    expect(r.direta.length).toBeGreaterThan(0);
    for (const p of r.direta) {
      expect(p.moves).toHaveLength(2);
      const give = p.moves.find((m) => m.from === me)!;
      expect(give.unit.day).toBe(17);
    }
    expect(r.dever.length).toBeGreaterThan(0);
  });

  it('finds chains of 3+ people where everyone keeps the same number of shifts', () => {
    const r = search(ctx, { kind: 'largar', me, unit: m17 }, { budgetMs: 3000 });
    expect(r.indireta.length).toBeGreaterThan(0);
    for (const p of r.indireta) {
      expect(p.size).toBeGreaterThanOrEqual(3);
      const people = new Set(p.moves.flatMap((m) => [m.from, m.to]));
      for (const who of people) {
        expect(p.moves.filter((m) => m.from === who).length).toBe(p.moves.filter((m) => m.to === who).length);
      }
    }
  });

  it('never offers a swap that bends a rule (new misto or short rest) for anyone', () => {
    const r = search(ctx, { kind: 'largar', me, unit: m17 }, { budgetMs: 2000 });
    for (const p of [...r.direta, ...r.indireta, ...r.dever]) {
      const people = new Set(p.moves.flatMap((m) => [m.from, m.to]));
      for (const i of people) {
        const v = check(ctx, ctx.people[i], p.moves.filter((m) => m.from === i).map((m) => m.unit), p.moves.filter((m) => m.to === i).map((m) => m.unit));
        expect(v).toMatchObject({ ok: true, relax: [] });
      }
    }
  });

  it('only keeps proposals with the chosen colleagues', () => {
    const all = search(ctx, { kind: 'largar', me, unit: m17 }, { budgetMs: 1000 });
    const pick = all.direta[0].moves.find((m) => m.to !== me)!.to;
    const r = search(ctx, { kind: 'largar', me, unit: m17, with: new Set([pick]) }, { budgetMs: 1000 });
    expect(r.direta.length).toBeGreaterThan(0);
    for (const p of [...r.direta, ...r.indireta, ...r.dever]) expect(p.moves.some((m) => m.from === pick || m.to === pick)).toBe(true);
  });

  it('respects "dias que aceito"', () => {
    const r = search(ctx, { kind: 'largar', me, unit: m17, days: new Set([13, 15]) }, { budgetMs: 500 });
    for (const p of r.direta) expect([13, 15]).toContain(p.moves.find((m) => m.to === me)!.unit.day);
  });

  it('"Quero": wanting the M of day 12 (she has T59) finds a same-day swap', () => {
    expect(real.people[me].cells[11]).toEqual(['T59']);
    const r = search(ctx, { kind: 'quero', me, day: 12, family: 'M' }, { budgetMs: 1500 });
    const all = [...r.direta, ...r.indireta, ...r.dever];
    expect(all.length).toBeGreaterThan(0);
    for (const p of all) {
      const got = p.moves.find((m) => m.to === me)!;
      expect(got.unit).toMatchObject({ family: 'M', day: 12 });
    }
    expect(r.direta.some((p) => p.moves.find((m) => m.from === me)!.unit.day === 12)).toBe(true);
  });

  it('writes a readable PT-PT message', () => {
    const r = search(ctx, { kind: 'largar', me, unit: m17 }, { budgetMs: 200 });
    expect(message(real, r.direta[0], me)).toMatch(/^Olá \S+! Preciso de uma troca tua\. Consegues fazer-me a M de qui 17 e eu faço a tua M de \S+ \d+\? Obrigada!$/);
    expect(message(real, r.dever[0], me)).toMatch(/^Olá \S+! Preciso de um favor teu\. Consegues fazer-me a M de qui 17\? Obrigada!$/);
    expect(message(real, r.indireta[0], me)).toMatch(/^Olá! Preciso de uma troca e só dá se for entre nós 3:\n• M de qui 17: Eu → /);
  });

  it('writes the "Quero" message around the shift she wants', () => {
    const r = search(ctx, { kind: 'quero', me, day: 12, family: 'M' }, { budgetMs: 200 });
    const same = r.direta.find((p) => p.moves.every((m) => m.unit.day === 12))!;
    expect(message(real, same, me, 'give')).toMatch(/^Olá \S+! Preciso de uma troca tua\. Consegues dar-me a tua M de sáb 12 e eu faço-te a minha T nesse dia\? Obrigada!$/);
    const fav = r.dever[0];
    if (fav) expect(message(real, fav, me, 'give')).toMatch(/^Olá \S+! Se te der jeito, posso fazer a tua M de sáb 12\. Queres\? Obrigada!$/);
  });
});

describe('names', () => {
  it('formats names', () => {
    expect(prettyName('ANA CATARINA DA SILVA')).toBe('Ana Catarina da Silva');
    expect(shortName('ANA CATARINA DA SILVA')).toBe('Ana Silva');
  });
});

describe('weekend and holiday preference', () => {
  const me = idx('NOÉMIA VALENTE');
  const rest = (d: number) => real.days[d - 1].kind !== 'weekday';

  it('dropping a Saturday shift lists weekend/holiday exchanges before weekdays, in every tab', () => {
    const unit = ctx.people[me].units.find((u) => real.days[u.day - 1].kind === 'sat')!;
    const r = search(ctx, { kind: 'largar', me, unit }, { budgetMs: 1500 });
    for (const list of [r.direta, r.indireta]) {
      const flags = list.filter((p) => p.kind !== 'favor').map((p) => rest(p.moves.find((m) => m.to === me)!.unit.day) && p.moves.find((m) => m.to === me)!.unit.day !== unit.day);
      const firstWeekday = flags.indexOf(false);
      if (firstWeekday >= 0) expect(flags.slice(firstWeekday)).not.toContain(true);
    }
    expect(r.direta[0].similar).toBe(true);
  });

  it('weekday requests list chains where everyone swaps weekday for weekday first', () => {
    const unit = ctx.people[me].units.find((u) => u.family === 'M' && u.day === 17)!;
    const r = search(ctx, { kind: 'largar', me, unit }, { budgetMs: 1500 });
    for (const list of [r.direta, r.indireta]) {
      const flags = list.map((p) => p.similar);
      const firstMixed = flags.indexOf(false);
      if (firstMixed >= 0) expect(flags.slice(firstMixed)).not.toContain(true);
      // "Similar" means every person gets a weekday back for a weekday.
      for (const p of list.filter((x) => x.similar)) {
        for (const give of p.moves) expect(rest(p.moves.find((m) => m.to === give.from)!.unit.day)).toBe(rest(give.unit.day));
      }
    }
    expect(r.indireta[0].similar).toBe(true);
  });

  it('"não quero trabalhar nesse dia" drops swaps that give her another shift that day', () => {
    const unit = ctx.people[me].units.find((u) => u.family === 'M' && u.day === 17)!;
    const has = (dayOff: boolean) => search(ctx, { kind: 'largar', me, unit, dayOff }, { budgetMs: 300 }).direta
      .some((p) => p.moves.some((m) => m.to === me && m.unit.parts.some((x) => x.day === 17)));
    expect(has(false)).toBe(true);
    expect(has(true)).toBe(false);
  });
});

describe('past days', () => {
  const me = idx('NOÉMIA VALENTE');

  it('drops every shift before today, for everyone', () => {
    const c = buildCtx(real, { today: new Date(2026, 11, 14, 18) });
    expect(c.firstDay).toBe(14);
    expect(c.people.flatMap((p) => p.units).every((u) => u.day >= 14)).toBe(true);
    const unit = c.people[me].units.find((u) => u.family === 'M' && u.day === 17)!;
    const r = search(c, { kind: 'largar', me, unit }, { budgetMs: 300 });
    for (const p of [...r.direta, ...r.indireta, ...r.dever]) for (const m of p.moves) expect(m.unit.day).toBeGreaterThanOrEqual(14);
  });

  it('drops shifts that started or start within the hour', () => {
    const m14 = (c: ReturnType<typeof buildCtx>) => c.people.some((p) => p.units.some((u) => u.family === 'M' && u.day === 14));
    expect(m14(buildCtx(real, { today: new Date(2026, 11, 14, 6, 59) }))).toBe(true);
    expect(m14(buildCtx(real, { today: new Date(2026, 11, 14, 7, 30) }))).toBe(false);
    const late = buildCtx(real, { today: new Date(2026, 11, 14, 7, 30) });
    expect(late.people.some((p) => p.units.some((u) => u.family === 'T' && u.day === 14))).toBe(true);
  });

  it('keeps the whole month before it starts and nothing after it ends', () => {
    expect(buildCtx(real, { today: new Date(2026, 10, 3) }).firstDay).toBe(1);
    expect(buildCtx(real, { today: new Date(2027, 0, 1) }).firstDay).toBe(real.days.length + 1);
  });
});

describe('my preferences', () => {
  const s = mini({
    A: ['M', 'DC', 'S6', 'N8', 'DC', 'DC'],
    B: ['T59', 'S6', 'N8', 'M', 'DC', 'DC'],
  });
  const run = (doubles: boolean, nights: boolean) => {
    const c = buildCtx(s, { me: 0, prefs: { doubles, nights } });
    c.people[0].families.add('T').add('MT');
    const [A, B] = c.people;
    const get = (family: string, day: number) => check(c, A, [], [B.units.find((u) => u.family === family && u.day === day)!]);
    return { mt: get('T', 1), night: get('N', 2) };
  };

  it('blocks new double shifts and back-to-back nights unless accepted', () => {
    const no = run(false, false);
    expect(no.mt).toMatchObject({ ok: false, why: 'duplo' });
    expect(no.night.ok).toBe(false);
    expect(run(false, true).mt.ok).toBe(false);
  });

  it('an accepted double is not flagged as a concession', () => {
    expect(run(true, false).mt).toMatchObject({ ok: true, relax: [] });
  });

  it('back-to-back nights depend only on their own checkbox', () => {
    const night = buildCtx(s).people[1].units.find((u) => u.family === 'N')!;
    const take = (nights: boolean) => {
      const c = buildCtx(s, { me: 0, prefs: { doubles: false, nights } });
      return check(c, c.people[0], [], [night]);
    };
    // B's night of day 2 runs straight into A's night of day 3.
    expect(take(false)).toMatchObject({ ok: false, why: 'noites' });
    expect(take(true).ok).toBe(true);
  });
});

describe('quero another shift on a day she already works', () => {
  const s = mini({
    A: ['M', 'DC', 'T59', 'DC', 'DC', 'DC', 'DC'],
    B: ['T59', 'M', 'DC', 'T59', 'DC', 'DC', 'DC'],
    C: ['T59', 'DC', 'DC', 'M', 'DC', 'DC', 'DC'],
  });

  it('"Quero T" on her M day offers both keeping M+T and swapping the M for the T', () => {
    for (const doubles of [false, true]) {
      const c = buildCtx(s, { me: 0, prefs: { doubles, nights: false } });
      const r = search(c, { kind: 'quero', me: 0, day: 1, family: 'T' });
      const gives = (p: (typeof r.direta)[number]) => p.moves.find((m) => m.from === 0)?.unit;
      // Ficar a dever: she does a colleague's T on top of her M.
      expect(r.dever.length).toBeGreaterThan(0);
      expect(checkProposal(c, r.dever[0], 0)).toMatchObject({ ok: true, relax: [] });
      // Direta: her T of day 3 for their T of day 1 (joined), or her M for their T (swap).
      expect(r.direta.some((p) => gives(p)?.family === 'T')).toBe(true);
      expect(r.direta.some((p) => gives(p)?.family === 'M' && gives(p)?.day === 1)).toBe(true);
    }
  });

  it('elsewhere the double-shift preference still applies', () => {
    const c = buildCtx(s, { me: 0, prefs: { doubles: false, nights: false } });
    const r = search(c, { kind: 'largar', me: 0, unit: c.people[0].units.find((u) => u.day === 3)! });
    expect(r.direta.every((p) => p.moves.find((m) => m.to === 0)!.unit.day !== 1)).toBe(true);
  });
});
