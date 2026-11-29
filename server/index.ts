/* ============================================================
   本地服务端
   - HTTP：生产模式下直接托管 dist/ 静态产物（单端口 demo）
   - WebSocket：房间、服务端权威判定、AI 行动调度
   ============================================================ */

import { createServer } from 'node:http'
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { extname, join, normalize, resolve } from 'node:path'
import { randomInt } from 'node:crypto'
import { WebSocketServer, type WebSocket } from 'ws'

import { applyAction, createTable, legalActions, potTotal, startHand, type Table } from '../shared/engine'
import { botProfile, decideBotAction } from '../shared/bots'
import { cardLabel, STREET_LABEL, type PublicState } from '../shared/types'

const PORT = Number(process.env.PORT ?? 8787)
const CONFIG = { sb: 5, bb: 10, startStack: 1000, seats: 6 }
const BOT_SEATS = [1, 2, 3, 4, 5]

const cryptoRng = () => randomInt(0, 2 ** 30) / 2 ** 30

/* ------------------------------ 房间 ------------------------------ */

class Room {
  table: Table | null = null
  clients = new Set<WebSocket>()
  botTimer: ReturnType<typeof setTimeout> | null = null
  nextTimer: ReturnType<typeof setTimeout> | null = null

  ensureTable(humanName: string): Table {
    if (this.table) return this.table
    const names = [humanName, ...BOT_SEATS.map((s) => botProfile(s).name)]
    const flags = [false, true, true, true, true, true]
    this.table = createTable(names, flags, CONFIG)
    return this.table
  }

  join(ws: WebSocket, name: string) {
    const table = this.ensureTable(name || 'You')
    this.clients.add(ws)
    this.send(ws)
    if (table.phase === 'idle') {
      setTimeout(() => this.beginHand(), 700)
    } else {
      // 重连/刷新后恢复 AI 调度，避免牌局卡在半路
      this.schedule()
    }
  }

  private beginHand() {
    const t = this.table
    if (!t || t.phase === 'playing') return
    startHand(t, cryptoRng)
    this.broadcast()
    this.schedule()
  }

  private clearTimers() {
    if (this.botTimer) clearTimeout(this.botTimer)
    if (this.nextTimer) clearTimeout(this.nextTimer)
    this.botTimer = null
    this.nextTimer = null
  }

  /** 推进一步：轮到 AI 就延迟行动，手牌结束就准备下一手 */
  schedule() {
    const t = this.table
    if (!t) return
    this.clearTimers()

    if (t.phase === 'handover') {
      this.nextTimer = setTimeout(() => this.beginHand(), 5200)
      return
    }
    if (t.phase !== 'playing' || t.toAct < 0) return

    const current = t.players[t.toAct]
    if (!current || !current.isBot) return // 等玩家操作

    this.botTimer = setTimeout(() => {
      const tt = this.table
      if (!tt || tt.phase !== 'playing' || tt.toAct < 0) return
      const action = decideBotAction(tt, tt.toAct, cryptoRng)
      if (action) {
        const err = applyAction(tt, tt.toAct, action)
        if (err) console.error('[bot] 非法动作被拒:', err, action)
      }
      this.broadcast()
      this.schedule()
    }, 620 + randomInt(0, 900))
  }

  action(ws: WebSocket, action: string, amount?: number) {
    const t = this.table
    if (!t) return
    const seat = 0
    const err = applyAction(t, seat, {
      kind: action as 'fold' | 'check' | 'call' | 'raise' | 'allin',
      amount,
    })
    if (err) {
      ws.send(JSON.stringify({ t: 'error', message: err }))
      return
    }
    this.broadcast()
    this.schedule()
  }

  broadcast() {
    const t = this.table
    if (!t) return
    const payload = JSON.stringify({ t: 'state', state: publicState(t, 0) })
    for (const ws of this.clients) {
      if (ws.readyState === ws.OPEN) ws.send(payload)
    }
  }

  private send(ws: WebSocket) {
    const t = this.table
    if (!t) return
    ws.send(JSON.stringify({ t: 'state', state: publicState(t, 0) }))
  }

  leave(ws: WebSocket) {
    this.clients.delete(ws)
    if (this.clients.size === 0) this.clearTimers()
  }
}

