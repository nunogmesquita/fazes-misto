import { type Family, type Unit, isWorking, unitKey } from './model';
import { type Ctx, type PersonCtx, type Verdict, check } from './rules';

export interface Move {
  from: number;
  to: number;
  unit: Unit;
}

export type ProposalKind = 'direta' | 'favor' | 'indireta';

export interface Proposal {
  id: string;
  kind: ProposalKind;
  moves: Move[];
  /** People involved, including the requester. */
  size: number;
  /** Days between the requested day and the day the requester gets/gives in return. */
  dist: number;
  /**
   * Whether everyone in the swap trades like for like: a weekend/holiday for a weekend/holiday,
   * a weekday for a weekday. `null` when nothing is exchanged (a favour).
   */
  similar: boolean | null;
  score: number;
  /** The requester's day where a second shift is what she asked for (see `check`). */
  doubleDay?: number;
}

/** One person's verdict on a proposal. */
export function checkProposal(ctx: Ctx, p: Proposal, i: number): Verdict {
  const person = ctx.people[i];
  const outs = p.moves.filter((m) => m.from === i).map((m) => m.unit);
  const ins = p.moves.filter((m) => m.to === i).map((m) => m.unit);
  return check(ctx, person, outs, ins, person.prefs ? p.doubleDay : undefined);
}

interface RequestBase {
  me: number;
  /** Days she accepts in return (Largar) or gives in return (Quero). */
  days?: Set<number>;
  /** Only proposals that include at least one of these colleagues. */
  with?: Set<number>;
}

export type Request =
  | (RequestBase & { kind: 'largar'; unit: Unit; /** She wants the whole day free: nothing back on that day. */ dayOff?: boolean })
  | (RequestBase & { kind: 'quero'; day: number; family: Family });

export interface Results {
  direta: Proposal[];
  indireta: Proposal[];
  /** Favours: one person does the other's shift, nothing back ("ficar a dever"). */
  dever: Proposal[];
  /** True when the chain search ran out of time before trying every 5-person chain. */
  truncated: boolean;
}

export interface SearchOptions {
  maxPeople?: number;
  /** Time budget for chain search, in ms. */
  budgetMs?: number;
  maxPerList?: number;
}

const covers = (u: Unit, day: number) => u.parts.some((p) => p.day === day);
const sameDays = (a: Unit, b: Unit) => a.parts.some((p) => covers(b, p.day));

/** Can `u` be dropped on this person at all? Cheap pre-filter before the full check. */
function couldTake(p: PersonCtx, u: Unit) {
  if (!p.families.has(u.family)) return false;
  return u.parts.every((part) => {
    const cell = p.cells[part.day - 1];
    return cell && !cell.some((c) => !['DC', 'DS', 'Fer', 'M', 'M2', 'T59', 'T64', 'S6', 'N8'].includes(c));
  });
}

