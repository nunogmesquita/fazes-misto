import { useEffect, useMemo, useState } from 'preact/hooks';
import { parsePmt, PmtParseError } from './parse/pmt';
import type { Schedule } from './parse/types';
import type { Family, Unit } from './engine/model';
import { buildCtx, type Prefs } from './engine/rules';
import { search, type Proposal, type Request } from './engine/search';
import { check } from './engine/rules';
import { dayLong, initials, prettyName } from './engine/text';
import { Calendar } from './ui/Calendar';
import { famSw } from './ui/cells';
import { Upload } from './ui/icons';
import { type Action, type Mode, Panel, unitsOn, wantable } from './ui/Panel';
import { ResultsView } from './ui/Results';
import { Brand, Coffee, NameScreen, UploadScreen } from './ui/screens';

const KEY_HTML = 'fazes-misto:escala';
const KEY_ME = 'fazes-misto:nome';
const KEY_PREFS = 'fazes-misto:preferencias';

function loadPrefs(): Prefs {
  try {
    const p = JSON.parse(localStorage.getItem(KEY_PREFS) ?? '{}');
    return { doubles: p.doubles === true, nights: p.nights === true };
  } catch {
    return { doubles: false, nights: false };
  }
}

type Layout = 'phone' | 'tablet' | 'desktop';

function useLayout(): Layout {
  const get = (): Layout => (matchMedia('(min-width: 1200px)').matches ? 'desktop' : matchMedia('(min-width: 768px)').matches ? 'tablet' : 'phone');
  const [l, setL] = useState(get);
  useEffect(() => {
    const on = () => setL(get());
    const qs = [matchMedia('(min-width: 1200px)'), matchMedia('(min-width: 768px)')];
    qs.forEach((q) => q.addEventListener('change', on));
    return () => qs.forEach((q) => q.removeEventListener('change', on));
  }, []);
  return l;
}

function load(html: string): Schedule {
  const s = parsePmt(html);
  if (!s.people.length) throw new PmtParseError('Sem pessoas');
  return s;
}

export function App() {
  const [schedule, setSchedule] = useState<Schedule | null>(() => {
    const html = localStorage.getItem(KEY_HTML);
    if (!html) return null;
    try { return load(html); } catch { return null; }
  });
  const [error, setError] = useState<string | null>(null);
  /** Back on the first screen via the logo, keeping the loaded schedule to continue with. */
  const [home, setHome] = useState(false);
  const [me, setMe] = useState<number | null>(() => {
    const name = localStorage.getItem(KEY_ME);
    const i = schedule && name ? schedule.people.findIndex((p) => p.name === name) : -1;
    return i >= 0 ? i : null;
  });

  const onFile = async (f: File) => {
    try {
      const html = await f.text();
      const s = load(html);
      try { localStorage.setItem(KEY_HTML, html); } catch { /* storage full: keep it in memory only */ }
      setSchedule(s);
      setError(null);
      setHome(false);
      const name = localStorage.getItem(KEY_ME);
      const i = name ? s.people.findIndex((p) => p.name === name) : -1;
      setMe(i >= 0 ? i : null);
    } catch {
      setError('Este ficheiro não tem a escala. Segue os passos em «Como exportar a escala».');
    }
  };

  if (!schedule || home) {
    const saved = schedule ? { label: `a escala de ${schedule.month.name.toLowerCase()}`, onContinue: () => setHome(false) } : undefined;
    return <UploadScreen onFile={onFile} error={error} saved={saved} />;
  }
  if (me === null) {
    return (
      <NameScreen
        schedule={schedule}
        onBack={() => { localStorage.removeItem(KEY_HTML); setSchedule(null); }}
        onPick={(i) => { localStorage.setItem(KEY_ME, schedule.people[i].name); setMe(i); }}
      />
    );
  }
  return (
    <Main
      key={schedule.month.number + '-' + me}
      schedule={schedule}
      me={me}
      onChangePerson={() => { localStorage.removeItem(KEY_ME); setMe(null); }}
      onNewFile={() => { localStorage.removeItem(KEY_HTML); setSchedule(null); }}
      onHome={() => { setHome(true); window.scrollTo(0, 0); }}
    />
  );
}

const FAMILY_NAME: Record<Family, string> = { M: 'manhã', T: 'tarde', N: 'noite', MT: 'dia todo' };