function publicState(t: Table, viewer: number): PublicState {
  const revealed = new Set(t.showdown.map((s) => s.seat))
  const settled = t.phase === 'handover'

  return {
    handId: t.handId,
    street: t.street,
    streetLabel: STREET_LABEL[t.street],
    board: t.board.map(cardLabel),
    pot: settled ? t.pots.reduce((s, p) => s + p.amount, 0) : potTotal(t),
    pots: t.pots.map((p) => ({ amount: p.amount, eligible: p.eligible })),
    players: t.players.map((p) => ({
      seat: p.seat,
      name: p.name,
      isBot: p.isBot,
      stack: p.stack,
      bet: p.bet,
      folded: p.folded,
      allIn: p.allIn,
      cards:
        p.seat === viewer || revealed.has(p.seat)
          ? p.hole.map(cardLabel)
          : null,
      cardCount: p.hole.length,
      lastAction: p.lastAction,
      isActing: t.phase === 'playing' && t.toAct === p.seat,
      isButton: t.button === p.seat,
      isYou: p.seat === viewer,
    })),
    toAct: t.toAct,
    currentBet: t.currentBet,
    minRaise: t.minRaise,
    blinds: { sb: t.config.sb, bb: t.config.bb },
    button: t.button,
    phase: t.phase,
    winners: t.winners.map((w) => ({ seat: w.seat, amount: w.amount, hand: w.hand })),
    showdown: t.showdown.map((s) => ({
      seat: s.seat,
      cards: s.cards.map(cardLabel),
      hand: s.hand,
    })),
    log: t.log.slice(-40),
    legal: t.phase === 'playing' ? legalActions(t, viewer) : null,
    youSeat: viewer,
    message: t.message,
  }
}

/* ------------------------------ HTTP + WS ------------------------------ */

const room = new Room()

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.woff2': 'font/woff2',
  '.json': 'application/json',
}

const DIST = resolve(process.cwd(), 'dist')

const server = createServer(async (req, res) => {
  const raw = (req.url ?? '/').split('?')[0]
  if (raw === '/health') {
    res.writeHead(200).end('ok')
    return
  }
  if (!existsSync(DIST)) {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
    res.end(
      '<body style="background:#07080A;color:#EDE3D2;font-family:serif;padding:48px">' +
        '<h1>Noir Room</h1><p>还没有构建产物。请先运行 <code>npm run build</code>，' +
        '或开发模式用 <code>npm run dev</code>。</p></body>',
    )
    return
  }
  const safe = normalize(raw).replace(/^(\.\.[/\\])+/, '')
  let filePath = join(DIST, safe === '/' ? 'index.html' : safe)
  if (!filePath.startsWith(DIST) || !existsSync(filePath)) filePath = join(DIST, 'index.html')
  try {
    const buf = await readFile(filePath)
    res.writeHead(200, { 'content-type': MIME[extname(filePath)] ?? 'application/octet-stream' })
    res.end(buf)
  } catch {
    res.writeHead(404).end('not found')
  }
})

const wss = new WebSocketServer({ server, path: '/ws' })

wss.on('connection', (ws: WebSocket) => {
  ws.send(JSON.stringify({ t: 'hello' }))

  ws.on('message', (raw) => {
    let msg: any
    try {
      msg = JSON.parse(raw.toString())
    } catch {
      return
    }
    if (msg?.t === 'join') {
      room.join(ws, String(msg.name ?? '').slice(0, 12))
      return
    }
    if (msg?.t === 'action') {
      const allowed = ['fold', 'check', 'call', 'raise', 'allin']
      if (!allowed.includes(msg.action)) return
      const amount = typeof msg.amount === 'number' ? Math.round(msg.amount) : undefined
      room.action(ws, msg.action, amount)
    }
  })

  ws.on('close', () => room.leave(ws))
  ws.on('error', () => room.leave(ws))
})

const onListenError = (err: NodeJS.ErrnoException) => {
  if (err.code === 'EADDRINUSE') {
    console.error(
      `\n  端口 ${PORT} 已被占用。\n` +
        `  换一个端口：PORT=8788 npm start\n` +
        `  或先关掉占用 ${PORT} 的进程。\n`,
    )
    process.exit(1)
  }
  throw err
}

server.on('error', onListenError)
wss.on('error', onListenError)

server.listen(PORT, () => {
  console.log(`\n  ♠ Noir Room  ·  http://localhost:${PORT}\n`)
})
