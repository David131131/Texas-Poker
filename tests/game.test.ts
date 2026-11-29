import { describe, it, expect } from "vitest";
import {
  categoryOf,
  deck52,
  evaluate,
  rankMarks,
} from "../packages/engine/cards";
import {
  apply,
  BIG,
  BUY_IN,
  distribute,
  limits,
  pot,
  startHand,
  type Game,
  type Seat,
} from "../packages/engine/game";
import { chooseAction, equity } from "../packages/engine/bot";
const cards = (str: string) =>
  str
    .split(" ")
    .map((s) => "shcd".indexOf(s[1]) * 13 + rankMarks.indexOf(s[0]));
const score = (str: string) => evaluate(cards(str));
const seat = (hole: string, total: number, folded = false): Seat => ({
  hole: cards(hole),
  total,
  folded,
  bet: 0,
  stack: 0,
  actedAt: null,
  last: "",
});
describe("best five of seven", () => {
  it.each([
    ["As Kh Qd Js 9h 3h 2d", 0],
    ["As Ah 2d 4d 5h 8s 9c", 1],
    ["As Ac 5h 5s 2c 7d Kh", 2],
    ["As Ac Ah 4s 7c 9d Kh", 3],
    ["As 2c 3d 4h 5c Qd Ks", 4],
    ["As Js 9s 4s 2s 5h Kc", 5],
    ["As Ac Ah Ks Kc Kh 3s", 6],
    ["As Ac Ah Ad 4s 3s Kc", 7],
    ["As 2s 3s 4s 5s Kh Qd", 8],
  ])("%s has category %i", (hand, cat) =>
    expect(categoryOf(score(String(hand)))).toBe(cat),
  );
  it.each([
    ["2s 3d 4h 5d 6c", "As 2c 3h 4s 5s"],
    ["Ah Ad Ks Qc Jh", "Ac As Kh Qd Tc"],
    ["Ah Ad Ks Kc Qh", "Ac As Kh Kd Jc"],
    ["As Ad Ac Kh Kc Qs Qc", "Ks Kh Kd Ah Ac Qs Qc"],
    ["Qs Ts 9s 8s 6s 5s 4s", "Qh Th 9h 8h 5h 4h 2h"],
    ["Js Jd Jc Jh As", "Jc Js Jh Jd Ks"],
  ])("orders %s over %s", (a, b) => expect(score(a)).toBeGreaterThan(score(b)));
  it("ignores unused cards", () =>
    expect(score("As Ks Qs Js Ts 2h 3c")).toBe(score("As Ks Qs Js Ts 8h 9c")));
});
describe("money and turn order", () => {
  it("splits main, side and unmatched chips with folded money included", () => {
    const seats = [
      seat("As Ah", 50),
      seat("Ks Kh", 100),
      seat("Qs Qh", 140),
      seat("Js Jh", 100, true),
    ];
    expect(distribute(seats, 0, cards("2d 4s 6h 8d Tc")).payouts).toEqual([
      200, 150, 40, 0,
    ]);
  });
  it("pays odd chips clockwise from the button", () => {
    const seats = [seat("Js Jh", 9, true), seat("As Ah", 9), seat("Ac Ad", 9)];
    expect(distribute(seats, 1, cards("2d 4s 6h 8d Tc")).payouts).toEqual([
      0, 13, 14,
    ]);
  });
  it("rejects out-of-turn, under-minimum, fractional and over-stack bets without mutation", () => {
    const g = startHand(deck52());
    expect([g.actor, g.sb, g.bb, pot(g)]).toEqual([0, 4, 5, 30]);
    expect(() => apply(g, 1, { type: "call" })).toThrow();
    for (const to of [39, 40.5, 2001, NaN])
      expect(() => apply(g, 0, { type: "raise", to })).toThrow();
    expect(g.seats[0].stack).toBe(BUY_IN);
    const next = apply(g, 0, { type: "raise", to: 60 });
    expect(limits(next).min).toBe(100);
  });
  it("does not reopen after a short raise, but multiple short raises can reopen", () => {
    function run(stack2: number) {
      let g = startHand(deck52());
      g.seats[1].stack = 55;
      g.seats[2].stack = stack2;
      g = apply(g, 0, { type: "raise", to: 40 });
      g = apply(g, 1, { type: "raise", to: 55 });
      g =
        stack2 > 55
          ? apply(g, 2, { type: "raise", to: stack2 })
          : apply(g, 2, { type: "call" });
      for (let i = 3; i <= 5; i++) g = apply(g, i, { type: "call" });
      return limits(g);
    }
    expect(run(55).mayRaise).toBe(false);
    expect(run(60).mayRaise).toBe(true);
  });
  it("gives the big blind an option and rotates heads-up action", () => {
    let g = startHand(deck52());
    while (!g.done) g = apply(g, g.actor, { type: "call" });
    expect(g.board.length).toBe(5);
    expect(g.showdown).toBe(true);
    expect(g.log.filter((e) => e.street === 0).at(-1)).toMatchObject({
      who: 5,
      text: "过牌",
    });
    g.seats.forEach((s, i) => {
      s.stack = i === 2 || i === 5 ? 100 : 0;
    });
    g = startHand(deck52(), g);
    expect([g.bb, g.button, g.actor]).toEqual([2, 5, 5]);
    g = apply(g, g.actor, { type: "call" });
    g = apply(g, g.actor, { type: "call" });
    expect([g.street, g.actor]).toEqual([1, 2]);
  });
  it("does not require a phantom call against a short big blind", () => {
    const prev = startHand(deck52());
    prev.done = true;
    prev.seats.forEach((s, i) => {
      s.stack = i === 5 ? 100 : i === 2 ? 4 : 0;
    });
    const g = startHand(deck52(), prev);
    expect(g.done).toBe(true);
    expect(pot(g)).toBe(14);
    expect(g.seats.reduce((t, s) => t + s.stack, 0)).toBe(104);
  });
  it("preserves chips across 10,000 reproducible random hands", () => {
    let seed = 123789;
    const random = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 2 ** 32;
    };
    let previous: Game | undefined;
    for (let n = 0; n < 10000; n++) {
      const deck = deck52();
      for (let i = 51; i > 0; i--) {
        const j = Math.floor(random() * (i + 1));
        [deck[i], deck[j]] = [deck[j], deck[i]];
      }
      let g = startHand(deck, previous),
        actions = 0;
      while (!g.done) {
        const l = limits(g),
          r = random();
        g = apply(
          g,
          g.actor,
          l.mayRaise && r < 0.24
            ? {
                type: "raise",
                to:
                  r < 0.11
                    ? l.max
                    : Math.min(l.max, l.min + Math.floor(random() * 8) * BIG),
              }
            : { type: l.call && r > 0.76 ? "fold" : "call" },
        );
        if (++actions > 150) throw Error("betting loop");
      }
      if (
        g.payouts.reduce((a, b) => a + b, 0) !== pot(g) ||
        g.seats.some((s) => s.stack < 0) ||
        g.seats.reduce((t, s) => t + s.stack, 0) !== 6 * BUY_IN
      )
        throw Error("chips lost in hand " + n);
      previous = g.seats.filter((s) => s.stack > 0).length >= 2 ? g : undefined;
    }
  }, 60000);
});
describe("local opponents", () => {
  it("recognizes an unbeatable hand and board ties", () => {
    expect(equity(cards("As Ks"), cards("Qs Js Ts 4h 2h"), 5, 24)).toBe(1);
    expect(equity(cards("2s 3s"), cards("Ah Kh Qh Jh Th"), 5, 24)).toBeCloseTo(
      1 / 6,
    );
  });
  it("finishes real AI hands using legal moves", () => {
    for (let n = 0; n < 5; n++) {
      let g = startHand(deck52());
      while (!g.done) g = apply(g, g.actor, chooseAction(g));
      expect(g.payouts.reduce((a, b) => a + b, 0)).toBe(pot(g));
    }
  });
});
