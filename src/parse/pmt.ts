import type {
  AbsenceDef,
  CoverageShift,
  CoverageTarget,
  Day,
  DayKind,
  DayMark,
  Person,
  Restriction,
  RestrictionKind,
  Schedule,
  ShiftDef,
  WeekWindows,
} from './types';

export type * from './types';

export class PmtParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PmtParseError';
  }
}

const MONTHS = [
  'janeiro', 'fevereiro', 'marco', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
];

/** Portuguese weekday names → JS weekday (0 = Sunday). Keys are accent-free, lower case. */
const WEEKDAYS: Record<string, number> = {
  domingo: 0, segunda: 1, terca: 2, quarta: 3, quinta: 4, sexta: 5, sabado: 6,
};

const COVERAGE_KEYS: CoverageShift[] = ['M', 'T', 'S', 'N'];

/** Non-day cells before the 31 day columns, in header and person rows (name/month, ?, HMT, HE). */
const LEADING_CELLS = 4;

const norm = (s: string | null | undefined) => (s ?? '').replace(/ /g, ' ').replace(/\s+/g, ' ').trim();
const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const cellsOf = (tr: Element) => Array.from(tr.children) as HTMLElement[];
const textOf = (el: Element | undefined) => norm(el?.textContent);

/** Cell background colours used by the ward. Others carry no meaning for swaps. */
const VACATION_COLOUR = '#008000';
const MARK_COLOURS: Record<string, DayMark> = {
  '#80ff80': 'reabilitacao',
  '#9966ff': 'gestao',
  '#cc6600': 'fixo',
  '#ff8080': 'aniversario',
};

