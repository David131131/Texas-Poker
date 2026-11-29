import { useEffect, useRef, useState } from 'react'
import { useGame } from './useGame'
import { PokerTable } from './components/PokerTable'
import { play, setMuted } from './sound'

const money = (n: number) => n.toLocaleString('en-US')
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))

export default function App() {
  const { state, connected, error, join, act } = useGame()
  const [joined, setJoined] = useState(false)
  const [name, setName] = useState('')
  const [mute, setMute] = useState(true)
  const [raiseTo, setRaiseTo] = useState(0)
  const prevRef = useRef<{ handId: number; board: number; phase: string } | null>(null)

  const legal = state?.legal ?? null
  const auto = new URLSearchParams(location.search).get('auto')

  // ?auto=1 直接入座（用于自动化截图 / 演示）
  useEffect(() => {
    if (!auto || joined || !connected) return
    join(auto === '1' ? 'You' : auto.slice(0, 12))
    setJoined(true)
  }, [auto, connected, joined, join])

  useEffect(() => {
    if (legal) setRaiseTo(legal.minRaiseTo)
  }, [legal?.minRaiseTo, state?.handId, state?.toAct])

  // 音效触发
  useEffect(() => {
    if (!state) return
    const prev = prevRef.current
    if (prev && prev.handId === state.handId && state.board.length > prev.board) play('card')
    if (state.phase === 'handover' && (!prev || prev.phase === 'playing')) {
      play(state.winners.some((w) => w.seat === 0) ? 'win' : 'lose')
    }
    prevRef.current = { handId: state.handId, board: state.board.length, phase: state.phase }
  }, [state])

  const toggleMute = () => {
    const next = !mute
    setMute(next)
    setMuted(next)
    if (!next) play('chip')
  }

  const preset = (factor: number) => {
    if (!legal || !state) return
    const target = state.currentBet + Math.max(state.blinds.bb, Math.round(state.pot * factor))
    const rounded = Math.round(target / 5) * 5
    setRaiseTo(clamp(rounded, legal.minRaiseTo, legal.maxRaiseTo))
  }

  if (!state || !joined) {
    return (
      <div className="lobby">
        <div className="lobby-inner">
          <div className="lobby-pip">♠</div>
          <h1>TEXAS-POKER</h1>
          <div className="lobby-sub">NOIR ROOM</div>
          <p className="lobby-blurb">六人桌 · 单人对抗 AI · 本地演示</p>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              if (!connected) return
              join(name.trim() || 'You')
              setJoined(true)
            }}
          >
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="入座名"
              maxLength={12}
              autoFocus
            />
            <button type="submit" disabled={!connected}>
              {connected ? '坐 下' : '连接中…'}
            </button>
          </form>
          <div className="lobby-hint">
            底池为虚拟筹码，无充值、无提现 · 仅供娱乐
          </div>
        </div>
      </div>
    )
  }

  const actingPlayer = state.toAct >= 0 ? state.players[state.toAct] : null

  return (
    <div className="shell">
      <header className="topbar">
        <div className="brandline">
          <span className="pip">♠</span> NOIR ROOM
        </div>
        <div className="meta">
          第 {state.handId} 手 · 盲注 {state.blinds.sb}/{state.blinds.bb}
        </div>
        <button className="ghost" onClick={toggleMute}>
          {mute ? '音效 · 关' : '音效 · 开'}
        </button>
      </header>

      <main className="stage">
        <PokerTable state={state} />

        <aside className="log">
          <div className="log-title">牌 局 记 录</div>
          <div className="log-body">
            {state.log.slice(-12).map((entry) => (
              <div key={entry.id} className={`log-line ${entry.kind}`}>
                {entry.text}
              </div>
            ))}
          </div>
        </aside>
      </main>

      <footer className="actionbar">
        {!legal ? (
          <div className="waiting">
            {state.phase === 'handover'
              ? '本手结束 · 下一手即将开始'
              : actingPlayer
                ? `${actingPlayer.name} 正在思考…`
                : '等待发牌…'}
          </div>
        ) : (
          <div className="controls">
            <button className="btn fold" onClick={() => act('fold')}>
              弃牌
            </button>

            {legal.check ? (
              <button className="btn" onClick={() => act('check')}>
                过牌
              </button>
            ) : (
              <button className="btn" onClick={() => act('call')}>
                跟注 <b>{money(legal.callAmount)}</b>
              </button>
            )}

            <div className="raise-block">
              <div className="raise-row">
                <button
                  className="btn brass"
                  disabled={!legal.raise}
                  onClick={() => act('raise', raiseTo)}
                >
                  加注到 <b>{money(raiseTo)}</b>
                </button>
                <input
                  type="range"
                  min={legal.minRaiseTo}
                  max={legal.maxRaiseTo}
                  step={5}
                  value={raiseTo}
                  onChange={(e) => setRaiseTo(Number(e.target.value))}
                  disabled={!legal.raise}
                />
                <div className="presets">
                  <button onClick={() => preset(0.5)} disabled={!legal.raise}>
                    ½ 池
                  </button>
                  <button onClick={() => preset(1)} disabled={!legal.raise}>
                    底池
                  </button>
                </div>
              </div>
            </div>

            <button className="btn wide" onClick={() => act('allin')}>
              全下
            </button>
          </div>
        )}
      </footer>

      {state.phase === 'handover' && state.winners.length > 0 && (
        <div className="result-banner">
          {state.winners.map((w) => (
            <div key={w.seat} className="result-row">
              <span className="result-name">{state.players[w.seat]?.name}</span>
              <span className="result-amount">+{money(w.amount)}</span>
              {w.hand && <span className="result-hand">{w.hand}</span>}
            </div>
          ))}
        </div>
      )}

      {error && <div className="toast">{error}</div>}
    </div>
  )
}
