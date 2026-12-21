import { useState } from 'preact/hooks';
import type { Schedule } from '../parse/types';
import { type Family, type Unit, isWorking, takeOut, unitsOf } from '../engine/model';
import type { Ctx, PersonCtx, Prefs } from '../engine/rules';
import { dayLong } from '../engine/text';
import { FAMILY_HOURS, famSw, look, MARK_LABEL } from './cells';
import { holidayName } from './holidays';
import { Colleagues } from './Colleagues';
import { Calendar, Chain, Hand, Swap } from './icons';

export type Action = 'largar' | 'quero';
export type Mode = 'direta' | 'indireta' | 'dever';

const FAMILY_NAME: Record<Family, string> = { M: 'Manhã', T: 'Tarde', N: 'Noite', MT: 'Dia todo' };

export const unitsOn = (p: PersonCtx, day: number) => p.units.filter((u) => u.parts.some((x) => x.day === day));

/** A family's usual first code, to know when it starts. */
const FIRST_CODE: Record<Family, string> = { M: 'M', T: 'T59', N: 'S6', MT: 'M' };

export function wantable(ctx: Ctx, p: PersonCtx, day: number): Family[] {
  if (p.marks[day - 1]) return [];
  const mine = new Set(unitsOn(p, day).filter((u) => u.day === day).map((u) => u.family));
  // Not yet started, with an hour to spare.
  const soon = (f: Family) => (day - 1) * 1440 + (ctx.times.get(FIRST_CODE[f])?.start ?? 0) < ctx.cutoff;
  return (['M', 'T', 'N'] as Family[]).filter((f) => p.families.has(f) && !mine.has(f) && !soon(f));
}

interface Props {
  ctx: Ctx;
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
  dayOff: boolean;
  setDayOff: (v: boolean) => void;
  colleagues: Set<number> | null;
  setColleagues: (c: Set<number> | null) => void;
  /** Tablet/desktop: the results panel's tabs already pick the mode, so the buttons are left out. */
  hideModes?: boolean;
}

export function Panel(p: Props) {
  const [picking, setPicking] = useState(false);
  const units = unitsOn(p.me, p.day);
  const wants = wantable(p.ctx, p.me, p.day);
  const l = look(p.me.cells[p.day - 1]);
  const mark = p.me.marks[p.day - 1];
  // A shift of hers that day that is no longer offered because it started (or starts within the hour).
  const started = !mark && !units.length && unitsOf(p.me.cells).some((u) => u.day >= p.firstDay && u.parts.some((x) => x.day === p.day));
  // Dropping half of a misto: she still works that day.
  const stillWorks = p.action === 'largar' && p.unit && p.unit.parts.some((x) => isWorking(takeOut(p.me.cells, p.unit!)[x.day - 1]));
  const pickable = p.schedule.days.filter((d) => d.d !== p.day && d.d >= p.firstDay).map((d) => d.d);
  const ready = p.action === 'largar' ? !!p.unit : !!p.family;
  const filterLabel = p.action === 'largar' ? 'Dias que aceito em troca' : 'Turnos que dou em troca';

  const modes: { m: Mode; name: string; sub: string; icon: preact.JSX.Element }[] = [
    { m: 'direta', name: 'Direta', sub: '1 colega', icon: <Swap /> },
    { m: 'indireta', name: 'Indireta', sub: '3 a 5 pessoas', icon: <Chain /> },
    { m: 'dever', name: 'Ficar a dever', sub: 'Sem troca', icon: <Hand /> },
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
      {p.action === 'largar' && units.length === 0 && <p class="muted">{mark ? 'Este dia não se troca.' : started ? 'Este turno já começou ou começa em menos de 1 hora.' : 'Neste dia não tens turno para largar. MT22 não se troca.'}</p>}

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

      {p.action === 'quero' && p.family && (() => {
        const instead = units.find((u) => u.day === p.day && u.family !== p.family && u.family !== 'MT');
        return instead && <p class="muted">Já tens {FAMILY_NAME[instead.family].toLowerCase()} neste dia: aparecem trocas em que ficas com as duas e trocas em que dás a {FAMILY_NAME[instead.family].toLowerCase()} pela {FAMILY_NAME[p.family].toLowerCase()}.</p>;
      })()}

      <div class="prefs" role="group" aria-label="O que aceito fazer">
        {p.me.families.has('M') && (p.me.families.has('T') || p.me.families.has('N')) && (
          <label>
            <input type="checkbox" checked={p.prefs.doubles} onChange={(e) => p.setPrefs({ ...p.prefs, doubles: e.currentTarget.checked })} />
            <span>Posso fazer turnos duplos <small class="muted">MT ou MN</small></span>
          </label>
        )}
        {p.action === 'largar' && units.length > 0 && (
          <label>
            <input type="checkbox" checked={p.dayOff} onChange={(e) => p.setDayOff(e.currentTarget.checked)} />
            <span>Não quero trabalhar nesse dia</span>
          </label>
        )}
        {p.action === 'largar' && p.dayOff && stillWorks && (
          <p class="muted" style={{ fontSize: '14px' }}>Ainda ficas com outro turno nesse dia. Para o teres livre, larga o dia todo.</p>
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
            {/* Monday-first, like the main calendar. */}
            {['S', 'T', 'Q', 'Q', 'S', 'S', 'D'].map((w, i) => <div class="wd" key={'w' + i} aria-hidden="true">{w}</div>)}
            {Array.from({ length: (p.schedule.days[0].weekday + 6) % 7 }, (_, i) => <span key={'b' + i} />)}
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
          <div style={{ display: 'flex', gap: '20px' }}>
            {(!p.days || p.days.size < pickable.length) && <button class="link" onClick={() => p.setDays(new Set(pickable))}>Todos</button>}
            {p.days && <button class="link" onClick={() => p.setDays(null)}>Qualquer dia</button>}
          </div>
        </div>
      )}

      <Colleagues people={p.ctx.people} me={p.me.idx} selected={p.colleagues} onChange={p.setColleagues} />
    </div>
  );
}