/** "#80ff80", whether the file writes the colour as hex (report) or rgb() (saved page). */
function colourOf(cell: Element): string {
  const m = /background(?:-color)?\s*:\s*(#[0-9a-f]{6}|rgb\([^)]*\))/i.exec(cell.getAttribute('style') ?? '');
  if (!m) return '';
  if (m[1].startsWith('#')) return m[1].toLowerCase();
  return '#' + (m[1].match(/\d+/g) ?? []).map((v) => Number(v).toString(16).padStart(2, '0')).join('');
}

/** The colour wins over what is written: green is vacation and a birthday is a rest day, whatever the code. */
function codesOf(cell: Element): string[] {
  const colour = colourOf(cell);
  if (colour === VACATION_COLOUR) return ['Fe'];
  if (MARK_COLOURS[colour] === 'aniversario') return ['DC'];
  return textOf(cell).split(' ').filter(Boolean);
}

function dayKind(cell: Element): DayKind {
  const cls = cell.className;
  if (/TableRowDarkGreyPMT(Excel)?Cabecalho/.test(cls)) return 'holiday';
  if (/TableRowLightGreyPMT(Excel)?Cabecalho/.test(cls)) return 'sat';
  if (/TableRowGreyPMT(Excel)?Cabecalho/.test(cls)) return 'sun';
  return 'weekday';
}

/** Parse either the saved "Editar PMT" table (PMTLinhas_N.html) or the "Excel" report. */
export function parsePmt(html: string): Schedule {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  if (doc.querySelector('td[id^="tdNumMec_"]')) return parsePage(doc);
  const rows = Array.from(doc.querySelectorAll('tr'));

  // --- Header: "<Mês> | | | 1 | 2 | …" then "<Ano> | HMT | HE | T | Q | …"
  const monthRowIdx = rows.findIndex((tr) => MONTHS.includes(fold(textOf(tr.children[0]))));
  if (monthRowIdx < 0) throw new PmtParseError('Não encontrei o cabeçalho do mês.');
  const monthCells = cellsOf(rows[monthRowIdx]);
  const letterCells = cellsOf(rows[monthRowIdx + 1] ?? rows[monthRowIdx]);
  const monthName = textOf(monthCells[0]);
  const monthNumber = MONTHS.indexOf(fold(monthName)) + 1;
  const year = Number(textOf(letterCells[0]));
  if (!Number.isInteger(year) || year < 2000) throw new PmtParseError('Não encontrei o ano no cabeçalho.');

  // The month cell spans 2 columns, so day cells start at element index 3 here.
  const dayStart = monthCells.findIndex((c) => textOf(c) === '1');
  if (dayStart < 0) throw new PmtParseError('Não encontrei os dias no cabeçalho.');
  const days: Day[] = [];
  for (let i = dayStart; i < monthCells.length; i++) {
    const d = Number(textOf(monthCells[i]));
    if (!Number.isInteger(d) || d !== days.length + 1) break;
    days.push({
      d,
      weekdayLetter: textOf(letterCells[i]),
      weekday: new Date(year, monthNumber - 1, d).getDay(),
      kind: dayKind(monthCells[i]),
    });
  }
  const nDays = days.length;

  // --- People: "NNN MEC NAME", 3 extra cells, then one cell per day.
  const people: Person[] = [];
  for (const tr of rows) {
    const cells = cellsOf(tr);
    const m = /^(\d{3}) (\d+) (.+)$/.exec(textOf(cells[0]));
    if (!m || cells.length < LEADING_CELLS + nDays) continue;
    const dayCells = cells.slice(LEADING_CELLS, LEADING_CELLS + nDays);
    people.push({
      idx: Number(m[1]),
      mec: m[2],
      name: m[3],
      cells: dayCells.map(codesOf),
      marks: dayCells.map((c) => MARK_COLOURS[colourOf(c)]),
    });
  }

  // Whoever drew up the schedule is the boss and takes no part in swaps.
  const author = rows.map((tr) => /elaborado por (.+?) em\b/i.exec(norm(tr.textContent))?.[1]).find(Boolean);
  const boss = author ? people.findIndex((p) => fold(p.name) === fold(author)) : -1;
  if (boss >= 0) people.splice(boss, 1);

  // --- Coverage target: rows after "DISTRIBUICAO" with M/T/S/N in the 4th cell.
  const coverageTarget = { M: [], T: [], S: [], N: [] } as CoverageTarget;
  const distIdx = rows.findIndex((tr) => fold(textOf(tr.children[0])) === 'distribuicao');
  if (distIdx >= 0) {
    for (const tr of rows.slice(distIdx + 1, distIdx + 1 + COVERAGE_KEYS.length)) {
      const cells = cellsOf(tr);
      const key = textOf(cells[LEADING_CELLS - 1]) as CoverageShift;
      if (!COVERAGE_KEYS.includes(key)) continue;
      coverageTarget[key] = cells.slice(LEADING_CELLS, LEADING_CELLS + nDays).map((c) => Number(textOf(c)) || 0);
    }
  }

  // --- Footer sections: Turnos / Absentismo / Especificidades de Horário / Amamentação.
  const shifts: ShiftDef[] = [];
  const absences: AbsenceDef[] = [];
  const restrictions: Restriction[] = [];
  const byMec = new Map(people.map((p) => [p.mec, p]));
  const byName = new Map(people.map((p) => [fold(p.name), p]));
  let section: 'turnos' | 'absentismo' | RestrictionKind | null = null;

  for (const tr of rows.slice(distIdx >= 0 ? distIdx : monthRowIdx)) {
    const cells = cellsOf(tr);
    const heading = fold(textOf(cells[0]));
    if (heading === 'turnos') { section = 'turnos'; continue; }
    if (heading === 'absentismo') { section = 'absentismo'; continue; }
    if (heading.startsWith('especificidades de horario')) { section = 'horario'; continue; }
    if (heading === 'amamentacao') { section = 'amamentacao'; continue; }
    if (!section) continue;

    for (const cell of cells) {
      const t = textOf(cell);
      if (!t) continue;
      if (section === 'turnos') {
        const m = /^(\S+) \((\d{1,2}:\d{2}) -> (\d{1,2}:\d{2}) \(([\d.,]+)H\)\)$/.exec(t);
        if (m) shifts.push({ code: m[1], start: m[2], end: m[3], hours: Number(m[4].replace(',', '.')) });
      } else if (section === 'absentismo') {
        const m = /^([^-\s]+)-(.+)$/.exec(t);
        if (m) absences.push({ code: m[1], label: m[2].trim() });
      } else {
        const r = parseRestriction(t, section, byMec, byName);
        if (r) restrictions.push(r);
      }
    }
  }

  return {
    month: { name: monthName, number: monthNumber },
    year,
    days,
    legend: { shifts, absences },
    people,
    restrictions,
    coverageTarget,
  };
}

const SHIFT_LINE = /^(\S+) \((\d{1,2}:\d{2}) -> (\d{1,2}:\d{2})\) \(([\d.,]+)H\)$/;

/**
 * The saved "Editar PMT" table. Each cell's tooltip lists what its codes mean and then,
 * when someone left one, the comment.
 */
function parsePage(doc: Document): Schedule {
  const rows = Array.from(doc.querySelectorAll('tr'));

  let monthName = '';
  let year = 0;
  for (const el of doc.querySelectorAll('th, th td')) {
    const m = /^(\p{L}+) (\d{4})$/u.exec(textOf(el));
    if (m && MONTHS.includes(fold(m[1]))) { monthName = m[1]; year = Number(m[2]); break; }
  }
  if (!year) throw new PmtParseError('Não encontrei o mês no cabeçalho.');
  const monthNumber = MONTHS.indexOf(fold(monthName)) + 1;
  const nDays = new Date(year, monthNumber, 0).getDate();

  // The header also shows the previous month's last day first, so start at the "1".
  const header = rows.map(cellsOf).find((cells) => {
    const i = cells.findIndex((c) => textOf(c) === '1');
    return i >= 0 && textOf(cells[i + 1]) === '2' && textOf(cells[i + 2]) === '3';
  });
  if (!header) throw new PmtParseError('Não encontrei os dias no cabeçalho.');
  const dayStart = header.findIndex((c) => textOf(c) === '1');
  const days: Day[] = Array.from({ length: nDays }, (_, i) => ({
    d: i + 1,
    weekdayLetter: '',
    weekday: new Date(year, monthNumber - 1, i + 1).getDay(),
    kind: header[dayStart + i] ? dayKind(header[dayStart + i]) : 'weekday',
  }));

  const shifts = new Map<string, ShiftDef>();
  const absences = new Map<string, AbsenceDef>();
  const people: Person[] = [];
  const restrictions: Restriction[] = [];

  for (const head of doc.querySelectorAll('td[id^="tdNumMec_"]')) {
    const tr = head.parentElement!;
    const m = /^(\d{3}) (\d+) (.+)$/.exec(textOf(head.querySelector('[id^="divNumMec_"]') ?? head));
    // The nurse manager takes no part in swaps.
    if (!m || /gestor/i.test(head.getAttribute('title') ?? '')) continue;

    const cells: string[][] = Array.from({ length: nDays }, () => []);
    const marks: (DayMark | undefined)[] = Array(nDays).fill(undefined);
    const notes: (string | undefined)[] = Array(nDays).fill(undefined);
    for (const cell of tr.querySelectorAll('td[id^="td_"]')) {
      const day = Number(cell.id.split('_')[2]);
      if (!(day >= 1 && day <= nDays)) continue;
      const written = textOf(cell).split(' ').filter(Boolean);
      const lines = (cell.getAttribute('title') ?? '').split(/\r?\n/).map(norm).filter(Boolean);
      const note = lines.filter((line) => {
        const shift = SHIFT_LINE.exec(line);
        if (shift) {
          shifts.set(shift[1], { code: shift[1], start: shift[2], end: shift[3], hours: Number(shift[4].replace(',', '.')) });
          return false;
        }
        const code = written.find((c) => line.startsWith(`${c} - `));
        if (code) absences.set(code, { code, label: line.slice(code.length + 3) });
        return !code;
      });
      cells[day - 1] = codesOf(cell);
      marks[day - 1] = MARK_COLOURS[colourOf(cell)];
      // A comment is flagged by the little corner image.
      if (/nota\.gif/i.test(cell.getAttribute('style') ?? '') && note.length) {
        notes[day - 1] = note.join(' · ');
        if (/n[ãa]o mexer/i.test(note.join(' '))) marks[day - 1] ??= 'fixo';
      }
    }

    const [, idx, mec, name] = m;
    people.push({ idx: Number(idx), mec, name, cells, marks, notes });

    const hover = tr.querySelector('[id^="divEspec_"]')?.getAttribute('onmouseover') ?? '';
    const spec = /\("([\s\S]*?)",\s*"tdNumMec_/.exec(hover)?.[1];
    if (spec) {
      const text = norm(spec.replace(/<br\s*\/?>/gi, ' '));
      restrictions.push({ mec, rawMec: mec, name, kind: 'horario', text, windows: parseWindows(text) });
    }
    const feeding = tr.querySelector('[id^="divPerAleitamento_"]')?.getAttribute('title');
    if (feeding) restrictions.push({ mec, rawMec: mec, name, kind: 'amamentacao', text: norm(feeding), windows: null });
  }

  return {
    month: { name: monthName, number: monthNumber },
    year,
    days,
    legend: { shifts: [...shifts.values()], absences: [...absences.values()] },
    people,
    restrictions,
    coverageTarget: { M: [], T: [], S: [], N: [] },
  };
}

function parseRestriction(
  line: string,
  kind: RestrictionKind,
  byMec: Map<string, Person>,
  byName: Map<string, Person>,
): Restriction | null {
  const m = /^(\d+) (.+?) ?- ?(.*)$/.exec(line);
  if (!m) return null;
  const [, rawMec, rawName, rest] = m;
  // Match by number first; the export sometimes has a typo'd number, so fall back to the name.
  const person = byMec.get(rawMec) ?? byName.get(fold(rawName));
  const [text, windowsRaw] = splitWindows(rest);
  return {
    mec: person?.mec ?? rawMec,
    rawMec,
    name: person?.name ?? rawName,
    kind,
    text,
    windows: windowsRaw ? parseWindows(windowsRaw) : null,
  };
}

function splitWindows(rest: string): [string, string | null] {
  const i = rest.lastIndexOf('//');
  if (i < 0) return [rest.trim(), null];
  return [rest.slice(0, i).trim(), rest.slice(i + 2)];
}

/** "Segunda (08:00-20:00)/Terça (08:00-20:00)/…" → per-weekday ranges; unlisted days are null. */
export function parseWindows(raw: string): WeekWindows | null {
  const windows: WeekWindows = [null, null, null, null, null, null, null];
  let found = false;
  for (const m of raw.matchAll(/([\p{L}-]+)\s*\((\d{1,2}:\d{2})\s*-\s*(\d{1,2}:\d{2})\)/gu)) {
    const wd = WEEKDAYS[fold(m[1]).replace(/-feira$/, '')];
    if (wd === undefined) continue;
    windows[wd] = { start: m[2], end: m[3] };
    found = true;
  }
  return found ? windows : null;
}

/** "08:30" → 510. "24:00" → 1440. */
export function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}
