import { type Family, type Unit, unitKey } from './model';
import { type Ctx, type PersonCtx, type Relax, check } from './rules';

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
  /** Rule relaxations per person index (only people with at least one). */
  relax: { person: number; tags: Relax[] }[];
  /** People involved, including the requester. */
  size: number;
  /** Days between the requested day and the day the requester gets/gives in return. */
  dist: number;
  /**
   * When the requested day is a weekend or holiday: whether the day exchanged for it is one too.
   * `null` when the requested day is a weekday or there is no exchange day.
   */
  similar: boolean | null;
  score: number;
}

export type Request =
  | { kind: 'largar'; me: number; unit: Unit; days?: Set<number> }
  | { kind: 'quero'; me: number; day: number; family: Family; days?: Set<number> };

export interface Results {
  direta: Proposal[];
  favores: Proposal[];
  indireta: Proposal[];
  hardcore: Proposal[];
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
  const memo = new Map<string, ReturnType<typeof check>>();
  const verdict = (p: PersonCtx, outs: Unit[], ins: Unit[]) => {
    const k = `${p.idx}|${outs.map(unitKey).join(',')}|${ins.map(unitKey).join(',')}`;
    let v = memo.get(k);
    if (!v) { v = check(ctx, p, outs, ins); memo.set(k, v); }
    return v;
  };

  const restDay = (d: number) => ctx.schedule.days[d - 1].kind !== 'weekday';
  /** `other`: the day exchanged for the requested one (null when there is none, e.g. a favour). */
  const add = (kind: ProposalKind, moves: Move[], relaxBy: Map<number, Relax[]>, dist: number, other: number | null = null) => {
    const id = kind + ':' + moves.map((m) => `${m.from}>${m.to}:${unitKey(m.unit)}`).join('|');
    if (seen.has(id)) return;
    seen.add(id);
    const relax = [...relaxBy].filter(([, t]) => t.length).map(([person, tags]) => ({ person, tags }));
    const people = new Set(moves.flatMap((m) => [m.from, m.to]));
    const pen = relax.reduce((s, r) => s + r.tags.length * (r.person === me.idx ? 1 : 3), 0);
    // Weekend/holiday for weekend/holiday comes first, above everything else.
    // Dropping a shift but still working that same day doesn't free the weekend, so it never counts as similar.
    const similar = restDay(anchor) && other !== null ? restDay(other) && !(req.kind === 'largar' && other === anchor) : null;
    const score = (similar === false ? 1e6 : 0) + pen * 1000 + people.size * 100 + dist;
    all.push({ id, kind, moves, relax, size: people.size, dist, similar, score });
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
    wanted = (x) =>
      others.flatMap((o) =>
        o.units
          // Same family on another day, or a different shift on the same day (e.g. her M for their T).
          .filter((y) => (y.family === family ? !sameDays(y, x) : y.day === x.day && y.family !== 'MT' && family !== 'MT'))
          .filter((y) => !req.days || req.days.has(y.day))
          .map((unit) => ({ owner: o, unit })),
      );
  } else {
    family = req.family;
    anchor = req.day;
    const targets = others.flatMap((o) =>
      o.units.filter((y) => y.family === family && y.day === req.day).map((unit) => ({ owner: o, unit })),
    );
    gives = me.units
      .filter((x) => x.family === family || (x.day === req.day && x.family !== 'MT' && family !== 'MT'))
      .filter((x) => !req.days || req.days.has(x.day));
    wanted = (x) => targets.filter((t) => (t.unit.family === x.family ? !sameDays(t.unit, x) : true));

    // Hardcore "sem troca": she just does the colleague's shift.
    for (const t of targets) {
      const vm = verdict(me, [], [t.unit]);
      const vo = verdict(t.owner, [t.unit], []);
      if (vm.ok && vo.ok) add('favor', [{ from: t.owner.idx, to: me.idx, unit: t.unit }], new Map([[me.idx, vm.relax], [t.owner.idx, vo.relax]]), 0);
    }
  }

