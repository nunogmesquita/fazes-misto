import { Fragment } from 'preact';
import { createPortal } from 'preact/compat';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { Schedule } from '../parse/types';
import type { Unit } from '../engine/model';
import { type Ctx, check } from '../engine/rules';
import type { Proposal, Results as R } from '../engine/search';
import { article, dayShort, firstName, initials, message, shortName } from '../engine/text';
import { cellSw, famSw } from './cells';
import { PersonSchedule } from './PersonSchedule';
import { Arrow, Back, Calendar as CalIcon, Check, Chevron, Close, Copy } from './icons';
import type { Mode } from './Panel';

type Focus = 'give' | 'get';

const unitText = (s: Schedule, u: Unit) => `${u.family === 'N' ? 'Noite' : u.family === 'MT' ? 'Misto' : u.family} de ${dayShort(s, u.day)}`;

function Sw({ u }: { u: Unit }) {
  return <span class={`sw ${famSw[u.family].cls}`}>{famSw[u.family].text}</span>;
}

function Tags({ s, p, me, focus }: { s: Schedule; p: Proposal; me: number; focus: Focus }) {
  const got = p.moves.find((m) => m.to === me && m.from !== me);
  const gave = p.moves.find((m) => m.from === me);
  const otherDay = got && gave && got.unit.day !== gave.unit.day ? (focus === 'give' ? gave.unit.day : got.unit.day) : null;
  const other = p.similar && otherDay && s.days[otherDay - 1].kind !== 'weekday' ? otherDay : null;
  if (p.kind !== 'favor' && !other) return null;
  return (
    <span class="tags">
      {p.kind === 'favor' && <span class="tag me">{gave ? 'Ficas a dever' : 'Fica a dever-te'}</span>}
      {other ? <span class="tag same">{s.days[other - 1].kind === 'holiday' ? 'Também feriado' : 'Também fim de semana'}</span> : null}
    </span>
  );
}

async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
  }
}

/** Comments on the days this proposal touches, for everyone in it. */
function Notes({ ctx, p, me }: { ctx: Ctx; p: Proposal; me: number }) {
  const days = [...new Set(p.moves.flatMap((m) => m.unit.parts.map((x) => x.day)))].sort((a, b) => a - b);
  const people = [...new Set(p.moves.flatMap((m) => [m.from, m.to]))];
  const found = people.flatMap((i) =>
    days.flatMap((d) => {
      const note = ctx.people[i].notes[d - 1];
      return note ? [{ key: `${i}-${d}`, who: i === me ? 'Tu' : firstName(ctx.people[i].name), day: dayShort(ctx.schedule, d), note }] : [];
    }),
  );
  if (!found.length) return null;
  return (
    <ul class="notes" aria-label="Notas nestes dias">
      {found.map((n) => <li key={n.key}><b>{n.who}, {n.day}:</b> {n.note}</li>)}
    </ul>
  );
}

function BeforeAfter({ ctx, p, me }: { ctx: Ctx; p: Proposal; me: number }) {
  const s = ctx.schedule;
  const people = [me, ...new Set(p.moves.flatMap((m) => [m.from, m.to]).filter((x) => x !== me))];
  const days = [...new Set(p.moves.flatMap((m) => m.unit.parts.map((x) => x.day)))].sort((a, b) => a - b);
  const after = new Map(
    people.map((i) => {
      const v = check(ctx, ctx.people[i], p.moves.filter((m) => m.from === i).map((m) => m.unit), p.moves.filter((m) => m.to === i).map((m) => m.unit));
      return [i, v.ok ? v.cells : ctx.people[i].cells];
    }),
  );
  return (
    <div class="grid-ba" style={{ gridTemplateColumns: `minmax(64px, auto) repeat(${days.length}, minmax(84px, 1fr))` }}>
      <span />
      {days.map((d) => <span class="colh" key={'h' + d}>{dayShort(s, d)}</span>)}
      {people.map((i) => [
        <b key={'n' + i}>{i === me ? 'Tu' : firstName(s.people[i].name) + ' ' + initials(s.people[i].name).slice(1)}</b>,
        ...days.map((d) => {
          const a = cellSw(ctx.people[i].cells[d - 1]);
          const b = cellSw(after.get(i)![d - 1]);
          const same = a.cls === b.cls && a.text === b.text;
          return (
            <span class="ba" key={i + '-' + d}>
              <span class={`sw ${a.cls}`}>{a.text}</span>
              {!same && <><Arrow /><span class={`sw ${b.cls}`}>{b.text}</span></>}
            </span>
          );
        }),
      ])}
    </div>
  );
}

