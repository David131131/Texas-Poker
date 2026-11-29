import type { PublicPlayer, PublicState } from '../../shared/types'
import { PlayingCard } from './PlayingCard'

/** 六个座位在牌桌上的位置（相对 .table-wrap 的百分比） */
const SEAT_POS: { left: number; top: number }[] = [
  { left: 50, top: 95 }, // 0 · 你（底部）
  { left: 7, top: 76 }, // 1 · 左下
  { left: 7, top: 24 }, // 2 · 左上
  { left: 50, top: 5 }, // 3 · 顶部
  { left: 93, top: 24 }, // 4 · 右上
  { left: 93, top: 76 }, // 5 · 右下
]

const money = (n: number) => n.toLocaleString('en-US')

function Seat({ player, isWinner }: { player: PublicPlayer; isWinner: boolean }) {
  const pos = SEAT_POS[player.seat] ?? SEAT_POS[0]
  const revealed = !!player.cards
  const classes = [
    'seat',
    player.isYou ? 'you' : '',
    player.folded ? 'folded' : '',
    player.isActing ? 'acting' : '',
    player.allIn ? 'allin' : '',
    isWinner ? 'winner' : '',
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <div
      className={classes}
      data-seat={player.seat}
      style={{ left: `${pos.left}%`, top: `${pos.top}%` }}
    >
      {!player.isYou && (
        <div className="seat-cards">
          {player.cardCount > 0 &&
            (revealed
              ? player.cards!.map((c, i) => <PlayingCard key={i} label={c} size="sm" index={i} />)
              : [0, 1].map((i) => <PlayingCard key={i} hidden size="sm" index={i} />))}
        </div>
      )}

      <div className="plate">
        <div className="avatar">{player.name.slice(0, 1).toUpperCase()}</div>
        <div className="who">
          <span className="pname">{player.name}</span>
          <span className="pstack">{money(player.stack)}</span>
        </div>
        {player.isButton && <span className="dealer" title="庄家按钮">D</span>}
        {player.allIn && <span className="allin-tag">ALL IN</span>}
      </div>

      {player.bet > 0 && (
        <div className="bet">
          <span className="bet-chip" />
          {money(player.bet)}
        </div>
      )}

      {player.lastAction && !player.isActing && <div className="last-action">{player.lastAction}</div>}
      {player.isActing && <div className="last-action thinking">行动中…</div>}
    </div>
  )
}

export function PokerTable({ state }: { state: PublicState }) {
  const winnerSeats = new Set(state.winners.map((w) => w.seat))
  const you = state.players.find((p) => p.isYou)

  return (
    <div className="table-wrap">
      <div className="felt">
        <div className="felt-ornament" aria-hidden />
        <div className="pot">
          <span className="pot-label">底池</span>
          {state.pot > 0 && (
            <span className="pot-chips" aria-hidden>
              <i /> <i /> <i />
            </span>
          )}
          <span className="pot-amount">{money(state.pot)}</span>
        </div>

        <div className="board">
          {Array.from({ length: 5 }).map((_, i) => {
            const label = state.board[i]
            return label ? (
              <PlayingCard key={`${state.handId}-${i}`} label={label} index={i} />
            ) : (
              <div key={`slot-${i}`} className="pcard slot md" />
            )
          })}
        </div>

        <div className="street-tag">{state.streetLabel}</div>
      </div>

      {state.players.map((p) => (
        <Seat key={p.seat} player={p} isWinner={winnerSeats.has(p.seat)} />
      ))}

      {you && you.cardCount > 0 && (
        <div className="hero-hand">
          {you.cards
            ? you.cards.map((c, i) => <PlayingCard key={`${state.handId}-hero-${i}`} label={c} size="lg" index={i} />)
            : [0, 1].map((i) => <PlayingCard key={i} hidden size="lg" index={i} />)}
        </div>
      )}
    </div>
  )
}
