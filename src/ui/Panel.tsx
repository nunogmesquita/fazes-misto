import { useState } from 'preact/hooks';
import type { Schedule } from '../parse/types';
import type { Family, Unit } from '../engine/model';
import type { PersonCtx, Prefs } from '../engine/rules';
import { dayLong } from '../engine/text';
import { FAMILY_HOURS, famSw, look, MARK_LABEL } from './cells';
import { holidayName } from './holidays';
import { Bolt, Calendar, Chain, Swap } from './icons';

export type Action = 'largar' | 'quero';
export type Mode = 'direta' | 'indireta' | 'hardcore';

const FAMILY_NAME: Record<Family, string> = { M: 'Manhã', T: 'Tarde', N: 'Noite', MT: 'Dia todo' };

export const unitsOn = (p: PersonCtx, day: number) => p.units.filter((u) => u.parts.some((x) => x.day === day));

export function wantable(p: PersonCtx, day: number): Family[] {
  if (p.marks[day - 1]) return [];
  const mine = new Set(unitsOn(p, day).filter((u) => u.day === day).map((u) => u.family));
  return (['M', 'T', 'N'] as Family[]).filter((f) => p.families.has(f) && !mine.has(f));
}

interface Props {
  schedule: Schedule;
  me: PersonCtx;
  day: number;
  action: Action;
  setAction: (a: Action) => void;
  unit: Unit | null;
  setUnit: (u: Unit) => void;
  family: Family | null;
  setFamily: (f: Family) => void;
  mode: Mode | null;
  onMode: (m: Mode) => void;
  counts: Record<Mode, number> | null;
  days: Set<number> | null;
  setDays: (d: Set<number> | null) => void;
  firstDay: number;
  prefs: Prefs;
  setPrefs: (p: Prefs) => void;
  /** Tablet/desktop: the results panel's tabs already pick the mode, so the buttons are left out. */
  hideModes?: boolean;
}

export function Panel(p: Props) {
  const [picking, setPicking] = useState(false);
  const units = unitsOn(p.me, p.day);
  const wants = wantable(p.me, p.day);
  const l = look(p.me.cells[p.day - 1]);
  const mark = p.me.marks[p.day - 1];
  const ready = p.action === 'largar' ? !!p.unit : !!p.family;
  const filterLabel = p.action === 'largar' ? 'Dias que aceito em troca' : 'Turnos que dou em troca';

  const modes: { m: Mode; name: string; sub: string; icon: preact.JSX.Element }[] = [
    { m: 'direta', name: 'Direta', sub: '1 colega', icon: <Swap /> },
    { m: 'indireta', name: 'Indireta', sub: '3 a 5 pessoas', icon: <Chain /> },
    { m: 'hardcore', name: 'Hardcore', sub: 'Mistos, noites', icon: <Bolt /> },
  ];

  return (
    <div class="panel">
      <div class="dayhead">
        <span class={`sw big ${l.cls === 'off' ? 'off' : (l.cls.startsWith('N') ? 'N' : l.cls === 'MN' || l.cls === 'lock' ? 'MT' : l.cls)}`}>{l.label}</span>
        <div>
          <b>{dayLong(p.schedule, p.day)}</b>
          <span class="muted">{l.hours || (l.cls === 'off' ? 'Folga' : '')}</span>
          {mark && <span class="muted">{MARK_LABEL[mark]}</span>}
          {p.me.notes[p.day - 1] && <span class="note">Nota: {p.me.notes[p.day - 1]}</span>}
          {p.schedule.days[p.day - 1].kind === 'holiday' && (
            <span class="muted">Feriado · {holidayName(p.schedule.year, p.schedule.month.number, p.day) ?? 'municipal'}</span>
          )}
        </div>
      </div>

      <div class="seg" role="group" aria-label="O que queres fazer">
        <button aria-pressed={p.action === 'largar'} disabled={!units.length} onClick={() => p.setAction('largar')}>Largar</button>
        <button aria-pressed={p.action === 'quero'} disabled={!wants.length} onClick={() => p.setAction('quero')}>Quero</button>
      </div>

      {p.action === 'largar' && units.length > 1 && (
        <div class="choices" role="group" aria-label="Que parte">
          {units.map((u) => (
            <button class="choice" aria-pressed={p.unit?.family === u.family && p.unit?.day === u.day} onClick={() => p.setUnit(u)} key={u.family + u.day}>
              <span class={`sw ${famSw[u.family].cls}`}>{famSw[u.family].text}</span>
              {FAMILY_NAME[u.family]}
            </button>
          ))}
        </div>
      )}
      {p.action === 'largar' && units.length === 0 && <p class="muted">{mark ? 'Este dia não se troca.' : 'Neste dia não tens turno para largar. MT22 não se troca.'}</p>}

      {p.action === 'quero' && (
        <div class="choices" role="group" aria-label="Que turno queres">
          {wants.map((f) => (
            <button class="choice" aria-pressed={p.family === f} onClick={() => p.setFamily(f)} key={f}>
              <span class={`sw ${famSw[f].cls}`}>{famSw[f].text}</span>
              {FAMILY_NAME[f]} <span class="muted">{FAMILY_HOURS[f]}</span>
            </button>
          ))}
        </div>
      )}

      <div class="prefs" role="group" aria-label="O que aceito fazer">
        {p.me.families.has('M') && (p.me.families.has('T') || p.me.families.has('N')) && (
          <label>
            <input type="checkbox" checked={p.prefs.doubles} onChange={(e) => p.setPrefs({ ...p.prefs, doubles: e.currentTarget.checked })} />
            <span>Posso fazer turnos duplos <small class="muted">MT ou MN</small></span>
          </label>
        )}
        {p.me.families.has('N') && (
          <label>
            <input type="checkbox" checked={p.prefs.nights} onChange={(e) => p.setPrefs({ ...p.prefs, nights: e.currentTarget.checked })} />
            <span>Aceito noites seguidas</span>
          </label>
        )}
      </div>

      {!p.hideModes && (
        <div class="modes">
          {modes.map(({ m, name, sub, icon }) => (
            <button class="mode" key={m} aria-pressed={p.mode === m} disabled={!ready} onClick={() => p.onMode(m)}>
              {icon}
              <span><b>{name}</b><small>{sub}</small></span>
            </button>
          ))}
        </div>
      )}

      <button class="ghost" aria-expanded={picking} onClick={() => setPicking(!picking)}>
        <span style={{ display: 'flex', alignItems: 'center', gap: '10px' }}><Calendar />{filterLabel}</span>
        <strong>{p.days ? `${p.days.size} ${p.days.size === 1 ? 'dia' : 'dias'}` : 'Qualquer'}</strong>
      </button>
      {picking && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <div class="daypick">
            {p.schedule.days.map((d) => {
              const on = p.days ? p.days.has(d.d) : false;
              return (
                <button
                  key={d.d}
                  aria-pressed={on}
                  disabled={d.d === p.day || d.d < p.firstDay}
                  onClick={() => {
                    const next = new Set(p.days ?? []);
                    if (on) next.delete(d.d); else next.add(d.d);
                    p.setDays(next.size ? next : null);
                  }}
                >{d.d}</button>
              );
            })}
          </div>
          {p.days && <button class="link" onClick={() => p.setDays(null)}>Qualquer dia</button>}
        </div>
      )}
    </div>
  );
}
