/* ============================================================
   牌与状态的共享类型定义
   卡牌编码：card = (rank << 2) | suit
   rank: 2..14 (14 = A)  suit: 0=♠ 1=♥ 2=♦ 3=♣
   ============================================================ */

export type Card = number

export const SUIT_CHARS = ['♠', '♥', '♦', '♣'] as const
export const RANK_CHARS: Record<number, string> = {
  2: '2', 3: '3', 4: '4', 5: '5', 6: '6', 7: '7', 8: '8', 9: '9',
  10: '10', 11: 'J', 12: 'Q', 13: 'K', 14: 'A',
}

export const makeCard = (rank: number, suit: number): Card => (rank << 2) | suit
export const rankOf = (c: Card): number => c >> 2
export const suitOf = (c: Card): number => c & 3
export const cardLabel = (c: Card): string => RANK_CHARS[rankOf(c)] + SUIT_CHARS[suitOf(c)]
export const isRedCard = (c: Card): boolean => suitOf(c) === 1 || suitOf(c) === 2

/** 52 张牌，升序 */
export function fullDeck(): Card[] {
  const deck: Card[] = []
  for (let s = 0; s < 4; s++) for (let r = 2; r <= 14; r++) deck.push(makeCard(r, s))
  return deck
}

/* ------------------------------ 游戏状态 ------------------------------ */

export type Street = 'preflop' | 'flop' | 'turn' | 'river' | 'showdown'

export type ActionKind = 'fold' | 'check' | 'call' | 'raise' | 'allin'

export interface Action {
  kind: ActionKind
  /** raise 时表示"加注到"的总额（本街累计投入），单位：筹码 */
  amount?: number
}

export interface Player {
  seat: number
  name: string
  isBot: boolean
  /** 本局开始时余额 */
  stack: number
  /** 本街已投入 */
  bet: number
  /** 本局累计投入（用于边池） */
  totalBet: number
  folded: boolean
  allIn: boolean
  hole: Card[]
  lastAction: string | null
  /** 本局首次行动前为 true（用于记录是否已行动） */
  inHand: boolean
  /** 本街是否已行动过 */
  acted: boolean
  /** 因"不足额 all-in 不重开加注"而被禁止再加注 */
  cannotRaise: boolean
}

export interface Pot {
  amount: number
  /** 有资格争夺该池的座位 */
  eligible: number[]
}

export interface LogEntry {
  id: number
  text: string
  kind: 'deal' | 'action' | 'street' | 'result' | 'system'
}

export interface WinnerInfo {
  seat: number
  amount: number
  hand?: string
}

export interface ShowdownInfo {
  seat: number
  cards: Card[]
  hand: string
}

export const STREET_LABEL: Record<Street, string> = {
  preflop: '翻牌前',
  flop: '翻牌',
  turn: '转牌',
  river: '河牌',
  showdown: '摊牌',
}

/* ------------------------------ 对外（客户端）视图 ------------------------------ */

export interface LegalActions {
  fold: boolean
  check: boolean
  call: boolean
  callAmount: number
  raise: boolean
  minRaiseTo: number
  maxRaiseTo: number
  allin: boolean
}

export interface PublicPlayer {
  seat: number
  name: string
  isBot: boolean
  stack: number
  bet: number
  folded: boolean
  allIn: boolean
  /** 牌面（'A♠'）；null 表示未公开 */
  cards: string[] | null
  cardCount: number
  lastAction: string | null
  isActing: boolean
  isButton: boolean
  isYou: boolean
}

export interface PublicState {
  handId: number
  street: Street
  streetLabel: string
  board: string[]
  pot: number
  pots: { amount: number; eligible: number[] }[]
  players: PublicPlayer[]
  toAct: number
  currentBet: number
  minRaise: number
  blinds: { sb: number; bb: number }
  button: number
  phase: 'idle' | 'playing' | 'handover'
  winners: { seat: number; amount: number; hand?: string }[]
  showdown: { seat: number; cards: string[]; hand: string }[]
  log: LogEntry[]
  legal: LegalActions | null
  youSeat: number | null
  message: string
}
