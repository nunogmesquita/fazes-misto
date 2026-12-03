import type { DayMark, Schedule } from '../parse/types';
import { describe, look, MARK_LABEL } from './cells';
import { holidayName } from './holidays';

const WD = ['S', 'T', 'Q', 'Q', 'S', 'S', 'D'];
const WD_LONG = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];
const WD_NAME = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const WD_TITLE = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];

interface Props {
  schedule: Schedule;
  cells: string[][];
  marks?: (DayMark | undefined)[];
  notes?: (string | undefined)[];
  selected: number | null;
  highlight?: Set<number>;
  long?: boolean;
  /** Days before this one are past and cannot be picked. */
  firstDay?: number;
  /** Leave out for a read-only calendar. */
  onPick?: (day: number) => void;
}

export function Calendar({ schedule, cells, marks, notes, selected, highlight, long, firstDay = 1, onPick }: Props) {
  // Monday-first grid: JS weekday 1 (Mon) → column 0.
  const lead = (schedule.days[0].weekday + 6) % 7;
  const total = Math.ceil((lead + cells.length) / 7) * 7;
  return (
    <div class={`cal${onPick ? '' : ' ro'}`} role="grid" aria-label={`Escala de ${schedule.month.name}`}>
      {(long ? WD_LONG : WD).map((w, i) => <div class="wd" key={'w' + i} aria-hidden="true">{w}</div>)}
      {Array.from({ length: total }, (_, k) => {
        const d = k - lead + 1;
        if (d < 1 || d > cells.length) return <div class="tile blank" key={k} />;
        const l = look(cells[d - 1]);
        const day = schedule.days[d - 1];
        const hol = day.kind === 'holiday' ? holidayName(schedule.year, schedule.month.number, d) ?? 'Feriado' : null;
        const what = describe(cells[d - 1], schedule.legend);
        const mark = marks?.[d - 1] ? MARK_LABEL[marks[d - 1]!] : null;
        const note = notes?.[d - 1];
        const col = k % 7;
        const cls = ['tile', l.cls, hol ? 'hol' : '', selected === d ? 'sel' : '', highlight?.has(d) ? 'hl' : '', note ? 'noted' : '', d < firstDay ? 'past' : ''].join(' ');
        return (
          <button
            key={k}
            class={cls}
            disabled={l.away || d < firstDay}
            tabIndex={onPick ? undefined : -1}
            aria-pressed={selected === d}
            aria-label={`${WD_NAME[day.weekday]} ${d}${hol ? `, feriado: ${hol}` : ''}. ${what}${mark ? `. ${mark}` : ''}${note ? `. Nota: ${note}` : ''}`}
            onClick={onPick && (() => onPick(d))}
          >
            <span class="d">{d}</span>
            <span class="lower"><span class="c">{l.label}</span></span>
            <span class={`tip${col === 0 ? ' tip-l' : col === 6 ? ' tip-r' : ''}`} aria-hidden="true">
              <b>{WD_TITLE[day.weekday]}, {d} de {schedule.month.name.toLowerCase()}</b>
              {hol && <span class="tip-hol">Feriado · {hol}</span>}
              <span>{what}</span>
              {mark && <span class="tip-hol">{mark}</span>}
              {note && <span class="tip-note">{note}</span>}
            </span>
          </button>
        );
      })}
    </div>
  );
}
