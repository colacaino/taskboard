import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react"
import { errorMessage } from "./api"

interface LoaderState<T> {
  data: T | null
  error: string | null
  loading: boolean
  refreshing: boolean
}

export const useLoader = <T>(key: string, load: () => Promise<T>, fallbackError: string) => {
  const [state, setState] = useState<LoaderState<T>>({ data: null, error: null, loading: true, refreshing: false })
  const [version, setVersion] = useState(0)
  const latestLoad = useRef(load)
  useLayoutEffect(() => {
    latestLoad.current = load
  })

  useEffect(() => {
    let alive = true
    latestLoad.current().then(
      (data) => alive && setState((prev) => ({ ...prev, data, error: null, loading: false, refreshing: false })),
      (err: unknown) => alive && setState((prev) => ({ ...prev, error: errorMessage(err, fallbackError), loading: false, refreshing: false })),
    )
    return () => {
      alive = false
    }
  }, [key, version, fallbackError])

  const setData = useCallback((update: T | null | ((prev: T | null) => T | null)) => {
    setState((prev) => ({ ...prev, data: typeof update === "function" ? (update as (prev: T | null) => T | null)(prev.data) : update }))
  }, [])

  const refresh = useCallback(() => {
    setState((prev) => ({ ...prev, refreshing: true }))
    setVersion((value) => value + 1)
  }, [])

  const reload = useCallback(() => setVersion((value) => value + 1), [])

  return { ...state, setData, refresh, reload }
}
