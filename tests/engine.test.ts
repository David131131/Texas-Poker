import { describe, expect, it } from 'vitest'
import { applyAction, buildPots, createTable, potTotal, startHand } from '../shared/engine'
import { decideBotAction } from '../shared/bots'
import type { Table } from '../shared/engine'

const NAMES = ['You', 'Vesper', 'Kuroba', 'Marlowe', 'Solene', 'Dorian']
const BOTS = [false, true, true, true, true, true]

function newTable(): Table {
  return createTable(NAMES, BOTS, { sb: 5, bb: 10, startStack: 1000, seats: 6 })
}

const stackSum = (t: Table) => t.players.reduce((s, p) => s + p.stack, 0)

describe('规则引擎', () => {
  it('开局下发盲注，底池等于大小盲之和', () => {
    const t = newTable()
    startHand(t, () => 0.42)
    expect(potTotal(t)).toBe(15)
    expect(t.players.every((p) => p.hole.length === 2)).toBe(true)
  })

  it('全部弃牌时最后一人直接赢得底池', () => {
    const t = newTable()
    startHand(t, () => 0.1)
    let guard = 0
    while (t.phase === 'playing' && guard++ < 20) {
      const seat = t.toAct
      expect(seat).toBeGreaterThanOrEqual(0)
      const err = applyAction(t, seat, { kind: 'fold' })
      expect(err).toBeNull()
    }
    expect(t.phase).toBe('handover')
    expect(t.winners.length).toBe(1)
  })

  it('边池按投入额分层，弃牌玩家筹码仍留在池中', () => {
    const t = createTable(NAMES, BOTS, { sb: 5, bb: 10, startStack: 1000, seats: 6 })
    const contribs = [100, 200, 300, 50, 0, 0]
    t.players.forEach((p, i) => {
      p.totalBet = contribs[i]
      p.allIn = contribs[i] > 0
      p.folded = i === 3
    })
    const pots = buildPots(t)
    expect(pots).toEqual([
      { amount: 350, eligible: [0, 1, 2] },
      { amount: 200, eligible: [1, 2] },
      { amount: 100, eligible: [2] },
    ])
    expect(pots.reduce((s, p) => s + p.amount, 0)).toBe(650)
  })

  it('AI 对打 300 手：每手筹码守恒、无非法动作、无负筹码', () => {
    const t = newTable()
    let rngState = 123456789
    const rng = () => {
      rngState = (rngState * 1103515245 + 12345) % 2147483648
      return rngState / 2147483648
    }

    for (let hand = 0; hand < 300; hand++) {
      startHand(t, rng)
      const totalAfterDeal = stackSum(t) + potTotal(t)

      let guard = 0
      while (t.phase === 'playing' && guard++ < 400) {
        const seat = t.toAct
        if (seat < 0) break
        const action = decideBotAction(t, seat, rng)
        expect(action).not.toBeNull()
        const err = applyAction(t, seat, action!)
        if (err) {
          throw new Error(
            `第 ${t.handId} 手 ${t.street} seat=${seat} ${JSON.stringify(action)} 被拒绝: ${err}`,
          )
        }
      }

      expect(t.phase).toBe('handover')
      expect(guard).toBeLessThan(400)
      expect(stackSum(t)).toBe(totalAfterDeal)
      expect(t.players.every((p) => p.stack >= 0)).toBe(true)
      expect(t.board.length === 0 || t.board.length >= 3).toBe(true)
    }
  })

  it('赢家拿到的总额等于本手底池', () => {
    const t = newTable()
    startHand(t, () => 0.77)
    const totalAfterDeal = stackSum(t) + potTotal(t)

    let guard = 0
    while (t.phase === 'playing' && guard++ < 400) {
      const action = decideBotAction(t, t.toAct, () => 0.5)
      if (!action) break
      applyAction(t, t.toAct, action)
    }

    const paid = t.winners.reduce((s, w) => s + w.amount, 0)
    const potSizes = t.pots.reduce((s, p) => s + p.amount, 0)
    expect(paid).toBe(potSizes)
    expect(stackSum(t)).toBe(totalAfterDeal)
  })
})
