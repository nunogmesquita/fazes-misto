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

/** Shifts are feminine ("a M", "a T", "a noite"); only "o misto" is masculine. */
const shiftName = (u: Unit) => (u.family === 'N' ? 'noite' : u.family === 'MT' ? 'misto' : u.family);

/** "a tua", "o meu", or just the article. */
export function article(u: Unit, owner?: 'meu' | 'teu') {
  const fem = u.family !== 'MT';
  const poss = owner ? ` ${owner === 'teu' ? (fem ? 'tua' : 'teu') : fem ? 'minha' : 'meu'}` : '';
  return `${fem ? 'a' : 'o'}${poss}`;
}

export function unitLabel(s: Schedule, u: Unit): string {
  return `${article(u)} ${shiftName(u)} de ${dayShort(s, u.day)}`;
}

/** "a M de qui 17" / "a noite de sex 4", optionally with a possessive ("a tua M…", "o meu misto…"). */
function withArticle(s: Schedule, u: Unit, owner?: 'meu' | 'teu') {
  return `${article(u, owner)} ${shiftName(u)} de ${dayShort(s, u.day)}`;
}

/** Just the shift, for same-day swaps: "a tua T", "a minha noite". */
const shiftOnly = (u: Unit, owner: 'meu' | 'teu') => `${article(u, owner)} ${shiftName(u)}`;

/**
 * Ready-to-paste WhatsApp text for a proposal, written from the requester's side.
 * `focus` is "give" when she asked for a shift (Quero), "get" when she is dropping one (Largar).
 */
export function message(s: Schedule, p: Proposal, me: number, focus: 'give' | 'get' = 'get'): string {
  const name = (i: number) => firstName(s.people[i].name);
  const mine = p.moves.find((m) => m.from === me);
  const back = p.moves.find((m) => m.to === me);
  const thanks = 'Obrigada!';

  if (p.kind === 'favor') {
    if (mine) return `Olá ${name(mine.to)}! Preciso de um favor teu. Consegues fazer-me ${withArticle(s, mine.unit)}? ${thanks}`;
    if (back) return `Olá ${name(back.from)}! Se te der jeito, posso fazer ${withArticle(s, back.unit, 'teu')}. Queres? ${thanks}`;
  }
  if (p.kind === 'direta' && mine && back) {
    const hi = `Olá ${name(mine.to)}! Preciso de uma troca tua.`;
    const sameDay = mine.unit.day === back.unit.day;
    if (focus === 'give') {
      const mineText = sameDay ? `${shiftOnly(mine.unit, 'meu')} nesse dia` : withArticle(s, mine.unit);
      return `${hi} Consegues dar-me ${withArticle(s, back.unit, 'teu')} e eu faço-te ${mineText}? ${thanks}`;
    }
    const backText = sameDay ? `${shiftOnly(back.unit, 'teu')} nesse dia` : withArticle(s, back.unit, 'teu');
    return `${hi} Consegues fazer-me ${withArticle(s, mine.unit)} e eu faço ${backText}? ${thanks}`;
  }
  const ids = [...new Set(p.moves.flatMap((m) => [m.from, m.to]))];
  const clash = new Set(ids.map(name)).size < ids.length;
  const who = (i: number) => (i === me ? 'Eu' : clash ? shortName(s.people[i].name) : name(i));
  const lines = p.moves.map((m) => `• ${unitLabel(s, m.unit).replace(/^(o|a) /, '')}: ${who(m.from)} → ${who(m.to)}`);
  return `Olá! Preciso de uma troca e só dá se for entre nós ${ids.length}:\n${lines.join('\n')}\nNinguém fica com mais nem menos turnos. Conseguem? ${thanks}`;
}