export function search(ctx: Ctx, req: Request, opts: SearchOptions = {}): Results {
  const maxPeople = opts.maxPeople ?? 5;
  const budget = opts.budgetMs ?? 1500;
  const maxPerList = opts.maxPerList ?? 60;
  const me = ctx.people[req.me];
  const others = ctx.people.filter((p) => p.idx !== me.idx);
  const all: Proposal[] = [];
  const seen = new Set<string>();

  // Memoised per-person verdicts: the same (person, out, in) pair recurs constantly in chain search.
  // Anything that bends a rule (a new misto, short rest) is not offered at all.
  const memo = new Map<string, Verdict>();
  const verdict = (p: PersonCtx, outs: Unit[], ins: Unit[]) => {
    const k = `${p.idx}|${outs.map(unitKey).join(',')}|${ins.map(unitKey).join(',')}`;
    let v = memo.get(k);
    if (!v) {
      v = check(ctx, p, outs, ins, p.idx === me.idx ? doubleDay : undefined);
      if (v.ok && v.relax.length) v = { ok: false, why: 'relax' };
      memo.set(k, v);
    }
    return v.ok;
  };
  const withOk = (i: number) => !req.with || req.with.has(i);
  /** "Quero" on a day she already works: a second shift that day is what she asked for. */
  const doubleDay = req.kind === 'quero' && me.cells[req.day - 1]?.some((c) => isWorking([c])) ? req.day : undefined;

  const restDay = (d: number) => ctx.schedule.days[d - 1].kind !== 'weekday';
  /** Does each person get a day of the same kind (rest day or weekday) as the one they give? */
  const likeForLike = (moves: Move[]) =>
    moves.every((give) => {
      const get = moves.find((m) => m.to === give.from)!;
      // Dropping a shift but still working that same day frees nothing, so it never counts.
      if (give.from === me.idx && req.kind === 'largar' && get.unit.day === give.unit.day) return false;
      return restDay(get.unit.day) === restDay(give.unit.day);
    });
  const add = (kind: ProposalKind, moves: Move[], dist: number) => {
    const id = kind + ':' + moves.map((m) => `${m.from}>${m.to}:${unitKey(m.unit)}`).join('|');
    if (seen.has(id)) return;
    seen.add(id);
    const people = new Set(moves.flatMap((m) => [m.from, m.to]));
    if (req.with && ![...people].some((i) => req.with!.has(i))) return;
    // Like for like (weekend for weekend, weekday for weekday, for everyone in it) comes first.
    const similar = kind === 'favor' ? null : likeForLike(moves);
    const score = (similar === false ? 1e6 : 0) + people.size * 100 + dist;
    all.push({ id, kind, moves, size: people.size, dist, similar, score, doubleDay });
  };

  // --- What the requester gives and may get back -----------------------------------------
  let gives: Unit[];
  let family: Family;
  let anchor: number;
  /** For each unit the requester gives, which (owner, unit) she may take back. */
  let wanted: (x: Unit) => { owner: PersonCtx; unit: Unit }[];

  if (req.kind === 'largar') {
    family = req.unit.family;
    anchor = req.unit.day;
    gives = [req.unit];
    const freeDays = req.dayOff ? new Set(req.unit.parts.map((p) => p.day)) : null;
    wanted = (x) =>
      others.flatMap((o) =>
        o.units
          // Same family on another day, or a different shift on the same day (e.g. her M for their T).
          .filter((y) => (y.family === family ? !sameDays(y, x) : y.day === x.day && y.family !== 'MT' && family !== 'MT'))
          .filter((y) => !req.days || req.days.has(y.day))
          .filter((y) => !freeDays || !y.parts.some((p) => freeDays.has(p.day)))
          .map((unit) => ({ owner: o, unit })),
      );
  } else {
    family = req.family;
    anchor = req.day;
    const targets = others.flatMap((o) =>
      o.units.filter((y) => y.family === family && y.day === req.day).map((unit) => ({ owner: o, unit })),
    );
    // On a day she already works (e.g. M when she asks for T) she may keep both, or hand that shift over.
    gives = me.units
      .filter((x) => x.family === family || (x.day === req.day && x.family !== 'MT' && family !== 'MT'))
      .filter((x) => !req.days || req.days.has(x.day));
    wanted = (x) => targets.filter((t) => (t.unit.family === x.family ? !sameDays(t.unit, x) : true));

    // "Ficar a dever": she just does the colleague's shift.
    for (const t of targets) {
      if (!withOk(t.owner.idx)) continue;
      if (verdict(me, [], [t.unit]) && verdict(t.owner, [t.unit], [])) add('favor', [{ from: t.owner.idx, to: me.idx, unit: t.unit }], 0);
    }
  }

  // --- Largar: colleague just covers ------------------------------------------------------
  if (req.kind === 'largar') {
    const x = req.unit;
    if (verdict(me, [x], [])) {
      for (const o of others) {
        if (!withOk(o.idx) || !couldTake(o, x)) continue;
        if (verdict(o, [], [x])) add('favor', [{ from: me.idx, to: o.idx, unit: x }], 0);
      }
    }
  }

  // --- Direta: two-way swap -----------------------------------------------------------------
  for (const x of gives) {
    for (const { owner: o, unit: y } of wanted(x)) {
      if (!withOk(o.idx) || !couldTake(o, x)) continue;
      if (!verdict(me, [x], [y]) || !verdict(o, [y], [x])) continue;
      // Giving a shift away and getting another on the same day is a fallback when dropping, so rank it last.
      const sameDay = req.kind === 'largar' && y.day === x.day;
      const dist = sameDay ? 50 : Math.abs((req.kind === 'largar' ? y.day : x.day) - anchor);
      add('direta', [{ from: me.idx, to: o.idx, unit: x }, { from: o.idx, to: me.idx, unit: y }], dist);
    }
  }

  // --- Indireta: chains me → B1 → … → Bk → me, all moving the same family -------------------
  const deadline = Date.now() + budget;
  let truncated = false;
  const byFamily = new Map(others.map((o) => [o.idx, o.units.filter((u) => u.family === family)]));

  const chainCount = () => all.filter((p) => p.kind === 'indireta').length;
  // Shorter chains first; only look for longer ones while there are too few good results.
  for (let size = 3; size <= maxPeople && !truncated && chainCount() < maxPerList; size++) {
    for (const x of gives) {
      if (x.family !== family) continue;
      // What she can take back, given she hands over x.
      const back = new Set<string>();
      for (const { owner, unit } of wanted(x)) {
        if (unit.family !== family) continue;
        if (verdict(me, [x], [unit])) back.add(`${owner.idx}|${unitKey(unit)}`);
      }
      if (!back.size) continue;
      const backOwners = new Set([...back.keys()].map((k) => Number(k.split('|')[0])));

      const chain: PersonCtx[] = [];
      const legs: Unit[] = [x];
      const dfs = (p: PersonCtx, incoming: Unit) => {
        if (truncated) return;
        if (Date.now() > deadline) { truncated = true; return; }
        chain.push(p);
        const last = chain.length + 1 === size;
        for (const y of byFamily.get(p.idx) ?? []) {
          if (sameDays(y, incoming)) continue;
          if (last && !back.has(`${p.idx}|${unitKey(y)}`)) continue;
          if (!verdict(p, [y], [incoming])) continue;
          legs.push(y);
          if (last) {
            const people = [me, ...chain];
            const moves = legs.map((u, i) => ({ from: people[i].idx, to: people[(i + 1) % people.length].idx, unit: u }));
            add('indireta', moves, Math.abs((req.kind === 'largar' ? y.day : x.day) - anchor));
          } else {
            const nextIsLast = chain.length + 2 === size;
            for (const q of others) {
              if (chain.includes(q) || (nextIsLast && !backOwners.has(q.idx)) || !couldTake(q, y)) continue;
              dfs(q, y);
            }
          }
          legs.pop();
        }
        chain.pop();
      };
      for (const b1 of others) if (couldTake(b1, x)) dfs(b1, x);
    }
  }

  all.sort((a, b) => a.score - b.score);
  const take = (kind: ProposalKind) => all.filter((p) => p.kind === kind).slice(0, maxPerList);
  return { direta: take('direta'), indireta: take('indireta'), dever: take('favor'), truncated };
}
