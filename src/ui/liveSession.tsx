import { createContext } from 'preact'
import { useContext, useEffect, useMemo, useState } from 'preact/hooks'
import type { ComponentChildren } from 'preact'
import { completeLive, probeLiveStatus, type LiveCompleteRequest, type LiveCompleteResult, type LiveStatus } from './liveClient'

export type LiveViewMode = 'simulation' | 'live' | 'compare'

export interface LiveSessionValue {
  status: LiveStatus
  probed: boolean
  enabled: boolean
  compare: boolean
  mode: LiveViewMode
  setEnabled: (next: boolean) => void
  setCompare: (next: boolean) => void
  run: (body: LiveCompleteRequest) => Promise<LiveCompleteResult>
}

const LiveSessionContext = createContext<LiveSessionValue | null>(null)

export function LiveSessionProvider({ children }: { children: ComponentChildren }) {
  const [status, setStatus] = useState<LiveStatus>({ liveAvailable: false })
  const [probed, setProbed] = useState(false)
  const [enabled, setEnabledState] = useState(false)
  const [compare, setCompareState] = useState(false)

  useEffect(() => {
    let cancelled = false
    probeLiveStatus().then((next) => {
      if (cancelled) return
      setStatus(next)
      setProbed(true)
      if (!next.liveAvailable) {
        setEnabledState(false)
        setCompareState(false)
      }
    })
    return () => {
      cancelled = true
    }
  }, [])

  const value = useMemo<LiveSessionValue>(() => {
    const liveOn = Boolean(status.liveAvailable && enabled)
    const compareOn = Boolean(liveOn && compare)
    return {
      status,
      probed,
      enabled: liveOn,
      compare: compareOn,
      mode: compareOn ? 'compare' : liveOn ? 'live' : 'simulation',
      setEnabled: (next) => {
        if (!status.liveAvailable) {
          setEnabledState(false)
          setCompareState(false)
          return
        }
        setEnabledState(next)
        if (!next) setCompareState(false)
      },
      setCompare: (next) => {
        if (!status.liveAvailable || !enabled) {
          setCompareState(false)
          return
        }
        setCompareState(next)
      },
      run: (body) => completeLive(body),
    }
  }, [status, probed, enabled, compare])

  return <LiveSessionContext.Provider value={value}>{children}</LiveSessionContext.Provider>
}

export function useLiveSession(): LiveSessionValue {
  const value = useContext(LiveSessionContext)
  if (!value) {
    return {
      status: { liveAvailable: false },
      probed: true,
      enabled: false,
      compare: false,
      mode: 'simulation',
      setEnabled: () => undefined,
      setCompare: () => undefined,
      run: async () => {
        throw new Error('Live API is unavailable.')
      },
    }
  }
  return value
}
