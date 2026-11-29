import { evaluate } from "./cards";
export const SMALL = 10,
  BIG = 20,
  BUY_IN = 2000;
export const names = ["你", "Vesper", "Silas", "Margo", "Lucien", "Knox"];
export const streets = ["翻牌前", "翻牌", "转牌", "河牌"];
export type Action = { type: "fold" | "call" } | { type: "raise"; to: number };
export interface Seat {
  stack: number;
  hole: number[];
  folded: boolean;
  bet: number;
  total: number;
  actedAt: number | null;
  last: string;
}
export interface Entry {
  who: number | null;
  text: string;
  street: number;
}
export interface Award {
  size: number;
  winners: number[];
  refund: boolean;
}
export interface Game {
  seats: Seat[];
  hand: number;
  button: number;
  sb: number;
  bb: number;
  actor: number;
  deck: number[];
  board: number[];
  street: number;
  target: number;
  increment: number;
  done: boolean;
  showdown: boolean;
  awards: Award[];
  payouts: number[];
  log: Entry[];
}
export const pot = (g: Game) => g.seats.reduce((n, s) => n + s.total, 0);
function next(g: Game, after: number, match: (s: Seat) => boolean) {
  for (let i = 1; i <= g.seats.length; i++) {
    const id = (after + i) % g.seats.length;
    if (match(g.seats[id])) return id;
  }
  return -1;
}
const live = (s: Seat) => !s.folded;
const capable = (s: Seat) => !s.folded && s.stack > 0;
function record(g: Game, who: number | null, text: string) {
  g.log.push({ who, text, street: g.street });
  if (who !== null) g.seats[who].last = text;
}
function pay(s: Seat, amount: number) {
  s.stack -= amount;
  s.bet += amount;
  s.total += amount;
}
export function limits(g: Game) {
  const s = g.seats[g.actor];
  const call = Math.min(s.stack, Math.max(0, g.target - s.bet));
  const max = s.stack + s.bet,
    min = g.target + g.increment;
  const reopened = s.actedAt === null || g.target - s.actedAt >= g.increment;
  const mayRaise =
    reopened &&
    max > g.target &&
    g.seats.some((other, i) => i !== g.actor && capable(other));
  return { call, max, min: Math.min(min, max), mayRaise };
}
export function distribute(seats: Seat[], button: number, board: number[]) {
  const payouts = seats.map(() => 0),
    awards: Award[] = [];
  const levels = [...new Set(seats.map((s) => s.total).filter(Boolean))].sort(
    (a, b) => a - b,
  );
  const scores = seats.map((s) =>
    live(s) ? evaluate([...s.hole, ...board]) : -1,
  );
  let previous = 0;
  for (const level of levels) {
    const contributors = seats
      .map((s, i) => (s.total >= level ? i : -1))
      .filter((i) => i >= 0);
    const size = (level - previous) * contributors.length;
    previous = level;
    const eligible = contributors.filter((i) => live(seats[i]));
    const best = Math.max(...eligible.map((i) => scores[i]));
    const winners = eligible.filter((i) => scores[i] === best);
    winners.sort(
      (a, b) =>
        ((a - button - 1 + seats.length) % seats.length) -
        ((b - button - 1 + seats.length) % seats.length),
    );
    winners.forEach((i, index) => {
      payouts[i] +=
        Math.floor(size / winners.length) +
        (index < size % winners.length ? 1 : 0);
    });
    awards.push({ size, winners, refund: contributors.length === 1 });
  }
  return { payouts, awards };
}
function finish(g: Game) {
  const left = g.seats.flatMap((s, i) => (live(s) ? [i] : []));
  g.done = true;
  g.actor = -1;
  g.showdown = left.length > 1;
  if (g.showdown) Object.assign(g, distribute(g.seats, g.button, g.board));
  else {
    g.payouts[left[0]] = pot(g);
    g.awards = [{ size: pot(g), winners: left, refund: false }];
  }
  g.payouts.forEach((n, i) => {
    g.seats[i].stack += n;
  });
  for (const [i, n] of g.payouts.entries()) if (n) record(g, i, "收回 " + n);
}
function advance(g: Game, after: number) {
  while (true) {
    if (g.seats.filter(live).length === 1) {
      finish(g);
      return;
    }
    const active = g.seats.filter(capable);
    if (active.length === 1) {
      // No further bet can be contested. Only match actual live contributions.
      g.target = Math.min(
        g.target,
        Math.max(
          ...g.seats
            .filter((s) => s !== active[0] && live(s))
            .map((s) => s.bet),
        ),
      );
    }
    const needs = (s: Seat) =>
      capable(s) &&
      (s.bet < g.target || (active.length > 1 && s.actedAt === null));
    const actor = next(g, after, needs);
    if (actor >= 0) {
      g.actor = actor;
      return;
    }
    if (g.street === 3) {
      finish(g);
      return;
    }
    g.street++;
    g.deck.pop();
    for (let i = 0; i < (g.street === 1 ? 3 : 1); i++)
      g.board.push(g.deck.pop()!);
    for (const s of g.seats) {
      s.bet = 0;
      s.actedAt = null;
      if (capable(s)) s.last = "";
    }
    g.target = 0;
    g.increment = BIG;
    after = g.button;
    record(g, null, streets[g.street]);
  }
}
export function startHand(deck: number[], prev?: Game): Game {
  if (prev && (!prev.done || prev.seats.filter((s) => s.stack > 0).length < 2))
    throw Error("牌局尚未就绪");
  const seats = names.map((_, i): Seat => {
    const stack = prev?.seats[i].stack ?? BUY_IN;
    return {
      stack,
      hole: [],
      folded: stack === 0,
      bet: 0,
      total: 0,
      actedAt: null,
      last: stack === 0 ? "离桌" : "",
    };
  });
  const g: Game = {
    seats,
    hand: (prev?.hand ?? 0) + 1,
    button: 3,
    sb: 0,
    bb: 0,
    actor: 0,
    deck: [...deck],
    board: [],
    street: 0,
    target: BIG,
    increment: BIG,
    done: false,
    showdown: false,
    awards: [],
    payouts: seats.map(() => 0),
    log: [],
  };
  if (prev) g.button = next(g, prev.button, live);
  g.sb = seats.filter(live).length === 2 ? g.button : next(g, g.button, live);
  g.bb = next(g, g.sb, live);
  if (prev && seats.filter(live).length === 2) {
    // The surviving big blind advances even when the third player just busted.
    g.bb = next(g, prev.bb, live);
    g.sb = g.button = next(g, g.bb, live);
  }
  for (let round = 0; round < 2; round++) {
    let i = next(g, g.button, live);
    do {
      seats[i].hole.push(g.deck.pop()!);
      i = next(g, i, live);
    } while (i !== next(g, g.button, live));
  }
  for (const [i, blind, label] of [
    [g.sb, SMALL, "小盲"],
    [g.bb, BIG, "大盲"],
  ] as const) {
    const amount = Math.min(seats[i].stack, blind);
    pay(seats[i], amount);
    record(g, i, label + " " + amount);
  }
  advance(g, g.bb);
  return g;
}
export function apply(g: Game, actor: number, action: Action): Game {
  if (g.done || actor !== g.actor) throw Error("未轮到该座位");
  const l = limits(g);
  const state = structuredClone(g),
    s = state.seats[actor];
  let label = "";
  if (action.type === "fold") {
    s.folded = true;
    label = "弃牌";
  } else if (action.type === "call") {
    pay(s, l.call);
    label = l.call ? "跟注 " + l.call : "过牌";
  } else if (action.type === "raise") {
    if (
      !l.mayRaise ||
      !Number.isInteger(action.to) ||
      action.to < l.min ||
      action.to > l.max
    )
      throw Error("无效加注额");
    const delta = action.to - state.target;
    state.increment = Math.max(state.increment, delta);
    pay(s, action.to - s.bet);
    label = (state.target ? "加注至 " : "下注 ") + action.to;
    state.target = action.to;
  } else throw Error("无效行动");
  s.actedAt = state.target;
  if (!s.stack && !s.folded) label = "全下 · " + label;
  record(state, actor, label);
  advance(state, actor);
  return state;
}