  // --- Largar: colleague just covers ------------------------------------------------------
  if (req.kind === 'largar') {
    const x = req.unit;
    const vm = verdict(me, [x], []);
    if (vm.ok) {
      for (const o of others) {
        if (!couldTake(o, x)) continue;
        const vo = verdict(o, [], [x]);
        if (vo.ok) add('favor', [{ from: me.idx, to: o.idx, unit: x }], new Map([[o.idx, vo.relax], [me.idx, vm.relax]]), 0);
      }
    }
  }

  // --- Direta: two-way swap -----------------------------------------------------------------
  for (const x of gives) {
    for (const { owner: o, unit: y } of wanted(x)) {
      if (!couldTake(o, x)) continue;
      const vm = verdict(me, [x], [y]);
      if (!vm.ok) continue;
      const vo = verdict(o, [y], [x]);
      if (!vo.ok) continue;
      // Giving a shift away and getting another on the same day is a fallback when dropping, so rank it last.
      const sameDay = req.kind === 'largar' && y.day === x.day;
      const dist = sameDay ? 50 : Math.abs((req.kind === 'largar' ? y.day : x.day) - anchor);
      const other = req.kind === 'largar' ? y.day : x.day;
      add('direta', [{ from: me.idx, to: o.idx, unit: x }, { from: o.idx, to: me.idx, unit: y }], new Map([[me.idx, vm.relax], [o.idx, vo.relax]]), dist, other);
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
      const back = new Map<string, Relax[]>();
      for (const { owner, unit } of wanted(x)) {
        if (unit.family !== family) continue;
        const v = verdict(me, [x], [unit]);
        if (v.ok) back.set(`${owner.idx}|${unitKey(unit)}`, v.relax);
      }
      if (!back.size) continue;
      const backOwners = new Set([...back.keys()].map((k) => Number(k.split('|')[0])));

      const chain: PersonCtx[] = [];
      const legs: Unit[] = [x];
      const relaxBy = new Map<number, Relax[]>();
      const dfs = (p: PersonCtx, incoming: Unit) => {
        if (truncated) return;
        if (Date.now() > deadline) { truncated = true; return; }
        chain.push(p);
        const last = chain.length + 1 === size;
        for (const y of byFamily.get(p.idx) ?? []) {
          if (sameDays(y, incoming)) continue;
          if (last && !back.has(`${p.idx}|${unitKey(y)}`)) continue;
          const v = verdict(p, [y], [incoming]);
          if (!v.ok) continue;
          relaxBy.set(p.idx, v.relax);
          legs.push(y);
          if (last) {
            const meRelax = back.get(`${p.idx}|${unitKey(y)}`);
            if (meRelax) {
              const people = [me, ...chain];
              const moves = legs.map((u, i) => ({ from: people[i].idx, to: people[(i + 1) % people.length].idx, unit: u }));
              const dist = Math.abs((req.kind === 'largar' ? y.day : x.day) - anchor);
              add('indireta', moves, new Map([...relaxBy, [me.idx, meRelax]]), dist, req.kind === 'largar' ? y.day : x.day);
            }
          } else {
            const nextIsLast = chain.length + 2 === size;
            for (const q of others) {
              if (chain.includes(q) || (nextIsLast && !backOwners.has(q.idx)) || !couldTake(q, y)) continue;
              dfs(q, y);
            }
          }
          legs.pop();
          relaxBy.delete(p.idx);
        }
        chain.pop();
      };
      for (const b1 of others) if (couldTake(b1, x)) dfs(b1, x);
    }
  }

  all.sort((a, b) => a.score - b.score);
  const relaxed = (p: Proposal) => p.relax.length > 0;
  const take = (f: (p: Proposal) => boolean) => all.filter(f).slice(0, maxPerList);
  return {
    direta: take((p) => p.kind === 'direta' && !relaxed(p)),
    favores: take((p) => p.kind === 'favor' && !relaxed(p) && req.kind === 'largar'),
    indireta: take((p) => p.kind === 'indireta' && !relaxed(p)),
    hardcore: take((p) => relaxed(p) || (p.kind === 'favor' && req.kind === 'quero')),
    truncated,
  };
}
