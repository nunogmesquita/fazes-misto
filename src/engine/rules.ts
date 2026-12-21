import type { DayMark, Schedule, WeekWindows } from '../parse/types';
import { toMinutes } from '../parse/pmt';
import {
  type Family, type ShiftTimes, type Unit,
  M_CODES, OFF_CODES, T_CODES, LOCKED_CODES,
  familiesWorked, intervals, normalise, putIn, shiftTimes, takeOut, unitStart, unitsOf,
} from './model';

/** Minimum rest between shifts: T59 → M next morning (10h30) is the shortest the ward uses. */
export const MIN_REST = 630;

export type Relax = 'misto' | 'descanso';

/** What the requester is willing to do. Only set on their own PersonCtx. */
export interface Prefs {
  /** Double shifts on one day: M+T or M+N. */
  doubles: boolean;
  /** A night starting the day the previous one ends. */
  nights: boolean;
}

export interface PersonCtx {
  idx: number;
  name: string;
  cells: string[][];
  units: Unit[];
  families: Set<Family>;
  windows: WeekWindows | null;
  base: { mistos: number; shortGaps: number; morningNights: number };
  prefs?: Prefs;
  marks: (DayMark | undefined)[];
  notes: (string | undefined)[];
  /**
   * Whether the comments bind this person ("Não mexer", "Não T", "M ou F").
   * The requester's own comments are hers to overrule, so they are only shown.
   */
  obeysNotes: boolean;
}

/** "Não mexer" in a comment: nothing leaves or enters that day. */
export const NO_TOUCH = /n[ãa]o mexer/i;

export interface Ctx {
  schedule: Schedule;
  times: ShiftTimes;
  people: PersonCtx[];
  /** JS weekday per day (index = day - 1). */
  weekdays: number[];
  /** First day (1-based) that can still change hands; earlier ones are past. */
  firstDay: number;
  /**
   * Earliest start (minutes from the start of day 1) a shift may have to change hands:
   * now plus one hour. -Infinity when no date was given.
   */
  cutoff: number;
}

/** Shifts starting sooner than this (or already started) cannot change hands. */
export const START_BUFFER = 60;

const isBlocking = (c: string) =>
  !OFF_CODES.has(c) && !M_CODES.has(c) && !T_CODES.has(c) && !LOCKED_CODES.has(c) && c !== 'S6' && c !== 'N8';

const isMisto = (c: string[]) => c.some((x) => M_CODES.has(x)) && c.some((x) => T_CODES.has(x));
const isMorningNight = (c: string[]) => c.some((x) => M_CODES.has(x)) && c.includes('S6');
const isDouble = (c: string[]) => isMisto(c) || isMorningNight(c);
const isBackToBack = (c: string[]) => c.includes('N8') && c.includes('S6');

/** Does some day match `f` after the swap that did not before? */
const appears = (before: string[][], after: string[][], f: (c: string[]) => boolean, skip?: Set<number>) =>
  after.some((c, i) => f(c) && !f(before[i]) && !skip?.has(i + 1));

function dayOne(schedule: Schedule, today: Date) {
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
  const i = schedule.days.findIndex((d) => new Date(schedule.year, schedule.month.number - 1, d.d).getTime() >= start);
  return i < 0 ? schedule.days.length + 1 : i + 1;
}

/** Minutes from the start of day 1 of this schedule until `now` (negative before the month). */
function minutesIn(schedule: Schedule, now: Date) {
  const day1 = new Date(schedule.year, schedule.month.number - 1, 1).getTime();
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  return Math.round((midnight - day1) / 86400000) * 1440 + now.getHours() * 60 + now.getMinutes();
}

function stats(cells: string[][], times: ShiftTimes) {
  const mistos = cells.filter(isMisto).length;
  const morningNights = cells.filter(isMorningNight).length;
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
  return { mistos, shortGaps, morningNights, overlap };
}

export interface CtxOptions {
  /** Shifts before this date cannot change hands. Leave out to allow every day. */
  today?: Date;
  me?: number;
  prefs?: Prefs;
}

