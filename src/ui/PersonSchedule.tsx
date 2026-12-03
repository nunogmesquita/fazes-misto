import { createPortal } from 'preact/compat';
import { useEffect, useRef, useState } from 'preact/hooks';
import { type Ctx, check } from '../engine/rules';
import type { Proposal } from '../engine/search';
import { initials, prettyName } from '../engine/text';
import { Calendar } from './Calendar';

interface Props {
  ctx: Ctx;
  p: Proposal;
  me: number;
  /** Person to show first. */
  start: number;
  onClose: () => void;
}

/** A colleague's (or your own) whole month, before or after the proposed swap. */
export function PersonSchedule({ ctx, p, me, start, onClose }: Props) {
  const s = ctx.schedule;
  const people = [...new Set(p.moves.flatMap((m) => [m.from, m.to]).filter((i) => i !== me)), me];
  const [who, setWho] = useState(start);
  const [after, setAfter] = useState(true);
  const close = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    close.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = overflow; };
  }, []);

  const person = ctx.people[who];
  const v = check(ctx, person, p.moves.filter((m) => m.from === who).map((m) => m.unit), p.moves.filter((m) => m.to === who).map((m) => m.unit));
  const afterCells = v.ok ? v.cells : person.cells;
  const changed = new Set(afterCells.map((c, i) => (c.join(' ') !== person.cells[i].join(' ') ? i + 1 : 0)).filter(Boolean));

  // Rendered on <body>: the results panel is sticky (its own stacking layer), and the outlined
  // days on the requester's calendar would otherwise paint over the dialog.
  return createPortal(
    <div class="modal" role="dialog" aria-modal="true" aria-label={`Escala de ${prettyName(person.name)}`} onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div class="modal-box">
        <div class="reshead">
          <span class={`avatar${who === me ? ' me' : ''}`}>{initials(person.name)}</span>
          <div style={{ flex: 1 }}>
            <b>{who === me ? 'A tua escala' : prettyName(person.name)}</b>
            <span class="muted">{s.month.name} {s.year} · {changed.size} {changed.size === 1 ? 'dia muda' : 'dias mudam'}</span>
          </div>
          <button ref={close} class="icon-btn" aria-label="Fechar" onClick={onClose}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
          </button>
        </div>

        {people.length > 2 && (
          <div class="choices" role="group" aria-label="Pessoa">
            {people.map((i) => (
              <button class="choice" key={i} aria-pressed={who === i} onClick={() => setWho(i)}>
                <span class={`avatar${i === me ? ' me' : ''}`} style={{ width: '30px', height: '30px', fontSize: '11px' }}>{initials(ctx.people[i].name)}</span>
                {i === me ? 'Tu' : prettyName(ctx.people[i].name).split(' ')[0]}
              </button>
            ))}
          </div>
        )}
        {people.length === 2 && (
          <button class="link" style={{ alignSelf: 'flex-start' }} onClick={() => setWho(who === me ? start : me)}>
            {who === me ? `Ver a escala de ${prettyName(ctx.people[start].name).split(' ')[0]}` : 'Ver a minha escala'}
          </button>
        )}

        <div class="seg" role="group" aria-label="Antes ou depois da troca">
          <button aria-pressed={!after} onClick={() => setAfter(false)}>Antes</button>
          <button aria-pressed={after} onClick={() => setAfter(true)}>Depois da troca</button>
        </div>

        <Calendar schedule={s} cells={after ? afterCells : person.cells} marks={person.marks} notes={person.notes} selected={null} highlight={changed} />
        <p class="muted" style={{ fontSize: '14px' }}>Os dias com contorno são os que mudam.</p>
      </div>
    </div>
  , document.body);
}
