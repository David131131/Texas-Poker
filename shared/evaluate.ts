/* ============================================================
   牌型评估：7 张选最强 5 张
   返回可比较的 (cat, kickers)，cat 越大越强
   cat: 0 高牌 1 一对 2 两对 3 三条 4 顺子
        5 同花 6 葫芦 7 四条 8 同花顺 9 皇家同花顺
   ============================================================ */

import { rankOf, suitOf, type Card } from './types'

export interface HandValue {
  cat: number
  kickers: number[]
  name: string
}

const CAT_NAMES = [
  '高牌', '一对', '两对', '三条', '顺子', '同花', '葫芦', '四条', '同花顺', '皇家同花顺',
]

/** 从一组点数中找出最大顺子的顶张；无顺子返回 null。A 可作 1 组成 A-2-3-4-5 */
export function straightHigh(ranks: number[]): number | null {
  const set = new Set(ranks)
  if (set.has(14)) set.add(1)
  const arr = [...set].sort((a, b) => b - a)
  let run = 1
  for (let i = 1; i < arr.length; i++) {
    if (arr[i] === arr[i - 1] - 1) {
      run++
      if (run >= 5) return arr[i - 4]
    } else {
      run = 1
    }
  }
  return null
}

export function evaluate7(cards: Card[]): HandValue {
  const ranks = cards.map(rankOf)
  const bySuit: number[][] = [[], [], [], []]
  for (const c of cards) bySuit[suitOf(c)].push(rankOf(c))

  // ---- 同花 / 同花顺 ----
  let flushSuit = -1
  for (let s = 0; s < 4; s++) if (bySuit[s].length >= 5) flushSuit = s

  if (flushSuit >= 0) {
    const sfHigh = straightHigh(bySuit[flushSuit])
    if (sfHigh !== null) {
      const cat = sfHigh === 14 ? 9 : 8
      return { cat, kickers: [sfHigh], name: CAT_NAMES[cat] }
    }
  }

  // ---- 点数分组 ----
  const counts = new Map<number, number>()
  for (const r of ranks) counts.set(r, (counts.get(r) ?? 0) + 1)
  const groups = [...counts.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0])

  const quadRank = groups.find((g) => g[1] === 4)?.[0]
  if (quadRank !== undefined) {
    const kicker = Math.max(...ranks.filter((r) => r !== quadRank))
    return { cat: 7, kickers: [quadRank, kicker], name: '四条' }
  }

  const tripRanks = groups.filter((g) => g[1] >= 3).map((g) => g[0])
  const pairRanks = groups.filter((g) => g[1] >= 2).map((g) => g[0])

  if (tripRanks.length >= 2) {
    return { cat: 6, kickers: [tripRanks[0], tripRanks[1]], name: '葫芦' }
  }
  if (tripRanks.length === 1) {
    const pair = pairRanks.filter((r) => r !== tripRanks[0]).sort((a, b) => b - a)[0]
    if (pair !== undefined) {
      return { cat: 6, kickers: [tripRanks[0], pair], name: '葫芦' }
    }
  }

  if (flushSuit >= 0) {
    const flushRanks = [...bySuit[flushSuit]].sort((a, b) => b - a).slice(0, 5)
    return { cat: 5, kickers: flushRanks, name: '同花' }
  }

  const stHigh = straightHigh(ranks)
  if (stHigh !== null) return { cat: 4, kickers: [stHigh], name: '顺子' }

  if (tripRanks.length === 1) {
    const kickers = ranks
      .filter((r) => r !== tripRanks[0])
      .sort((a, b) => b - a)
      .slice(0, 2)
    return { cat: 3, kickers: [tripRanks[0], ...kickers], name: '三条' }
  }

  const sortedPairs = [...pairRanks].sort((a, b) => b - a)
  if (sortedPairs.length >= 2) {
    const [hi, lo] = sortedPairs
    const kicker = Math.max(...ranks.filter((r) => r !== hi && r !== lo))
    return { cat: 2, kickers: [hi, lo, kicker], name: '两对' }
  }

  if (sortedPairs.length === 1) {
    const kickers = ranks
      .filter((r) => r !== sortedPairs[0])
      .sort((a, b) => b - a)
      .slice(0, 3)
    return { cat: 1, kickers: [sortedPairs[0], ...kickers], name: '一对' }
  }

  return {
    cat: 0,
    kickers: [...ranks].sort((a, b) => b - a).slice(0, 5),
    name: '高牌',
  }
}

/** >0 表示 a 更强 */
export function compareHands(a: HandValue, b: HandValue): number {
  if (a.cat !== b.cat) return a.cat - b.cat
  const n = Math.max(a.kickers.length, b.kickers.length)
  for (let i = 0; i < n; i++) {
    const x = a.kickers[i] ?? 0
    const y = b.kickers[i] ?? 0
    if (x !== y) return x - y
  }
  return 0
}

/** 中文可读的牌型描述，附带关键张，例："两对 K / 9，踢脚 A" */
export function describeHand(h: HandValue): string {
  const { cat, kickers } = h
  const L = (r: number) => (r === 14 ? 'A' : r === 13 ? 'K' : r === 12 ? 'Q' : r === 11 ? 'J' : String(r))
  switch (cat) {
    case 9: return '皇家同花顺'
    case 8: return `同花顺 ${L(kickers[0])} 高`
    case 7: return `四条 ${L(kickers[0])}`
    case 6: return `葫芦 ${L(kickers[0])} 带 ${L(kickers[1])}`
    case 5: return `同花 ${L(kickers[0])} 高`
    case 4: return `顺子 ${L(kickers[0])} 高`
    case 3: return `三条 ${L(kickers[0])}`
    case 2: return `两对 ${L(kickers[0])} / ${L(kickers[1])}`
    case 1: return `一对 ${L(kickers[0])}`
    default: return `高牌 ${L(kickers[0])}`
  }
}
