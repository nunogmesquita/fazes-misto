import type { Schedule } from '../parse/types';
import type { Family, Unit } from './model';
import type { Proposal } from './search';
import type { Relax } from './rules';

const WEEKDAY = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const WEEKDAY_LONG = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];

export const FAMILY_LABEL: Record<Family, string> = { M: 'Manhã', T: 'Tarde', N: 'Noite', MT: 'Misto' };
export const RELAX_LABEL: Record<Relax, string> = { misto: 'faz misto', descanso: 'descanso curto' };

const SMALL = new Set(['da', 'de', 'do', 'das', 'dos', 'e']);

/** "MARIA JOSÉ DA SILVA" → "Maria José da Silva". */
export function prettyName(name: string): string {
  return name
    .toLocaleLowerCase('pt-PT')
    .split(/\s+/)
    .map((w, i) => (i > 0 && SMALL.has(w) ? w : w.charAt(0).toLocaleUpperCase('pt-PT') + w.slice(1)))
    .join(' ');
}

/** First and last name, for messages and lists. */
export function shortName(name: string): string {
  const parts = prettyName(name).split(' ').filter((w) => !SMALL.has(w));
  return parts.length > 1 ? `${parts[0]} ${parts[parts.length - 1]}` : parts[0];
}

export const firstName = (name: string) => prettyName(name).split(' ')[0];

export function initials(name: string): string {
  const p = shortName(name).split(' ');
  return (p[0][0] + (p[1]?.[0] ?? '')).toUpperCase();
}

export const dayShort = (s: Schedule, d: number) => `${WEEKDAY[s.days[d - 1].weekday]} ${d}`;
export const dayLong = (s: Schedule, d: number) => `${WEEKDAY_LONG[s.days[d - 1].weekday]}, ${d}`;

export function unitLabel(s: Schedule, u: Unit): string {
  const name = u.family === 'N' ? 'a noite' : u.family === 'MT' ? 'o misto' : `o ${u.family}`;
  return `${name} de ${dayShort(s, u.day)}`;
}

/** Ready-to-paste WhatsApp text for a proposal, written from the requester's side. */
export function message(s: Schedule, p: Proposal, me: number): string {
  const name = (i: number) => firstName(s.people[i].name);
  const mine = p.moves.find((m) => m.from === me);
  const back = p.moves.find((m) => m.to === me);

  if (p.kind === 'favor') {
    if (mine) return `Olá ${name(mine.to)}! Podes fazer ${unitLabel(s, mine.unit)} por mim?`;
    if (back) return `Olá ${name(back.from)}! Queres que eu faça ${unitLabel(s, back.unit)} por ti?`;
  }
  if (p.kind === 'direta' && mine && back) {
    return `Olá ${name(mine.to)}! Trocas comigo? Fazes ${unitLabel(s, mine.unit).replace(/^(o|a) /, '$1 meu ').replace('a meu', 'a minha')} e eu faço ${unitLabel(s, back.unit).replace(/^(o|a) /, '$1 teu ').replace('a teu', 'a tua')}.`;
  }
  const ids = [...new Set(p.moves.flatMap((m) => [m.from, m.to]))];
  const clash = new Set(ids.map(name)).size < ids.length;
  const who = (i: number) => (i === me ? 'Eu' : clash ? shortName(s.people[i].name) : name(i));
  const lines = p.moves.map((m) => `• ${unitLabel(s, m.unit).replace(/^(o|a) /, '')}: ${who(m.from)} → ${who(m.to)}`);
  return `Proposta de troca em cadeia:\n${lines.join('\n')}\nToda a gente fica com o mesmo número de turnos. Alinham?`;
}