function Main({ schedule, me, onChangePerson, onNewFile, onHome }: { schedule: Schedule; me: number; onChangePerson: () => void; onNewFile: () => void; onHome: () => void }) {
  const layout = useLayout();
  const [prefs, setPrefs] = useState(loadPrefs);
  const ctx = useMemo(() => buildCtx(schedule, { today: new Date(), me, prefs }), [schedule, me, prefs]);
  const changePrefs = (p: Prefs) => {
    try { localStorage.setItem(KEY_PREFS, JSON.stringify(p)); } catch { /* keep in memory only */ }
    setPrefs(p);
  };
  const person = ctx.people[me];

  const [day, setDay] = useState<number | null>(null);
  const [action, setAction] = useState<Action>('largar');
  const [unit, setUnit] = useState<Unit | null>(null);
  const [family, setFamily] = useState<Family | null>(null);
  const [days, setDays] = useState<Set<number> | null>(null);
  const [tab, setTab] = useState<Mode>('direta');
  const [chosen, setChosen] = useState<Mode | null>(null);
  const [showResults, setShowResults] = useState(false);
  /** Phone: the bottom panel for the selected day. Closed after coming back from results, so the calendar shows. */
  const [sheet, setSheet] = useState(false);

  const pickDay = (d: number) => {
    // Tapping the selected day again clears the selection.
    if (d === day) { setDay(null); setChosen(null); return; }
    const units = unitsOn(person, d);
    const wants = wantable(person, d);
    setDay(d);
    setSheet(true);
    setAction(units.length ? 'largar' : 'quero');
    setUnit(units.length === 1 ? units[0] : null);
    setFamily(wants.length === 1 ? wants[0] : null);
    setDays(null);
    setChosen(null);
  };

  const req: Request | null = useMemo(() => {
    if (day === null) return null;
    if (action === 'largar') return unit ? { kind: 'largar', me, unit, days: days ?? undefined } : null;
    return family ? { kind: 'quero', me, day, family, days: days ?? undefined } : null;
  }, [day, action, unit, family, days, me]);

  const results = useMemo(() => (req ? search(ctx, req) : null), [ctx, req]);
  // Days of my month that the open result card would change.
  const [openP, setOpenP] = useState<Proposal | null>(null);
  const [showAfter, setShowAfter] = useState(true);
  const preview = useMemo(() => {
    // Ignore a card left over from an earlier search (e.g. the phone results screen was closed).
    if (!openP || !results || ![results.direta, results.favores, results.indireta, results.hardcore].some((l) => l.includes(openP))) return undefined;
    const v = check(ctx, person, openP.moves.filter((m) => m.from === me).map((m) => m.unit), openP.moves.filter((m) => m.to === me).map((m) => m.unit));
    if (!v.ok) return undefined;
    const days = new Set(v.cells.map((c, i) => (c.join(' ') !== person.cells[i].join(' ') ? i + 1 : 0)).filter(Boolean));
    return days.size ? { days, cells: v.cells } : undefined;
  }, [openP, results, ctx, person, me]);
  const changed = preview?.days;
  const counts = results ? { direta: results.direta.length, indireta: results.indireta.length, hardcore: results.hardcore.length } : null;

  const onMode = (m: Mode) => {
    setTab(m);
    setChosen(m);
    if (layout === 'phone') setShowResults(true);
  };

  const fam = action === 'largar' ? unit?.family : family;
  const head = {
    title: day ? dayLong(schedule, day) : 'Resultados',
    sub: day && fam ? `${action === 'largar' ? 'Largar' : 'Quero'} ${FAMILY_NAME[fam]}` : '',
    sw: day && fam ? famSw[fam] : { cls: 'off', text: '—' },
  };

  const personChip = (
    <button class="chip-btn" onClick={onChangePerson} aria-label="Mudar pessoa">
      <span class="avatar me">{initials(person.name)}</span>
      {prettyName(person.name).split(' ')[0]} {layout === 'desktop' ? prettyName(person.name).split(' ').slice(1).join(' ') : ''}
    </button>
  );

  const panel = day !== null && (
    <Panel
      schedule={schedule}
      me={person}
      day={day}
      action={action}
      setAction={(a) => { setAction(a); setChosen(null); }}
      unit={unit}
      setUnit={setUnit}
      family={family}
      setFamily={setFamily}
      mode={layout === 'phone' ? null : chosen ?? (results ? tab : null)}
      onMode={onMode}
      counts={counts}
      days={days}
      setDays={setDays}
      firstDay={ctx.firstDay}
      prefs={prefs}
      setPrefs={changePrefs}
      hideModes={layout !== 'phone'}
    />
  );

  const newFile = (
    <button class="ghost dashed" onClick={onNewFile}>
      <span style={{ display: 'flex', alignItems: 'center', gap: '10px' }}><Upload size={18} />Carregar outra escala</span>
    </button>
  );

  return (
    <div class="app">
      {layout !== 'desktop' && (
        <header class="top">
          {layout === 'tablet' ? <Brand onHome={onHome} /> : personChip}
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            {layout === 'tablet' && personChip}
            <button class="icon-btn" aria-label="Carregar outra escala" onClick={onNewFile}><Upload /></button>
          </div>
        </header>
      )}

      {layout === 'desktop' && (
        <aside class="rail">
          <Brand onHome={onHome} />
          {personChip}
          {panel || <p class="muted">Toca num dia para largar um turno, ou para pedir um.</p>}
          <div style={{ marginTop: 'auto', display: 'flex', flexDirection: 'column', gap: '8px' }}>{newFile}<Coffee /></div>
        </aside>
      )}

      <section class="calwrap">
        <div class="calhead">
          <h1>{layout === 'phone' ? 'Que dia queres mudar?' : `${schedule.month.name} ${schedule.year}`}</h1>
          <div class="legend">
            <span><i style={{ background: 'var(--m)' }} />Manhã</span>
            <span><i style={{ background: 'var(--t)' }} />Tarde</span>
            <span><i style={{ background: 'var(--n)' }} />Noite</span>
            <span><i style={{ border: '1.5px dashed var(--dash)' }} />Folga</span>
          </div>
        </div>
        {layout === 'phone' && <p class="muted">{schedule.month.name} {schedule.year}</p>}
        {ctx.firstDay > schedule.days.length && <p class="muted">Esta escala já passou: não há turnos para trocar.</p>}
        {preview && (
          <div class="seg compare" role="group" aria-label="A tua escala antes ou depois da troca aberta">
            <button aria-pressed={!showAfter} onClick={() => setShowAfter(false)}>Antes</button>
            <button aria-pressed={showAfter} onClick={() => setShowAfter(true)}>Depois da troca</button>
          </div>
        )}
        <Calendar schedule={schedule} cells={preview && showAfter ? preview.cells : person.cells} marks={person.marks} notes={person.notes} selected={day} highlight={changed} firstDay={ctx.firstDay} long={layout === 'desktop'} onPick={pickDay} />
        {preview && <p class="muted" style={{ fontSize: '14px' }}>Com contorno: os teus dias que mudam com a troca aberta.</p>}
        {layout === 'phone' && day !== null && !sheet && results && (
          <button class="primary" onClick={() => setShowResults(true)}>Ver trocas de {dayLong(schedule, day).toLowerCase()}</button>
        )}
        {layout === 'tablet' && panel && <div class="sheet panel-card">{panel}</div>}
        {layout === 'tablet' && !panel && <p class="muted">Toca num dia para largar um turno, ou para pedir um.</p>}
        {layout !== 'desktop' && <div style={{ display: 'flex', justifyContent: 'center' }}><Coffee /></div>}
      </section>

      {layout === 'phone' && panel && sheet && !showResults && (
        <>
          <div class="scrim" onClick={() => setDay(null)} />
          <div class="sheet" role="dialog" aria-label="Escolher turno e modo">{panel}</div>
        </>
      )}

      {layout === 'phone' && showResults && (
        <div class="resview">
          <ResultsView onOpen={setOpenP} focus={action === 'quero' ? 'give' : 'get'} ctx={ctx} me={me} {...head} results={results} tab={tab} setTab={setTab} onBack={() => { setShowResults(false); setSheet(false); }} />
        </div>
      )}

      {layout !== 'phone' && (
        <section class="results" aria-label="Resultados">
          <ResultsView onOpen={setOpenP} focus={action === 'quero' ? 'give' : 'get'} ctx={ctx} me={me} {...head} results={results} tab={tab} setTab={(m) => { setTab(m); setChosen(m); }} />
        </section>
      )}
    </div>
  );
}
