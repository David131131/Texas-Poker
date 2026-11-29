import { deck52, evaluate } from "./cards";
import { BIG, limits, pot, type Action, type Game } from "./game";

export function equity(
  hole: number[],
  board: number[],
  opponents: number,
  trials = 96,
) {
  const unseen = deck52().filter(
    (c) => !hole.includes(c) && !board.includes(c),
  );
  let wins = 0;
  for (let t = 0; t < trials; t++) {
    let end = unseen.length;
    const draw = () => {
      const index = Math.floor(Math.random() * end);
      end--;
      [unseen[end], unseen[index]] = [unseen[index], unseen[end]];
      return unseen[end];
    };
    const runout = [...board];
    while (runout.length < 5) runout.push(draw());
    const ours = evaluate([...hole, ...runout]);
    let ties = 1,
      lost = false;
    for (let i = 0; i < opponents; i++) {
      const theirs = evaluate([draw(), draw(), ...runout]);
      if (theirs > ours) {
        lost = true;
        break;
      }
      if (theirs === ours) ties++;
    }
    if (!lost) wins += 1 / ties;
  }
  return wins / trials;
}
export function chooseAction(g: Game): Action {
  const id = g.actor,
    l = limits(g),
    rivals = g.seats.filter((s) => !s.folded).length - 1;
  const win = equity(g.seats[id].hole, g.board, rivals);
  const risk = [0, 0.06, -0.02, 0.015, 0.04, -0.04][id];
  const price = l.call / (pot(g) + l.call || 1);
  const confidence = win + risk + (Math.random() - 0.5) * 0.08;
  const bluff = Math.random() < 0.045 + risk / 3;
  if (
    l.mayRaise &&
    (confidence > Math.max(0.49, 1 / (rivals + 1) + 0.15) || bluff) &&
    Math.random() < 0.66
  ) {
    const amount =
      g.target +
      Math.max(
        g.increment,
        Math.round(((pot(g) + l.call) * (0.42 + Math.random() * 0.35)) / BIG) *
          BIG,
      );
    return { type: "raise", to: Math.min(l.max, Math.max(l.min, amount)) };
  }
  return { type: l.call && confidence + 0.045 < price ? "fold" : "call" };
}
