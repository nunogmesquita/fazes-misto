/** Kind of calendar day, as coloured in the PMT header. Holiday wins over weekend. */
export type DayKind = 'weekday' | 'sat' | 'sun' | 'holiday';

export interface Day {
  /** Day of month, 1-based. */
  d: number;
  /** Letter shown in the export (S, T, Q, Q, S, S, D). Ambiguous on its own. */
  weekdayLetter: string;
  /** JS weekday computed from the date: 0 = Sunday … 6 = Saturday. */
  weekday: number;
  kind: DayKind;
}

/** "HH:MM" times; `end` may be "24:00". */
export interface TimeRange {
  start: string;
  end: string;
}

export interface ShiftDef extends TimeRange {
  code: string;
  hours: number;
}

export interface AbsenceDef {
  code: string;
  label: string;
}

export interface Legend {
  shifts: ShiftDef[];
  absences: AbsenceDef[];
}

/** A day the report paints to say nothing on it can change hands. */
export type DayMark = 'reabilitacao' | 'gestao' | 'fixo' | 'aniversario';

export interface Person {
  /** Row number shown in the export ("000", "001", … — may have gaps). */
  idx: number;
  /** Staff number (número mecanográfico). */
  mec: string;
  name: string;
  /** One entry per day of month; each holds 0, 1 or 2 codes (e.g. ["M", "T64"]). */
  cells: string[][];
  /** Per day, same indexing as `cells`. */
  marks?: (DayMark | undefined)[];
  /** Per day, the comment written on the cell (only in the saved PMT page). */
  notes?: (string | undefined)[];
}

/**
 * Allowed working hours per weekday, indexed by JS weekday (0 = Sunday … 6 = Saturday).
 * `null` for a weekday means no work allowed on that day.
 */
export type WeekWindows = (TimeRange | null)[];

export type RestrictionKind = 'horario' | 'amamentacao';

export interface Restriction {
  /** Staff number, resolved to the matching person when the export's number is a typo. */
  mec: string;
  /** Staff number exactly as written in the export line. */
  rawMec: string;
  name: string;
  kind: RestrictionKind;
  /** Free text after the name (description, dates, raw windows). */
  text: string;
  /** Parsed `//Segunda (08:00-20:00)/…` windows, or null when the line has none. */
  windows: WeekWindows | null;
}

export type CoverageShift = 'M' | 'T' | 'S' | 'N';

/** Target headcount per shift group, one number per day of month (from "DISTRIBUICAO"). */
export type CoverageTarget = Record<CoverageShift, number[]>;

export interface Schedule {
  month: { name: string; number: number };
  year: number;
  days: Day[];
  legend: Legend;
  people: Person[];
  restrictions: Restriction[];
  coverageTarget: CoverageTarget;
}
