/* ============================================================
   Texas Hold'em 规则引擎（纯函数式：输入状态 + 动作 → 修改状态）
   - 6 人桌，No-Limit
   - 完整下注轮 / 最小加注 / 边池 / 平局余数
   - 不足额 all-in 不重开加注
   服务端与测试共用同一份代码，不依赖任何 DOM / Node API
   ============================================================ */

import {
  fullDeck, makeCard, cardLabel, isRedCard,
  type Action, type Card, type LogEntry, type Player,
  type Pot, type ShowdownInfo, type Street, type WinnerInfo, type LegalActions, STREET_LABEL,
} from './types'
import { compareHands, describeHand, evaluate7, type HandValue } from './evaluate'

export interface TableConfig {
  sb: number
  bb: number
  startStack: number
  seats: number
}

export interface Table {
  config: TableConfig
  handId: number
  players: Player[]
  button: number
  deck: Card[]
  board: Card[]
  street: Street
  toAct: number
  currentBet: number
  minRaise: number
  needsAction: number[]
  pots: Pot[]
  log: LogEntry[]
  winners: WinnerInfo[]
  showdown: ShowdownInfo[]
  phase: 'idle' | 'playing' | 'handover'
  logSeq: number
  message: string
}


export type { LegalActions }
export type Rng = () => number

/* ------------------------------ 构造与工具 ------------------------------ */

export function createTable(names: string[], botFlags: boolean[], config: TableConfig): Table {
  const players: Player[] = names.map((name, seat) => ({
    seat,
    name,
    isBot: botFlags[seat],
    stack: config.startStack,
    bet: 0,
    totalBet: 0,
    folded: false,
    allIn: false,
    hole: [],
    lastAction: null,
    inHand: false,
    acted: false,
    cannotRaise: false,
  }))

  return {
    config,
    handId: 0,
    players,
    button: -1,
    deck: [],
    board: [],
    street: 'preflop',
    toAct: -1,
    currentBet: 0,
    minRaise: config.bb,
    needsAction: [],
    pots: [],
    log: [],
    winners: [],
    showdown: [],
    phase: 'idle',
    logSeq: 0,
    message: '',
  }
}

