'use client'
import { createContext, useContext } from 'react'

interface Origins {
  game: string
  site: string
}
const Origin = createContext<Origins | null>(null)
export function OriginProvider({ game, site, children }: Origins & { children: React.ReactNode }) {
  return <Origin.Provider value={{ game, site }}>{children}</Origin.Provider>
}
export function useOrigins() {
  const origins = useContext(Origin)
  if (!origins) throw new Error('Missing War of Light origin')
  return origins
}
export function useOrigin() {
  return useOrigins().game
}
