import { describe, expect, it } from 'vitest'
import { compareHands, evaluate7, straightHigh } from '../shared/evaluate'
import { makeCard, type Card } from '../shared/types'

const RANKS: Record<string, number> = {
  '2': 2, '3': 3, '4': 4, '5': 5, '6': 6, '7': 7, '8': 8, '9': 9,
  T: 10, J: 11, Q: 12, K: 13, A: 14,
}
const SUITS: Record<string, number> = { s: 0, h: 1, d: 2, c: 3 }

/** 'As' / 'Th' / '2c' → Card */
export function parseCards(str: string): Card[] {
  return str
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((tok) => {
      const r = RANKS[tok[0].toUpperCase()]
      const s = SUITS[tok[1].toLowerCase()]
      if (r === undefined || s === undefined) throw new Error(`bad card: ${tok}`)
      return makeCard(r, s)
    })
}

describe('牌型评估器', () => {
  it('识别皇家同花顺', () => {
    const h = evaluate7(parseCards('As Ks Qs Js Ts 2h 3d'))
    expect(h.cat).toBe(9)
  })

  it('识别同花顺', () => {
    const h = evaluate7(parseCards('9s 8s 7s 6s 5s Ah Kd'))
    expect(h.cat).toBe(8)
    expect(h.kickers[0]).toBe(9)
  })

  it('识别四条并给出踢脚', () => {
    const h = evaluate7(parseCards('9s 9h 9d 9c As Kd 2c'))
    expect(h.cat).toBe(7)
    expect(h.kickers).toEqual([9, 14])
  })

  it('识别葫芦', () => {
    const h = evaluate7(parseCards('Ks Kh Kd 7c 7s 2h 3d'))
    expect(h.cat).toBe(6)
    expect(h.kickers).toEqual([13, 7])
  })

  it('识别同花并取最大五张', () => {
    const h = evaluate7(parseCards('As Js 9s 6s 3s Kd 2c'))
    expect(h.cat).toBe(5)
    expect(h.kickers).toEqual([14, 11, 9, 6, 3])
  })

  it('识别顺子', () => {
    const h = evaluate7(parseCards('9s 8h 7d 6c 5s Ah Kd'))
    expect(h.cat).toBe(4)
    expect(h.kickers[0]).toBe(9)
  })

  it('识别轮子顺 A-2-3-4-5', () => {
    const h = evaluate7(parseCards('Ah 2d 3c 4s 5h Kd Qc'))
    expect(h.cat).toBe(4)
    expect(h.kickers[0]).toBe(5)
  })

  it('识别三条 / 两对 / 一对 / 高牌', () => {
    expect(evaluate7(parseCards('7s 7h 7d Kc 2s 3h 4d')).cat).toBe(3)
    expect(evaluate7(parseCards('7s 7h Kd Kc 2s 3h 4d')).cat).toBe(2)
    expect(evaluate7(parseCards('7s 7h Kd 9c 2s 3h 4d')).cat).toBe(1)
    expect(evaluate7(parseCards('7s Jh Kd 9c 2s 3h 4d')).cat).toBe(0)
  })

  it('比较大小：同花 > 顺子，两对 > 一对', () => {
    const flush = evaluate7(parseCards('As Js 9s 6s 3s Kd 2c'))
    const straight = evaluate7(parseCards('9s 8h 7d 6c 5s Ah Kd'))
    expect(compareHands(flush, straight)).toBeGreaterThan(0)

    const twoPair = evaluate7(parseCards('7s 7h Kd Kc 2s 3h 4d'))
    const onePair = evaluate7(parseCards('As Ah 9d 6c 2s 3h 4d'))
    expect(compareHands(twoPair, onePair)).toBeGreaterThan(0)
  })

  it('踢脚决定胜负', () => {
    const a = evaluate7(parseCards('As Ah Kd 9c 2s 3h 4d'))
    const b = evaluate7(parseCards('Ac Ad Qh 9s 2c 3d 4h'))
    expect(compareHands(a, b)).toBeGreaterThan(0)
    expect(compareHands(b, a)).toBeLessThan(0)
  })

  it('完全相同牌力返回 0', () => {
    const a = evaluate7(parseCards('As Kd Qh Jc Ts 2d 3c'))
    const b = evaluate7(parseCards('Ah Ks Qd Js Th 2c 3d'))
    expect(compareHands(a, b)).toBe(0)
  })

  it('straightHigh 边界', () => {
    expect(straightHigh([14, 2, 3, 4, 5])).toBe(5)
    expect(straightHigh([10, 11, 12, 13, 14])).toBe(14)
    expect(straightHigh([2, 3, 4, 5, 7])).toBeNull()
  })
})
