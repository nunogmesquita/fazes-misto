import { useMemo, useState } from 'preact/hooks';
import type { Schedule } from '../parse/types';
import { familiesWorked, M_CODES, T_CODES } from '../engine/model';
import { initials, prettyName } from '../engine/text';
import { Back, Lock, Logo, Search, Upload as UploadIcon } from './icons';

export const COFFEE_URL = 'https://ko-fi.com/nunogilmesquita';

export function Coffee() {
  return (
    <a class="coffee" href={COFFEE_URL} target="_blank" rel="noopener noreferrer">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9h13v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5z" /><path d="M17 11h1.5a2.5 2.5 0 0 1 0 5H17" /><path d="M8 3v3M12 3v3" /></svg>
      Paga-me um café
    </a>
  );
}

/** The logo; with `onHome` it is a button back to the first screen. */
export function Brand({ onHome }: { onHome?: () => void }) {
  if (!onHome) return <div class="brand"><Logo />Fazes misto?</div>;
  return <button class="brand" onClick={onHome} aria-label="Fazes misto? — voltar ao início"><Logo />Fazes misto?</button>;
}

export function UploadScreen({ onFile, error, saved }: { onFile: (f: File) => void; error: string | null; saved?: { label: string; onContinue: () => void } }) {
  const [over, setOver] = useState(false);
  return (
    <main class="solo">
      <Brand />
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: '24px' }}>
        <h1>Quem fica com o teu turno?</h1>
        <label
          class={`drop${over ? ' over' : ''}`}
          onDragOver={(e) => { e.preventDefault(); setOver(true); }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setOver(false);
            const f = e.dataTransfer?.files[0];
            if (f) onFile(f);
          }}
        >
          <span style={{ color: 'var(--n)' }}><UploadIcon size={44} /></span>
          <b>Carregar escala</b>
          <span class="muted">Ficheiro PMTReport (.xls)</span>
          <input
            type="file"
            accept=".xls,.html,.htm,application/vnd.ms-excel,text/html"
            onChange={(e) => {
              const f = (e.currentTarget as HTMLInputElement).files?.[0];
              if (f) onFile(f);
            }}
          />
        </label>
        {error && <p class="error" role="alert">{error}</p>}
        {saved && (
          <button class="primary" onClick={saved.onContinue}>Continuar com {saved.label}</button>
        )}
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', marginTop: 'auto' }}>
        <p class="privacy" style={{ marginTop: 0 }}><Lock />A escala fica só neste aparelho.</p>
        <Coffee />
      </div>
    </main>
  );
}

function summary(cells: string[][]) {
  const m = cells.filter((c) => c.some((x) => M_CODES.has(x))).length;
  const t = cells.filter((c) => c.some((x) => T_CODES.has(x))).length;
  const n = cells.filter((c) => c.includes('S6')).length;
  return `${m} M · ${t} T · ${n ? `${n} N` : 'sem noites'}`;
}

const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

export function NameScreen({ schedule, onPick, onBack }: { schedule: Schedule; onPick: (i: number) => void; onBack: () => void }) {
  const [q, setQ] = useState('');
  const list = useMemo(
    () =>
      schedule.people
        .map((p, i) => ({ i, name: prettyName(p.name), works: familiesWorked(p.cells).size > 0, sum: summary(p.cells) }))
        .filter((p) => p.works)
        .sort((a, b) => a.name.localeCompare(b.name, 'pt')),
    [schedule],
  );
  const shown = list.filter((p) => fold(p.name).includes(fold(q.trim())));
  return (
    <main class="solo">
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <button class="icon-btn" aria-label="Carregar outra escala" onClick={onBack}><Back /></button>
        <span class="muted">{schedule.month.name} {schedule.year}</span>
      </div>
      <h1>Quem és?</h1>
      <label class="search">
        <Search />
        <span class="sr">Procurar nome</span>
        <input value={q} onInput={(e) => setQ((e.currentTarget as HTMLInputElement).value)} placeholder="Escreve o teu nome" autoFocus />
      </label>
      <div class="people">
        {shown.map((p) => (
          <button class="person" key={p.i} onClick={() => onPick(p.i)}>
            <span class="avatar">{initials(schedule.people[p.i].name)}</span>
            <span><b>{p.name}</b><span class="muted">{p.sum}</span></span>
          </button>
        ))}
        {!shown.length && <p class="empty">Ninguém com esse nome nesta escala.</p>}
      </div>
      <div style={{ marginTop: 'auto', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap' }}>
        <p class="muted">{list.length} pessoas nesta escala</p>
        <Coffee />
      </div>
    </main>
  );
}
