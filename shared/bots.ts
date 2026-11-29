/* ============================================================
   AI 对手：轻量启发式
   - 翻前用起手牌评分，翻后用牌型强度 + 听牌 + 底池赔率
   - 每个座位有稳定的人格（松紧/激进度/诈唬率），避免六个人打成一个样
   ============================================================ */

import { legalActions, potTotal, type LegalActions, type Rng, type Table } from './engine'
import { evaluate7 } from './evaluate'
import { rankOf, type Action, type Card } from './types'

export interface BotProfile {
  /** 1 = 极凶，0 = 极保守 */
  aggression: number
  /** 0..1，越大越不爱弃牌 */
  looseness: number
  /** 无牌也下注的概率 */
  bluff: number
  name: string
}

const PERSONAS: BotProfile[] = [
  { name: 'Vesper', aggression: 0.72, looseness: 0.55, bluff: 0.10 },
  { name: 'Kuroba', aggression: 0.38, looseness: 0.35, bluff: 0.04 },
  { name: 'Marlowe', aggression: 0.55, looseness: 0.62, bluff: 0.12 },
  { name: 'Solene', aggression: 0.45, looseness: 0.48, bluff: 0.07 },
  { name: 'Dorian', aggression: 0.66, looseness: 0.70, bluff: 0.16 },
]

export function botProfile(seat: number): BotProfile {
  return PERSONAS[seat % PERSONAS.length]
}

const CAT_BASE = [0.10, 0.36, 0.56, 0.70, 0.79, 0.85, 0.91, 0.96, 0.99, 1.0]

function preflopStrength(hole: Card[]): number {
  if (hole.length < 2) return 0
  const [a, b] = hole.map(rankOf).sort((x, y) => y - x)
  const suited = (hole[0] & 3) === (hole[1] & 3)
  if (a === b) return Math.min(0.95, 0.50 + ((a - 2) / 12) * 0.45)

  let s = 0.08 + ((a - 2) / 12) * 0.44 + ((b - 2) / 12) * 0.26
  if (suited) s += 0.07
  const gap = a - b
  if (gap <= 2) s += 0.06
  else if (gap <= 4) s += 0.02
  return Math.min(0.90, s)
}

function flushDraw(cards: Card[]): boolean {
  const counts = [0, 0, 0, 0]
  for (const c of cards) counts[c & 3]++
  return counts.some((n) => n === 4)
}

function straightDraw(cards: Card[]): boolean {
  const set = new Set(cards.map(rankOf))
  if (set.has(14)) set.add(1)
  const ranks = [...set].sort((a, b) => a - b)
  let best = 0
  for (let low = 1; low <= 10; low++) {
    let present = 0
    for (let r = low; r < low + 5; r++) if (set.has(r)) present++
    if (present === 4) best = Math.max(best, 1)
  }
  return best > 0 && ranks.length >= 4
}

function postflopStrength(hole: Card[], board: Card[]): number {
  const cards = [...hole, ...board]
  if (cards.length < 5) return 0
  const v = evaluate7(cards)
  const kicker = ((v.kickers[0] ?? 2) - 2) / 12
  let s = CAT_BASE[v.cat] + kicker * 0.05
  if (v.cat <= 1) {
    if (flushDraw(cards)) s += 0.07
    if (straightDraw(cards)) s += 0.05
  }
  return Math.min(0.99, s)
}

function handStrength(t: Table, seat: number): number {
  const p = t.players[seat]
  if (t.board.length === 0) return preflopStrength(p.hole)
  return postflopStrength(p.hole, t.board)
}

function sizedRaise(t: Table, legal: LegalActions, factor: number): number {
  const pot = potTotal(t)
  const extra = Math.max(t.config.bb, Math.round(pot * factor))
  let to = t.currentBet + extra
  if (to > legal.maxRaiseTo) to = legal.maxRaiseTo
  if (to < legal.minRaiseTo) to = legal.minRaiseTo
  // 取整到 5 的倍数，再夹回合法区间
  to = Math.round(to / 5) * 5
  if (to > legal.maxRaiseTo) to = legal.maxRaiseTo
  if (to < legal.minRaiseTo) to = legal.minRaiseTo
  return to
}

export function decideBotAction(t: Table, seat: number, rng: Rng = Math.random): Action | null {
  const legal = legalActions(t, seat)
  if (!legal) return null

  const profile = botProfile(seat)
  const strength = handStrength(t, seat) * (0.85 + profile.looseness * 0.3)
  const pot = potTotal(t)
  const toCall = legal.callAmount
  const potOdds = toCall > 0 ? toCall / (pot + toCall) : 0
  const bluffing = rng() < profile.bluff

  // 无对子也要能偷池：强度低于阈值时偶尔诈唬
  const aggressionRoll = rng()

  if (toCall <= 0) {
    if (legal.raise) {
      const wantsValue = strength > 0.50 - profile.aggression * 0.08
      if (wantsValue && aggressionRoll < 0.50 + strength * 0.45) {
        return { kind: 'raise', amount: sizedRaise(t, legal, 0.45 + rng() * 0.3) }
      }
    }
    if (bluffing && legal.raise) {
      return { kind: 'raise', amount: sizedRaise(t, legal, 0.5) }
    }
    return { kind: 'check' }
  }

  // 面对下注
  const required = Math.max(0.05, potOdds * (1.05 - profile.looseness * 0.35))

  if (strength < required && !bluffing) {
    // 极便宜时用弱牌看一手
    if (toCall <= pot * 0.06 && rng() < profile.looseness * 0.5) return { kind: 'call' }
    return { kind: 'fold' }
  }

  if (legal.raise) {
    if (strength > 0.86 && rng() < 0.35) return { kind: 'allin' }
    if (strength > 0.70 && rng() < 0.30 + profile.aggression * 0.45) {
      return { kind: 'raise', amount: sizedRaise(t, legal, 0.55 + rng() * 0.35) }
    }
    if (bluffing && rng() < 0.25) {
      return { kind: 'raise', amount: sizedRaise(t, legal, 0.6) }
    }
  }

  return { kind: 'call' }
}