function Card({ ctx, p, me, open, onToggle, focus, onClose }: { ctx: Ctx; p: Proposal; me: number; open: boolean; onToggle: () => void; focus: Focus; onClose?: () => void }) {
  const s = ctx.schedule;
  const [copied, setCopied] = useState(false);
  const [viewing, setViewing] = useState(false);
  const mine = p.moves.find((m) => m.from === me);
  const back = p.moves.find((m) => m.to === me);
  const others = [...new Set(p.moves.flatMap((m) => [m.from, m.to]).filter((x) => x !== me))];
  // First names, unless two people in this proposal share one.
  const firsts = others.map((o) => firstName(s.people[o].name));
  const clash = new Set(firsts).size < firsts.length || firsts.includes(firstName(s.people[me].name));
  const nm = (i: number) => (i === me ? 'ti' : clash ? shortName(s.people[i].name) : firstName(s.people[i].name));
  const title = others.length === 1 ? shortName(s.people[others[0]].name) : others.map(nm).join(', ').replace(/, ([^,]*)$/, ' e $1');
  let line: string;
  if (p.kind === 'favor') line = mine ? `Faz ${article(mine.unit, 'teu')} ${unitText(s, mine.unit)}` : `Fazes ${article(back!.unit)} ${unitText(s, back!.unit)}`;
  else {
    const sameDay = mine && back && mine.unit.day === back.unit.day;
    const what = sameDay
      ? `mesmo dia: dás ${famSw[mine!.unit.family].text}, ficas com ${famSw[back!.unit.family].text}`
      : focus === 'give' ? `dás ${unitText(s, mine!.unit)}` : `ficas com ${unitText(s, back!.unit)}`;
    line = p.kind === 'direta' ? what.charAt(0).toUpperCase() + what.slice(1) : `${p.size} pessoas · ${what}`;
  }

  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(t);
  }, [copied]);

  return (
    <div class={`card${open ? ' open' : ''}`}>
      <div class="card-row">
        <button aria-expanded={open} onClick={onToggle}>
          <span class="avatar">{others.length === 1 ? initials(s.people[others[0]].name) : p.size}</span>
          <span>
            <b>{title}</b>
            <span class="muted">{line}</span>
            <Tags s={s} p={p} me={me} focus={focus} />
          </span>
          <Chevron open={open} />
        </button>
        {onClose && <button class="close-btn" aria-label="Fechar esta tentativa" title="Disseram que não" onClick={onClose}><Close /></button>}
      </div>
      {open && (
        <div class="cardbody">
          {p.kind === 'indireta' && (
            <div class="legs">
              {p.moves.map((m, i) => (
                <Fragment key={i}>
                  {i > 0 && <div class="legline" aria-hidden="true" />}
                  <div class="leg">
                    <span class={`avatar${m.from === me ? ' me' : ''}`}>{initials(s.people[m.from].name)}</span>
                    <span>{m.from === me ? 'Dás' : nm(m.from) + ' dá'} <b>{unitText(s, m.unit)}</b> a {nm(m.to)}</span>
                    <Sw u={m.unit} />
                  </div>
                </Fragment>
              ))}
            </div>
          )}
          <BeforeAfter ctx={ctx} p={p} me={me} />
          <Notes ctx={ctx} p={p} me={me} />
          <button class="ghost" onClick={() => setViewing(true)}>
            <span style={{ display: 'flex', alignItems: 'center', gap: '10px' }}><CalIcon />{others.length === 1 ? `Ver escala completa de ${firstName(s.people[others[0]].name)}` : 'Ver escalas completas'}</span>
          </button>
          {viewing && <PersonSchedule ctx={ctx} p={p} me={me} start={others[0]} onClose={() => setViewing(false)} />}
          <button class="primary" onClick={() => copy(message(s, p, me, focus)).then(() => setCopied(true))}>
            {copied ? <><Check />Copiado</> : <><Copy />Copiar mensagem</>}
          </button>
        </div>
      )}
    </div>
  );
}

/** "They said no": close just this proposal, or everything with one of its colleagues. */
function CloseDialog({ ctx, p, me, onPick, onCancel }: { ctx: Ctx; p: Proposal; me: number; onPick: (who: number | null) => void; onCancel: () => void }) {
  const s = ctx.schedule;
  const others = [...new Set(p.moves.flatMap((m) => [m.from, m.to]).filter((x) => x !== me))];
  const first = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    first.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onCancel(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);
  return createPortal(
    <div class="confirm" role="dialog" aria-modal="true" aria-label="Fechar tentativa" onClick={(e) => { if (e.target === e.currentTarget) onCancel(); }}>
      <div class="confirm-box">
        <h2>Disseram que não?</h2>
        <p class="muted" style={{ margin: 0 }}>Escolhe o que deixas de ver para este turno.</p>
        <button ref={first} class="primary" onClick={() => onPick(null)}>Fechar só esta tentativa</button>
        {others.map((i) => (
          <button class="ghost" key={i} onClick={() => onPick(i)}>Fechar todas com {shortName(s.people[i].name)}</button>
        ))}
        <button class="link" onClick={onCancel}>Cancelar</button>
      </div>
    </div>,
    document.body,
  );
}

