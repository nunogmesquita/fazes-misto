import type { Schedule, ShiftDef } from '../parse/types';
import { toMinutes } from '../parse/pmt';

/** Shift families used for matching. `MT` is a whole misto day (M + T64). */
export type Family = 'M' | 'T' | 'N' | 'MT';

export const M_CODES = new Set(['M', 'M2']);
export const T_CODES = new Set(['T59', 'T64']);
/** Codes that are never moved between people. */
export const LOCKED_CODES = new Set(['MT22']);
/** A day with only these codes is free to receive a shift. */
export const OFF_CODES = new Set(['DC', 'DS', 'Fer']);

/**
 * A piece of someone's schedule that can change hands.
 * `parts` lists which codes leave which day (a night spans two days).
 */
export interface Unit {
  family: Family;
  /** Anchor day (1-based). For a night, the day of its S6. */
  day: number;
  parts: { day: number; code: string }[];
}

export const unitKey = (u: Unit) => `${u.family}@${u.day}`;

const isShiftCode = (c: string) => M_CODES.has(c) || T_CODES.has(c) || c === 'S6' || c === 'N8' || LOCKED_CODES.has(c);

export const isWorking = (cell: string[]) => cell.some(isShiftCode);

/** All units a person could hand over this month. */
export function unitsOf(cells: string[][]): Unit[] {
  const out: Unit[] = [];
  const n = cells.length;
  cells.forEach((cell, i) => {
    const day = i + 1;
    if (cell.some((c) => LOCKED_CODES.has(c))) return;
    const m = cell.find((c) => M_CODES.has(c));
    const t = cell.find((c) => T_CODES.has(c));
    if (m) out.push({ family: 'M', day, parts: [{ day, code: m }] });
    if (t) out.push({ family: 'T', day, parts: [{ day, code: t }] });
    if (m && t) out.push({ family: 'MT', day, parts: [{ day, code: m }, { day, code: t }] });
    // A night is S6 today + N8 tomorrow; nights crossing the month edge stay put.
    if (cell.includes('S6') && day < n && cells[i + 1].includes('N8')) {
      out.push({ family: 'N', day, parts: [{ day, code: 'S6' }, { day: day + 1, code: 'N8' }] });
    }
  });
  return out;
}

/** Which families this person works at all this month (rule: nobody gets a family they never do). */
export function familiesWorked(cells: string[][]): Set<Family> {
  const f = new Set<Family>();
  for (const cell of cells) {
    if (cell.some((c) => M_CODES.has(c) || c === 'MT22')) f.add('M');
    if (cell.some((c) => T_CODES.has(c) || c === 'MT22')) f.add('T');
    if (cell.some((c) => c === 'S6' || c === 'N8')) f.add('N');
  }
  if (f.has('M') && f.has('T')) f.add('MT');
  return f;
}

/** Remove the unit's codes from a copy of cells. */
export function takeOut(cells: string[][], u: Unit): string[][] {
  const next = cells.map((c) => c.slice());
  for (const p of u.parts) {
    const cell = next[p.day - 1];
    const i = cell.indexOf(p.code);
    if (i >= 0) cell.splice(i, 1);
  }
  return next;
}

/** Add the unit's codes to a copy of cells (dropping rest codes on those days). */
export function putIn(cells: string[][], u: Unit): string[][] {
  const next = cells.map((c) => c.slice());
  for (const p of u.parts) {
    const day = next[p.day - 1];
    next[p.day - 1] = day.filter((c) => !OFF_CODES.has(c)).concat(p.code);
  }
  return next;
}

/** After moves, a lone afternoon is T59; an afternoon joined to a morning is T64 (the misto). */
export function normalise(cells: string[][]): string[][] {
  return cells.map((cell) => {
    const hasM = cell.some((c) => M_CODES.has(c));
    const order = (c: string) => (c === 'N8' ? 0 : M_CODES.has(c) || c === 'MT22' ? 1 : T_CODES.has(c) ? 2 : c === 'S6' ? 3 : 4);
    return cell
      .map((c) => (T_CODES.has(c) ? (hasM ? 'T64' : 'T59') : c))
      .sort((a, b) => order(a) - order(b));
  });
}

export interface Interval {
  start: number;
  end: number;
  day: number;
}

export type ShiftTimes = Map<string, { start: number; end: number }>;

/** When the unit starts, in minutes from the start of day 1. */
export function unitStart(u: Unit, times: ShiftTimes): number {
  return Math.min(...u.parts.map((p) => (p.day - 1) * 1440 + (times.get(p.code)?.start ?? 0)));
}

export function shiftTimes(s: Schedule): ShiftTimes {
  const m: ShiftTimes = new Map();
  const add = (d: ShiftDef) => m.set(d.code, { start: toMinutes(d.start), end: toMinutes(d.end) });
  s.legend.shifts.forEach(add);
  // Defaults in case a legend line is missing.
  const defaults: [string, string, string][] = [
    ['M', '08:00', '15:00'], ['M2', '08:00', '16:00'], ['MT22', '08:00', '18:00'],
    ['T59', '14:30', '21:30'], ['T64', '15:00', '21:30'], ['S6', '21:00', '24:00'], ['N8', '00:00', '08:30'],
  ];
  for (const [code, a, b] of defaults) if (!m.has(code)) m.set(code, { start: toMinutes(a), end: toMinutes(b) });
  return m;
}

/** Absolute working intervals (minutes from the start of day 1), sorted. */
export function intervals(cells: string[][], times: ShiftTimes): Interval[] {
  const out: Interval[] = [];
  cells.forEach((cell, i) => {
    for (const c of cell) {
      const t = times.get(c);
      if (t) out.push({ start: i * 1440 + t.start, end: i * 1440 + t.end, day: i + 1 });
    }
  });
  return out.sort((a, b) => a.start - b.start);
}