export function shuffle<T>(arr: T[], rng: Rng = Math.random): T[] {
  const a = [...arr]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

const seatName = (t: Table, seat: number) => t.players[seat]?.name ?? `Seat${seat}`
const nextSeat = (t: Table, seat: number) => (seat + 1) % t.players.length

function orderFrom(t: Table, start: number): number[] {
  const out: number[] = []
  for (let i = 0; i < t.players.length; i++) out.push((start + i) % t.players.length)
  return out
}

function canAct(t: Table, seat: number): boolean {
  const p = t.players[seat]
  return !!p && p.inHand && !p.folded && !p.allIn && p.stack > 0
}

function log(t: Table, text: string, kind: LogEntry['kind'] = 'action') {
  t.log.push({ id: ++t.logSeq, text, kind })
  if (t.log.length > 200) t.log.splice(0, t.log.length - 200)
}

export const potTotal = (t: Table): number =>
  t.players.reduce((sum, p) => sum + p.totalBet, 0)

/* ------------------------------ 开局 ------------------------------ */

export function startHand(t: Table, rng: Rng = Math.random): void {
  t.handId++
  t.board = []
  t.pots = []
  t.winners = []
  t.showdown = []
  t.log = []
  t.logSeq = 0
  t.phase = 'playing'
  t.street = 'preflop'
  t.deck = shuffle(fullDeck(), rng)

  for (const p of t.players) {
    if (p.stack <= 0) {
      p.stack = t.config.startStack
      log(t, `${p.name} 补充筹码至 ${p.stack}`, 'system')
    }
    p.hole = []
    p.bet = 0
    p.totalBet = 0
    p.folded = false
    p.allIn = false
    p.acted = false
    p.cannotRaise = false
    p.lastAction = null
    p.inHand = true
  }

  t.button = t.handId === 1 ? 0 : nextSeat(t, t.button < 0 ? 0 : t.button)
  const sbSeat = nextSeat(t, t.button)
  const bbSeat = nextSeat(t, sbSeat)

  // 发底牌：两张，按座位顺序
  for (let round = 0; round < 2; round++) {
    for (const s of orderFrom(t, sbSeat)) {
      t.players[s].hole.push(t.deck.pop()!)
    }
  }

  postBlind(t, sbSeat, t.config.sb, '小盲')
  postBlind(t, bbSeat, t.config.bb, '大盲')

  t.currentBet = t.config.bb
  t.minRaise = t.config.bb
  t.needsAction = orderFrom(t, nextSeat(t, bbSeat)).filter((s) => canAct(t, s))
  t.toAct = t.needsAction[0] ?? -1

  log(t, `第 ${t.handId} 手 · 按钮位 ${seatName(t, t.button)}`, 'deal')
  log(t, `盲注 ${t.config.sb}/${t.config.bb}`, 'deal')
}

function postBlind(t: Table, seat: number, amount: number, label: string) {
  const p = t.players[seat]
  const pay = Math.min(amount, p.stack)
  p.stack -= pay
  p.bet += pay
  p.totalBet += pay
  if (p.stack === 0) p.allIn = true
  p.lastAction = label
  log(t, `${p.name} 下${label} ${pay}`, 'action')
}

/* ------------------------------ 合法动作 ------------------------------ */

export function legalActions(t: Table, seat: number): LegalActions | null {
  const p = t.players[seat]
  if (!p || t.phase !== 'playing' || t.toAct !== seat || !canAct(t, seat)) return null

  const toCall = Math.max(0, t.currentBet - p.bet)
  const maxTo = p.bet + p.stack
  const minRaiseTo = Math.min(t.currentBet + t.minRaise, maxTo)
  const canRaise = !p.cannotRaise && p.stack > toCall && maxTo > t.currentBet

  return {
    fold: true,
    check: toCall === 0,
    call: toCall > 0,
    callAmount: Math.min(toCall, p.stack),
    raise: canRaise,
    minRaiseTo,
    maxRaiseTo: maxTo,
    allin: p.stack > 0,
  }
}

/* ------------------------------ 执行动作 ------------------------------ */

export function applyAction(t: Table, seat: number, action: Action): string | null {
  if (t.phase !== 'playing') return '本手牌已结束'
  if (t.toAct !== seat) return '还没轮到你行动'
  const p = t.players[seat]
  if (!canAct(t, seat)) return '当前无法行动'

  const legal = legalActions(t, seat)!
  const toCall = Math.max(0, t.currentBet - p.bet)

  switch (action.kind) {
    case 'fold': {
      p.folded = true
      p.lastAction = '弃牌'
      log(t, `${p.name} 弃牌`)
      break
    }
    case 'check': {
      if (toCall > 0) return '当前无法过牌'
      p.lastAction = '过牌'
      log(t, `${p.name} 过牌`)
      break
    }
    case 'call': {
      if (toCall <= 0) return '当前无需跟注'
      const pay = Math.min(toCall, p.stack)
      commit(p, pay)
      p.lastAction = p.allIn ? `全下跟注 ${pay}` : `跟注 ${pay}`
      log(t, `${p.name} ${p.lastAction}`)
      break
    }
    case 'allin': {
      const target = p.bet + p.stack
      return doBetOrRaise(t, p, target, true)
    }
    case 'raise': {
      const target = action.amount ?? 0
      if (!legal.raise) return '当前不能加注'
      if (target <= t.currentBet) return '加注额必须高于当前注额'
      if (target > legal.maxRaiseTo) return '加注额超过你的筹码'
      const isAllIn = target === legal.maxRaiseTo
      if (!isAllIn && target < legal.minRaiseTo) return `最小加注到 ${legal.minRaiseTo}`
      return doBetOrRaise(t, p, target, false)
    }
    default:
      return '未知动作'
  }

  p.acted = true
  t.needsAction = t.needsAction.filter((s) => s !== seat)
  progress(t)
  return null
}

function commit(p: Player, amount: number) {
  const pay = Math.min(amount, p.stack)
  p.stack -= pay
  p.bet += pay
  p.totalBet += pay
  if (p.stack === 0) p.allIn = true
}

function doBetOrRaise(t: Table, p: Player, target: number, viaAllIn: boolean): string | null {
  const prevCurrentBet = t.currentBet
  const delta = target - p.bet
  if (delta <= 0) return '金额无效'
  if (delta > p.stack) return '筹码不足'

  // 记录是否构成"完整加注"；不足额加注只允许是全下
  const isFullRaise = target - prevCurrentBet >= t.minRaise
  const willAllIn = delta === p.stack
  if (!isFullRaise && target > prevCurrentBet && !willAllIn) return '加注幅度不足'

  commit(p, delta)
  p.lastAction = p.allIn
    ? `全下 ${target}`
    : prevCurrentBet === 0
      ? `下注 ${target}`
      : `加注到 ${target}`
  log(t, `${p.name} ${p.lastAction}`)

  if (target > prevCurrentBet) {
    t.currentBet = target
    if (isFullRaise) {
      t.minRaise = target - prevCurrentBet
      // 完整加注：重新开放所有可行动玩家的加注权
      for (const q of t.players) q.cannotRaise = false
      t.needsAction = orderFrom(t, nextSeat(t, p.seat)).filter((s) => canAct(t, s) && s !== p.seat)
    } else {
      // 不足额 all-in：不重开加注，已行动过的玩家只能跟或弃
      for (const q of t.players) {
        if (q.acted && !q.folded && q.seat !== p.seat) q.cannotRaise = true
      }
      t.needsAction = orderFrom(t, nextSeat(t, p.seat)).filter(
        (s) => canAct(t, s) && s !== p.seat && t.players[s].bet < t.currentBet,
      )
    }
  }

  p.acted = true
  t.needsAction = t.needsAction.filter((s) => s !== p.seat)
  progress(t)
  return null
}

/* ------------------------------ 推进 ------------------------------ */

function progress(t: Table) {
  const live = t.players.filter((p) => !p.folded)
  if (live.length === 1) {
    awardUncontested(t, live[0].seat)
    return
  }

  t.needsAction = t.needsAction.filter((s) => canAct(t, s))

  if (t.needsAction.length === 0) {
    const actionable = live.filter((p) => !p.allIn && p.stack > 0)
    if (actionable.length <= 1) {
      runOutAndSettle(t)
    } else if (t.street === 'river') {
      settle(t)
    } else {
      nextStreet(t)
    }
    return
  }

  t.toAct = t.needsAction[0]
}

function nextStreet(t: Table) {
  for (const p of t.players) {
    p.bet = 0
    p.acted = false
    p.cannotRaise = false
    p.lastAction = p.folded ? '弃牌' : null
  }
  t.currentBet = 0
  t.minRaise = t.config.bb

  if (t.street === 'preflop') {
    t.street = 'flop'
    dealBoard(t, 3)
  } else if (t.street === 'flop') {
    t.street = 'turn'
    dealBoard(t, 1)
  } else if (t.street === 'turn') {
    t.street = 'river'
    dealBoard(t, 1)
  } else {
    settle(t)
    return
  }

  log(t, `—— ${STREET_LABEL[t.street]}：${t.board.map(cardLabel).join(' ')}`, 'street')

  const actionable = t.players.filter((p) => !p.folded && !p.allIn && p.stack > 0)
  if (actionable.length <= 1) {
    runOutAndSettle(t)
    return
  }

  t.needsAction = orderFrom(t, nextSeat(t, t.button)).filter((s) => canAct(t, s))
  t.toAct = t.needsAction[0] ?? -1
}

function dealBoard(t: Table, n: number) {
  for (let i = 0; i < n; i++) {
    const c = t.deck.pop()
    if (c !== undefined) t.board.push(c)
  }
}

function runOutAndSettle(t: Table) {
  while (t.board.length < 5) dealBoard(t, t.board.length === 0 ? 3 : 1)
  log(t, `全下摊牌：${t.board.map(cardLabel).join(' ')}`, 'street')
  t.street = 'showdown'
  settle(t)
}

/* ------------------------------ 结算 ------------------------------ */

export function buildPots(t: Table): Pot[] {
  const contribs = t.players.map((p) => p.totalBet)
  const maxContrib = Math.max(0, ...contribs)
  if (maxContrib === 0) return []

  const levels = [
    ...new Set([
      ...t.players.filter((p) => p.allIn && !p.folded && p.totalBet > 0).map((p) => p.totalBet),
      maxContrib,
    ]),
  ]
    .filter((x) => x > 0)
    .sort((a, b) => a - b)

  const pots: Pot[] = []
  let prev = 0
  for (const lvl of levels) {
    let amount = 0
    for (const p of t.players) amount += Math.max(0, Math.min(p.totalBet, lvl) - prev)
    const eligible = t.players.filter((p) => !p.folded && p.totalBet >= lvl).map((p) => p.seat)
    if (amount > 0) pots.push({ amount, eligible })
    prev = lvl
  }
  return pots
}

function handOf(t: Table, seat: number): HandValue {
  return evaluate7([...t.players[seat].hole, ...t.board])
}

function awardUncontested(t: Table, seat: number) {
  const amount = potTotal(t)
  t.players[seat].stack += amount
  t.players[seat].lastAction = `赢得 ${amount}`
  t.winners = [{ seat, amount }]
  t.pots = [{ amount, eligible: [seat] }]
  t.phase = 'handover'
  t.toAct = -1
  log(t, `${t.players[seat].name} 赢得底池 ${amount}（其余弃牌）`, 'result')
  clearContributions(t)
}

/** 结算完成后清零投入，保证 sum(stack) 即为桌上总筹码 */
function clearContributions(t: Table) {
  for (const p of t.players) {
    p.bet = 0
    p.totalBet = 0
  }
  t.currentBet = 0
}

function settle(t: Table) {
  t.phase = 'handover'
  t.toAct = -1
  t.street = 'showdown'

  const live = t.players.filter((p) => !p.folded)
  const values = new Map<number, HandValue>()
  for (const p of live) values.set(p.seat, handOf(t, p.seat))

  t.showdown = live.map((p) => ({
    seat: p.seat,
    cards: [...p.hole],
    hand: describeHand(values.get(p.seat)!),
  }))
  for (const s of t.showdown) {
    log(t, `${seatName(t, s.seat)} 亮牌 ${s.cards.map(cardLabel).join(' ')} · ${s.hand}`, 'result')
  }

  const pots = buildPots(t)
  t.pots = pots
  const payouts = new Map<number, number>()

  for (const pot of pots) {
    const contenders = pot.eligible.filter((s) => !t.players[s].folded)
    if (contenders.length === 0) continue

    let best: number[] = []
    let bestVal: HandValue | null = null
    for (const s of contenders) {
      const v = values.get(s)!
      if (!bestVal) {
        bestVal = v
        best = [s]
        continue
      }
      const cmp = compareHands(v, bestVal)
      if (cmp > 0) {
        bestVal = v
        best = [s]
      } else if (cmp === 0) {
        best.push(s)
      }
    }

    const share = Math.floor(pot.amount / best.length)
    let remainder = pot.amount - share * best.length
    // 余数给按钮左侧第一位赢家
    const ordered = orderFrom(t, nextSeat(t, t.button)).filter((s) => best.includes(s))
    for (const s of ordered) {
      let amt = share
      if (remainder > 0) {
        amt += 1
        remainder--
      }
      payouts.set(s, (payouts.get(s) ?? 0) + amt)
      t.players[s].stack += amt
    }
  }

  t.winners = [...payouts.entries()].map(([seat, amount]) => ({
    seat,
    amount,
    hand: describeHand(values.get(seat)!),
  }))

  for (const w of t.winners) {
    t.players[w.seat].lastAction = `赢得 ${w.amount}`
    log(t, `${seatName(t, w.seat)} 赢得 ${w.amount} · ${w.hand}`, 'result')
  }

  clearContributions(t)
}

/* ------------------------------ 调试辅助 ------------------------------ */

export function snapshotForTest(t: Table) {
  return {
    handId: t.handId,
    street: t.street,
    board: t.board.map(cardLabel),
    pot: potTotal(t),
    stacks: t.players.map((p) => p.stack),
    folded: t.players.map((p) => p.folded),
    toAct: t.toAct,
  }
}

export { isRedCard, cardLabel, makeCard }
