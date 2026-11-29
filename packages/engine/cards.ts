// Cards 0..51 are grouped by suit, with ranks 2..A within each suit.
export const suitMarks = ["♠", "♥", "♣", "♦"];
export const rankMarks = "23456789TJQKA";
export const rankOf = (card: number) => (card % 13) + 2;
export const suitOf = (card: number) => Math.floor(card / 13);
export const cardName = (card: number) =>
  (rankOf(card) === 10 ? "10" : rankMarks[card % 13]) + suitMarks[suitOf(card)];
export const deck52 = () => Array.from({ length: 52 }, (_, i) => i);
export function shuffledDeck() {
  const deck = deck52();
  const sample = new Uint32Array(1);
  for (let i = 51; i > 0; i--) {
    const limit = 2 ** 32 - (2 ** 32 % (i + 1));
    do {
      crypto.getRandomValues(sample);
    } while (sample[0] >= limit);
    const j = sample[0] % (i + 1);
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

export const handNames = [
  "高牌",
  "一对",
  "两对",
  "三条",
  "顺子",
  "同花",
  "葫芦",
  "四条",
  "同花顺",
];
const straightHigh = (mask: number) => {
  if (mask & (1 << 14)) mask |= 2;
  for (let high = 14; high >= 5; high--)
    if (((mask >> (high - 4)) & 31) === 31) return high;
  return 0;
};
function packed(category: number, ranks: number[]) {
  let score = category;
  for (let i = 0; i < 5; i++) score = score * 15 + (ranks[i] ?? 0);
  return score;
}
export const categoryOf = (score: number) => Math.floor(score / 15 ** 5);
export function evaluate(cards: number[]) {
  const counts = Array<number>(15).fill(0);
  const suits: number[][] = [[], [], [], []];
  let mask = 0;
  for (const card of cards) {
    const r = rankOf(card);
    counts[r]++;
    mask |= 1 << r;
    suits[suitOf(card)].push(r);
  }
  const flush = suits.find((ranks) => ranks.length >= 5)?.sort((a, b) => b - a);
  if (flush) {
    const straight = straightHigh(
      flush.reduce((bits, r) => bits | (1 << r), 0),
    );
    if (straight) return packed(8, [straight]);
  }
  const ranks = Array.from({ length: 13 }, (_, i) => 14 - i).filter(
    (r) => counts[r],
  );
  const quad = ranks.find((r) => counts[r] === 4);
  if (quad)
    return packed(7, [quad, ...ranks.filter((r) => r !== quad).slice(0, 1)]);
  const trips = ranks.find((r) => counts[r] >= 3);
  const pairs = ranks.filter((r) => counts[r] >= 2 && r !== trips);
  if (trips && pairs.length) return packed(6, [trips, pairs[0]]);
  if (flush) return packed(5, flush);
  const straight = straightHigh(mask);
  if (straight) return packed(4, [straight]);
  if (trips)
    return packed(3, [trips, ...ranks.filter((r) => r !== trips).slice(0, 2)]);
  if (pairs.length >= 2)
    return packed(2, [
      pairs[0],
      pairs[1],
      ...ranks.filter((r) => !pairs.slice(0, 2).includes(r)).slice(0, 1),
    ]);
  if (pairs.length)
    return packed(1, [
      pairs[0],
      ...ranks.filter((r) => r !== pairs[0]).slice(0, 3),
    ]);
  return packed(0, ranks);
}
