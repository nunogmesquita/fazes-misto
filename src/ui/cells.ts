import type { DayMark, Legend } from '../parse/types';
import { LOCKED_CODES, M_CODES, OFF_CODES, T_CODES, type Family } from '../engine/model';

const isShift = (c: string) => M_CODES.has(c) || T_CODES.has(c) || c === 'S6' || c === 'N8' || LOCKED_CODES.has(c);

export interface TileLook {
  cls: string;
  label: string;
  hours: string;
  away: boolean;
}

/** How a day's codes look on a calendar tile. */
export function look(cell: string[]): TileLook {
  const hasM = cell.find((c) => M_CODES.has(c));
  const hasT = cell.some((c) => T_CODES.has(c));
  const n8 = cell.includes('N8');
  const s6 = cell.includes('S6');
  const other = cell.find((c) => !isShift(c) && !OFF_CODES.has(c));
  if (other) return { cls: 'away', label: other, hours: '', away: true };
  if (cell.some((c) => LOCKED_CODES.has(c))) return { cls: 'lock', label: 'MT22', hours: '08–18', away: false };
  if (n8 && s6) return { cls: 'N8', label: 'N', hours: '→08:30 · 21:00→', away: false };
  if (n8 && hasM) return { cls: 'N8M', label: hasM, hours: '→08:30 · 08–15', away: false };
  if (n8 && hasT) return { cls: 'N8T', label: 'T', hours: '→08:30 · 14:30–21:30', away: false };
  if (n8) return { cls: 'N8', label: 'N8', hours: '→08:30', away: false };
  if (s6 && hasM) return { cls: 'MN', label: 'M+N', hours: '08–15 · 21:00→', away: false };
  if (s6 && hasT) return { cls: 'N', label: 'T+N', hours: '14:30→', away: false };
  if (s6) return { cls: 'N', label: 'N', hours: '21:00→', away: false };
  if (hasM && hasT) return { cls: 'MT', label: 'MT', hours: '08–21:30', away: false };
  if (hasM) return { cls: 'M', label: hasM, hours: hasM === 'M2' ? '08–16' : '08–15', away: false };
  if (hasT) return { cls: 'T', label: 'T', hours: '14:30–21:30', away: false };
  return { cls: 'off', label: cell.find((c) => OFF_CODES.has(c)) ?? '—', hours: '', away: false };
}

export const MARK_LABEL: Record<DayMark, string> = {
  reabilitacao: 'Reabilitação',
  gestao: 'Gestão',
  fixo: 'Não se troca',
  aniversario: 'Aniversário',
};

/** Swatch class + text for a family. */
export const famSw: Record<Family, { cls: string; text: string }> = {
  M: { cls: 'M', text: 'M' },
  T: { cls: 'T', text: 'T' },
  N: { cls: 'N', text: 'N' },
  MT: { cls: 'MT', text: 'MT' },
};

export const FAMILY_HOURS: Record<Family, string> = {
  M: '08:00 – 15:00',
  T: '14:30 – 21:30',
  N: '21:00 – 08:30',
  MT: '08:00 – 21:30',
};

/** Mini swatch for a whole cell (before/after grids). */
export function cellSw(cell: string[]): { cls: string; text: string } {
  const l = look(cell);
  if (l.away) return { cls: 'away', text: l.label };
  if (l.cls === 'off') return { cls: 'off', text: l.label === '—' ? '—' : l.label };
  if (l.cls === 'N8') return { cls: 'N', text: l.label };
  if (l.cls === 'N8M' || l.cls === 'MN') return { cls: 'MT', text: l.label };
  if (l.cls === 'lock') return { cls: 'M', text: 'MT22' };
  return { cls: l.cls, text: l.label };
}

const SHIFT_NAME: Record<string, string> = { M: 'Manhã', M2: 'Manhã', MT22: 'Manhã longa', T59: 'Tarde', T64: 'Tarde', S6: 'Noite', N8: 'Fim da noite' };

/** Plain description of a day's codes for tooltips: "Manhã 08:00–15:00 + Tarde 15:00–21:30". */
export function describe(cell: string[], legend: Legend): string {
  if (!cell.length) return 'Folga';
  return cell
    .map((c) => {
      const sh = legend.shifts.find((x) => x.code === c);
      if (sh) return `${SHIFT_NAME[c] ?? c} ${sh.start}–${sh.end}`;
      const ab = legend.absences.find((x) => x.code === c);
      return ab ? ab.label : c;
    })
    .join(' + ');
}
