import { useCallback, useEffect, useRef, useState } from 'react'
import type { PublicState } from '../shared/types'

export interface GameApi {
  state: PublicState | null
  connected: boolean
  error: string | null
  join: (name: string) => void
  act: (action: string, amount?: number) => void
}

export function useGame(): GameApi {
  const [state, setState] = useState<PublicState | null>(null)
  const [connected, setConnected] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const wsRef = useRef<WebSocket | null>(null)

  useEffect(() => {
    const proto = location.protocol === 'https:' ? 'wss://' : 'ws://'
    const ws = new WebSocket(`${proto}${location.host}/ws`)
    wsRef.current = ws

    ws.onopen = () => setConnected(true)
    ws.onclose = () => setConnected(false)
    ws.onerror = () => setConnected(false)
    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(String(ev.data))
        if (msg.t === 'state') setState(msg.state as PublicState)
        if (msg.t === 'error') {
          setError(msg.message)
          window.setTimeout(() => setError(null), 2600)
        }
      } catch {
        /* ignore malformed frames */
      }
    }

    return () => ws.close()
  }, [])

  const join = useCallback((name: string) => {
    wsRef.current?.send(JSON.stringify({ t: 'join', name }))
  }, [])

  const act = useCallback((action: string, amount?: number) => {
    wsRef.current?.send(JSON.stringify({ t: 'action', action, amount }))
  }, [])

  return { state, connected, error, join, act }
}
