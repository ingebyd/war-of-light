import {queryOptions} from '@tanstack/react-query'
import type {Match, Turn} from '../../src/match'

async function read<T>(path: string, signal: AbortSignal): Promise<T> {
  const response = await fetch(path, {signal, cache: 'no-store'})
  if (!response.ok) throw new Error('Match API ' + response.status)
  return response.json()
}

// The wire format is locale independent. Changing language never creates a match.
export function matchQuery(id: string) {
  return queryOptions({
    queryKey: ['matches', id] as const,
    queryFn: ({signal}) => read<Match>('/api/matches/' + encodeURIComponent(id), signal),
    refetchInterval: ({state}) => {
      const match = state.data
      return !match || match.winner || match.draw ? false : 2000
    },
    retry: 1
  })
}

export function turnsQuery(id: string, ply: number) {
  return queryOptions({
    queryKey: ['matches', id, 'turns', ply] as const,
    queryFn: async ({signal}) => {
      const turns = await read<Turn[] | null>('/api/matches/' + encodeURIComponent(id) + '/turns', signal)
      // Another turn can land while the snapshot and its history are in flight.
      return (turns ?? []).slice(0, ply)
    },
    staleTime: Infinity,
    retry: 1
  })
}
