import { useMemo, useState } from 'preact/hooks';
import type { PersonCtx } from '../engine/rules';
import { initials, prettyName } from '../engine/text';
import { Close, Search } from './icons';
import { fold } from './screens';

interface Props {
  people: PersonCtx[];
  me: number;
  selected: Set<number> | null;
  onChange: (s: Set<number> | null) => void;
}

/** Pick one or more colleagues to swap with; results then only show swaps that include them. */
export function Colleagues({ people, me, selected, onChange }: Props) {
  const [q, setQ] = useState('');
  const list = useMemo(
    () =>
      people
        .filter((p) => p.idx !== me && p.families.size > 0)
        .map((p) => ({ i: p.idx, name: prettyName(p.name) }))
        .sort((a, b) => a.name.localeCompare(b.name, 'pt')),
    [people, me],
  );
  const query = fold(q.trim());
  const matches = query ? list.filter((p) => !selected?.has(p.i) && fold(p.name).includes(query)).slice(0, 6) : [];
  const set = (next: Set<number>) => onChange(next.size ? next : null);

  return (
    <div class="colleagues">
      <label class="search small">
        <Search />
        <span class="sr">Trocar com que colegas</span>
        <input
          value={q}
          onInput={(e) => setQ((e.currentTarget as HTMLInputElement).value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && matches.length) { set(new Set(selected ?? []).add(matches[0].i)); setQ(''); }
          }}
          placeholder={selected ? 'Juntar outro colega' : 'Trocar com… (qualquer colega)'}
        />
      </label>
      {matches.length > 0 && (
        <div class="suggest" role="listbox" aria-label="Colegas">
          {matches.map((p) => (
            <button role="option" aria-selected={false} key={p.i} onClick={() => { set(new Set(selected ?? []).add(p.i)); setQ(''); }}>
              <span class="avatar">{initials(people[p.i].name)}</span>{p.name}
            </button>
          ))}
        </div>
      )}
      {query && !matches.length && <p class="muted" style={{ fontSize: '14px' }}>Ninguém com esse nome.</p>}
      {selected && (
        <div class="pills">
          {[...selected].map((i) => (
            <button class="pill" key={i} aria-label={`Tirar ${prettyName(people[i].name)}`} onClick={() => { const n = new Set(selected); n.delete(i); set(n); }}>
              {prettyName(people[i].name)}<Close />
            </button>
          ))}
          <button class="link" onClick={() => onChange(null)}>Qualquer colega</button>
        </div>
      )}
    </div>
  );
}
