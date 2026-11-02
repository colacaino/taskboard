import { useEffect, useState } from "react"
import api from "./authAPI"

export interface PublicConfig {
  registrationOpen: boolean
  oauth: { google: boolean; microsoft: boolean }
}

let cached: PublicConfig | null = null
let pending: Promise<PublicConfig> | null = null
const listeners = new Set<(config: PublicConfig) => void>()

const loadConfig = () => {
  pending ??= api
    .get<PublicConfig>("/config")
    .then((response) => response.data)
    .catch((): PublicConfig => ({ registrationOpen: false, oauth: { google: false, microsoft: false } }))
    .then((config) => {
      cached = config
      return config
    })
  return pending
}

export const publishRegistrationOpen = (open: boolean) => {
  const next = { registrationOpen: open, oauth: cached?.oauth ?? { google: false, microsoft: false } }
  cached = next
  pending = Promise.resolve(next)
  listeners.forEach((listener) => listener(next))
}

const usePublicConfig = (): PublicConfig | null => {
  const [config, setConfig] = useState<PublicConfig | null>(cached)
  useEffect(() => {
    listeners.add(setConfig)
    if (cached === null) void loadConfig().then(setConfig)
    return () => {
      listeners.delete(setConfig)
    }
  }, [])
  return config
}

export const useRegistrationOpen = (): boolean | null => usePublicConfig()?.registrationOpen ?? null

export const useOAuthProviders = () => usePublicConfig()?.oauth ?? { google: false, microsoft: false }