function List({ ctx, list, me, empty, focus, onOpen, onDismiss }: { ctx: Ctx; list: Proposal[]; me: number; empty: string; focus: Focus; onOpen?: (p: Proposal | null) => void; onDismiss?: (p: Proposal, who: number | null) => void }) {
  const [closing, setClosing] = useState<Proposal | null>(null);
  const [open, setOpen] = useState<string | null>(list[0]?.id ?? null);
  const [n, setN] = useState(8);
  useEffect(() => { setOpen(list[0]?.id ?? null); setN(8); }, [list]);
  useEffect(() => { onOpen?.(list.find((p) => p.id === open) ?? null); }, [open, list]);
  if (!list.length) return <p class="empty">{empty}</p>;
  return (
    <div class="list">
      {list.slice(0, n).map((p) => <Card key={p.id} focus={focus} ctx={ctx} p={p} me={me} open={open === p.id} onToggle={() => setOpen(open === p.id ? null : p.id)} onClose={onDismiss && (() => setClosing(p))} />)}
      {list.length > n && <button class="link more" onClick={() => setN(n + 10)}>Mais {Math.min(10, list.length - n)} opções</button>}
      {closing && onDismiss && <CloseDialog ctx={ctx} p={closing} me={me} onCancel={() => setClosing(null)} onPick={(who) => { onDismiss(closing, who); setClosing(null); }} />}
    </div>
  );
}

interface Props {
  ctx: Ctx;
  me: number;
  title: string;
  sub: string;
  sw: { cls: string; text: string };
  results: R | null;
  tab: Mode;
  setTab: (m: Mode) => void;
  onBack?: () => void;
  /** "Quero" requests care about what she gives; "Largar" about what she gets. */
  focus: Focus;
  /** Called with the result card currently open (to mark its days on the requester's calendar). */
  onOpen?: (p: Proposal | null) => void;
  /** Close an attempt: just this proposal (`who` null) or everything with that colleague. */
  onDismiss?: (p: Proposal, who: number | null) => void;
  /** How many attempts are closed for this request, and how to bring them back. */
  closed?: number;
  onRestore?: () => void;
}

export function ResultsView({ ctx, me, title, sub, sw, results, tab, setTab, onBack, focus, onOpen, onDismiss, closed = 0, onRestore }: Props) {
  useEffect(() => { if (!results) onOpen?.(null); }, [results]);
  const tabs: { m: Mode; name: string; n: number }[] = [
    { m: 'direta', name: 'Direta', n: results?.direta.length ?? 0 },
    { m: 'indireta', name: 'Indireta', n: results?.indireta.length ?? 0 },
    { m: 'dever', name: 'Ficar a dever', n: results?.dever.length ?? 0 },
  ];
  const common = { onOpen, onDismiss, focus, ctx, me };
  return (
    <>
      <div class="reshead">
        {onBack && <button class="icon-btn" aria-label="Voltar à escala" onClick={onBack}><Back /></button>}
        <span class={`sw big ${sw.cls}`}>{sw.text}</span>
        <div><b>{title}</b><span class="muted">{sub}</span></div>
      </div>
      {!results && <p class="empty">Toca num dia da escala para ver as trocas.</p>}
      {results && (
        <>
          <div class="seg" role="tablist">
            {tabs.map((t) => (
              <button role="tab" key={t.m} aria-selected={tab === t.m} onClick={() => setTab(t.m)}>{t.name} {t.n}</button>
            ))}
          </div>
          {tab === 'direta' && <List {...common} list={results.direta} empty="Ninguém troca diretamente. Experimenta Indireta ou Ficar a dever." />}
          {tab === 'indireta' && <List {...common} list={results.indireta} empty="Não há cadeias de 3 a 5 pessoas para este turno." />}
          {tab === 'dever' && <List {...common} list={results.dever} empty={focus === 'give' ? 'Ninguém te pode passar este turno sem troca.' : 'Ninguém pode fazer este turno sem troca.'} />}
          {closed > 0 && onRestore && (
            <p class="hidden-note muted">
              <span>{closed === 1 ? '1 tentativa fechada' : `${closed} tentativas fechadas`}</span>
              <button class="link" onClick={onRestore}>Mostrar de novo</button>
            </p>
          )}
        </>
      )}
    </>
  );
}