export function buildCtx(schedule: Schedule, opts: CtxOptions = {}): Ctx {
  const firstDay = opts.today ? dayOne(schedule, opts.today) : 1;
  const times = shiftTimes(schedule);
  const cutoff = opts.today ? minutesIn(schedule, opts.today) + START_BUFFER : -Infinity;
  const people = schedule.people.map((p, i): PersonCtx => {
    const r = schedule.restrictions.find((x) => x.mec === p.mec && x.windows);
    const s = stats(p.cells, times);
    const obeysNotes = i !== opts.me;
    const notes = p.notes ?? [];
    const marks = (p.marks ?? []).slice();
    if (obeysNotes) notes.forEach((n, d) => { if (n && NO_TOUCH.test(n)) marks[d] ??= 'fixo'; });
    return {
      idx: i,
      name: p.name,
      cells: p.cells,
      marks,
      notes,
      obeysNotes,
      units: unitsOf(p.cells).filter((u) => u.day >= firstDay && unitStart(u, times) >= cutoff && !u.parts.some((x) => marks[x.day - 1])),
      prefs: i === opts.me ? opts.prefs : undefined,
      families: familiesWorked(p.cells),
      windows: r?.windows ?? null,
      base: { mistos: s.mistos, shortGaps: s.shortGaps, morningNights: s.morningNights },
    };
  });
  return { schedule, times, people, weekdays: schedule.days.map((d) => d.weekday), firstDay, cutoff };
}

/**
 * Does the comment on `day` rule out receiving this part of `u`?
 * "Não T", "Não T ou N" refuse those shifts; "M ou F" accepts only a morning.
 */
export function refuses(note: string | undefined, u: Unit, day: number): boolean {
  if (!note) return false;
  if (/(^|\s)M ou F($|[\s.,;])/i.test(note) && u.family !== 'M') return true;
  const no = /(?:^|[^\p{L}])n[ãa]o ((?:[MTN])(?: ou [MTN])*)(?![\p{L}\d])/iu.exec(note);
  if (!no || day !== u.day) return false;
  const banned = no[1].toUpperCase().split(' OU ');
  return banned.some((f) => (u.family === 'MT' ? f === 'M' || f === 'T' : f === u.family));
}

export type Verdict = { ok: false; why: string } | { ok: true; relax: Relax[]; cells: string[][] };

/**
 * Is this person's month still valid after handing over `outs` and taking `ins`?
 * `doubleDay`: the day the requester asked for a second shift on (e.g. "Quero T" on her M day),
 * so a double there is what she wants, whatever her double-shift preference says.
 */
export function check(ctx: Ctx, p: PersonCtx, outs: Unit[], ins: Unit[], doubleDay?: number): Verdict {
  let cells = p.cells;
  for (const u of outs) cells = takeOut(cells, u);
  for (const u of ins) {
    if (!p.families.has(u.family)) return { ok: false, why: 'familia' };
    for (const part of u.parts) {
      const cell = cells[part.day - 1];
      if (p.marks[part.day - 1]) return { ok: false, why: 'fixo' };
      if (p.obeysNotes && refuses(p.notes[part.day - 1], u, part.day)) return { ok: false, why: 'nota' };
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
  let shortGaps = s.shortGaps - p.base.shortGaps;
  if (p.prefs) {
    // Swapping a whole misto day for another is not a new double shift.
    const wholeDays = new Set(ins.filter((u) => u.family === 'MT').map((u) => u.day));
    if (doubleDay) wholeDays.add(doubleDay);
    if (!p.prefs.doubles && appears(p.cells, cells, isDouble, wholeDays)) return { ok: false, why: 'duplo' };
    if (!p.prefs.nights && appears(p.cells, cells, isBackToBack)) return { ok: false, why: 'noites' };
    // Accepted doubles are not a concession: neither the extra misto nor the M→N gap counts.
    if (p.prefs.doubles) shortGaps -= s.morningNights - p.base.morningNights;
  }
  // The double she asked for is not a concession either.
  const asked = doubleDay ? cells[doubleDay - 1] : undefined;
  const before = doubleDay ? p.cells[doubleDay - 1] : undefined;
  const askedMisto = asked && isMisto(asked) && !isMisto(before!) ? 1 : 0;
  if (asked && !p.prefs?.doubles && isMorningNight(asked) && !isMorningNight(before!)) shortGaps--;
  if (s.mistos - askedMisto > p.base.mistos && !p.prefs?.doubles) relax.push('misto');
  if (shortGaps > 0) relax.push('descanso');
  return { ok: true, relax, cells };
}
