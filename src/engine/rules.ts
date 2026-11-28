import type { Schedule, WeekWindows } from '../parse/types';
import { toMinutes } from '../parse/pmt';
import {
  type Family, type ShiftTimes, type Unit,
  M_CODES, OFF_CODES, T_CODES, LOCKED_CODES,
  familiesWorked, intervals, normalise, putIn, shiftTimes, takeOut, unitsOf,
} from './model';

/** Minimum rest between shifts outside Hardcore: T59 → M next morning (10h30) is the shortest the ward uses. */
export const MIN_REST = 630;

export type Relax = 'misto' | 'descanso';

export interface PersonCtx {
  idx: number;
  name: string;
  cells: string[][];
  units: Unit[];
  families: Set<Family>;
  windows: WeekWindows | null;
  base: { mistos: number; shortGaps: number };
}

export interface Ctx {
  schedule: Schedule;
  times: ShiftTimes;
  people: PersonCtx[];
  /** JS weekday per day (index = day - 1). */
  weekdays: number[];
}

const isBlocking = (c: string) =>
  !OFF_CODES.has(c) && !M_CODES.has(c) && !T_CODES.has(c) && !LOCKED_CODES.has(c) && c !== 'S6' && c !== 'N8';

function stats(cells: string[][], times: ShiftTimes) {
  const mistos = cells.filter((c) => c.some((x) => M_CODES.has(x)) && c.some((x) => T_CODES.has(x))).length;
  const iv = intervals(cells, times);
  let shortGaps = 0;
  let overlap = false;
  let blockEnd = -Infinity;
  for (const i of iv) {
    if (i.start < blockEnd) { overlap = true; blockEnd = Math.max(blockEnd, i.end); continue; }
    const gap = i.start - blockEnd;
    if (gap > 0 && gap < MIN_REST) shortGaps++;
    blockEnd = i.end;
  }
  return { mistos, shortGaps, overlap };
}

export function buildCtx(schedule: Schedule): Ctx {
  const times = shiftTimes(schedule);
  const people = schedule.people.map((p, i): PersonCtx => {
    const r = schedule.restrictions.find((x) => x.mec === p.mec && x.windows);
    const s = stats(p.cells, times);
    return {
      idx: i,
      name: p.name,
      cells: p.cells,
      units: unitsOf(p.cells),
      families: familiesWorked(p.cells),
      windows: r?.windows ?? null,
      base: { mistos: s.mistos, shortGaps: s.shortGaps },
    };
  });
  return { schedule, times, people, weekdays: schedule.days.map((d) => d.weekday) };
}

export type Verdict = { ok: false; why: string } | { ok: true; relax: Relax[]; cells: string[][] };

/** Is this person's month still valid after handing over `outs` and taking `ins`? */
export function check(ctx: Ctx, p: PersonCtx, outs: Unit[], ins: Unit[]): Verdict {
  let cells = p.cells;
  for (const u of outs) cells = takeOut(cells, u);
  for (const u of ins) {
    if (!p.families.has(u.family)) return { ok: false, why: 'familia' };
    for (const part of u.parts) {
      const cell = cells[part.day - 1];
      if (!cell || cell.some(isBlocking)) return { ok: false, why: 'ausente' };
      if (cell.some((c) => LOCKED_CODES.has(c))) return { ok: false, why: 'sobreposicao' };
    }
    cells = putIn(cells, u);
  }
  cells = normalise(cells);

  if (p.windows) {
    for (const u of ins) {
      for (const part of u.parts) {
        const w = p.windows[ctx.weekdays[part.day - 1]];
        if (!w) return { ok: false, why: 'horario' };
        const code = cells[part.day - 1].find((c) => c === part.code || (T_CODES.has(c) && T_CODES.has(part.code)));
        const t = code ? ctx.times.get(code) : undefined;
        if (!t || t.start < toMinutes(w.start) || t.end > toMinutes(w.end)) return { ok: false, why: 'horario' };
      }
    }
  }

  const s = stats(cells, ctx.times);
  if (s.overlap) return { ok: false, why: 'sobreposicao' };
  const relax: Relax[] = [];
  if (s.mistos > p.base.mistos) relax.push('misto');
  if (s.shortGaps > p.base.shortGaps) relax.push('descanso');
  return { ok: true, relax, cells };
}
