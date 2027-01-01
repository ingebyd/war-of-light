'use client'

import type { GroveSource } from '../../../src/groveSource'
import { homeMap, type ArenaMap } from '../../../src/arenaMap'
import type { ArmyRace } from '../../../src/armyRaces'
import {
  QueryClient,
  QueryClientProvider,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { Header } from './Header'
import { Arena } from './Arena'
import { Lobby, type LobbyProps } from './Lobby'
import { Setup } from './Setup'
import { awaitsOpponent, Challenge, useAccepted } from './Challenge'
import { Deployment } from './Deployment'
import { defaults, roomRequest, seriesOver, type Room } from '../model'
import { useRouter, Link } from '../i18n/navigation'
import opening from '../opening'
import type { Ability, Side } from '../../../src/match'
import { playableRaces } from '../warriors'

const preview: Room = {
  id: 'preview',
  score: { human: 2, orc: 1 },
  options: { ...defaults, rounds: 5 },
  game: 4,
  time: { human: 288000, orc: 296000 },
  connected: { human: true, orc: true },
  agents: { human: 'Codex', orc: 'Claude Code' },
  status: 'playing',
  since: 0,
  viewers: 128,
  turns: [],
  timestamps: [],
  match: opening,
}

const grovePreview: Room = { ...preview, heroes: { human: { race: 'elf', portrait: 0 } } }
const paintPreview: Room = {
  ...preview,
  arenaMap: 'foundry',
  heroes: { human: { race: 'orc', portrait: 1 }, orc: { race: 'orc', portrait: 0 } },
}

const arenaMaps: ArenaMap[] = ['whitePass', 'foundry', 'grove', 'veil', 'hollow']
const lostInDemo = ['human9', 'human10', 'human11', 'human3', 'orc2', 'orc9', 'orc10', 'orc4', 'orc11']
const powers: Record<ArmyRace, Ability> = { human: 'recalibrate', orc: 'crane', elf: 'roots', undead: 'cairn', beast: 'howl' }
function lossesScene(left: string | null, right: string | null, map: string | null): Partial<Room> {
  const race = (name: string | null, other: ArmyRace) => playableRaces.find((r) => r === name) ?? other
  const human = race(left, 'human')
  return {
    arenaMap: arenaMaps.find((m) => m === map) ?? homeMap(human),
    heroes: { human: { race: human, portrait: 0 }, orc: { race: race(right, 'orc'), portrait: 1 } },
  }
}

interface Props {
  coin?: Room['toss']
  grove?: GroveSource
  id: string
  // The room was opened by the code from a challenge link.
  duel?: boolean
  seat?: Side
  spectator: boolean
}
export function Site(props: Props | { lobby: LobbyProps }) {
  const [client] = useState(() => new QueryClient())
  return (
    <QueryClientProvider client={client}>
      {'lobby' in props ? (
        <Lobby {...props.lobby} />
      ) : (
        <Content key={props.id + ':' + (props.spectator ? 'watch' : (props.seat ?? 'host'))} {...props} />
      )}
    </QueryClientProvider>
  )
}
function Content({ id, seat, spectator, grove, duel, coin }: Props) {
  const cache = useQueryClient(),
    router = useRouter(),
    t = useTranslations()
  const query: Record<string, string> = {}
  const params = useSearchParams()
  if (id) {
    if (!duel) query.room = id
  } else {
    query.demo = '1'
    for (const key of ['source', 'focus', 'mirror']) {
      const value = params.get(key)
      if (value) query[key] = value
    }
  }
  if (seat) query.join = seat
  if (spectator) query.watch = '1'
  const { data, isError } = useQuery({
    queryKey: ['room', id, spectator ? 'watch' : (seat ?? 'host')],
    enabled: !!id,
    queryFn: () => roomRequest(id, undefined, undefined, spectator ? 'watch' : seat),
    retry: (count, error) => error.message !== '404' && count < 1,
    refetchInterval: (q) => {
      const room = q.state.data
      if (q.state.error?.message === '404' || ['finished', 'error'].includes(room?.status ?? '')) return false
      if (room?.toss?.serverNow) return Math.min(1200, Math.max(80, room.since - room.toss.serverNow + 30))
      // While the board is set up, the page tells the server soon after it is ready.
      if (room?.placing) return 400
      return 1200
    },
    // A host waiting for an opponent is told even from another tab, so the page keeps asking.
    refetchIntervalInBackground: awaitsOpponent(
      cache.getQueryData<Room>(['room', id, spectator ? 'watch' : (seat ?? 'host')]),
    ),
  })
  useAccepted(data)
  const mutation = useMutation({
    onError: (_, request) => {
      if (['assist', 'surrender', 'offerDraw', 'acceptDraw'].includes(request.action))
        void cache.invalidateQueries({ queryKey: ['room', id] })
    },
    mutationFn: ({ action, value }: { action: string; value?: unknown }) =>
      roomRequest(id, action, value, spectator ? 'watch' : seat),
    onSuccess: async (r, request) => {
      if (request.action === 'cancel') {
        cache.removeQueries({ queryKey: ['room', id] })
        router.replace('/arena')
        return
      }
      await cache.cancelQueries({ queryKey: ['room', id] })
      cache.setQueryData(['room', id, seat ?? 'host'], r)
    },
  })
  const focus = !id && params.get('focus')
  const castRace = focus === 'cast' && (playableRaces.find(race => race === params.get('race')) ?? 'undead')
  const beastfolk = !!focus && ['howl', 'ember-crown', 'grizzly', 'boar-moon', 'stag-crown'].includes(focus)
  const undeadPreview = focus && ['undead', 'reaper', 'throne', 'sarcophagus', 'hand', 'bat', 'cairn'].includes(focus)
  // Spectators of a tactical deployment see the commanders. One army is ready, the other still deploys.
  const [deployUntil] = useState(() => Date.now() + 90000)
  // The countdown scene opens 15 seconds before the move limit ends and repeats, to tune its last seconds.
  const [countdownSince, setCountdownSince] = useState(0)
  useEffect(() => {
    if (focus !== 'countdown' && focus !== 'losses') return
    const restart = () => setCountdownSince(Date.now() - 45000)
    restart()
    const timer = setInterval(restart, 18000)
    return () => clearInterval(timer)
  }, [focus])
  const mirror = !id && !focus && !grove && playableRaces.find((race) => race === params.get('mirror'))
  const previewRace = castRace || mirror
  const room: Room | undefined = id
    ? data?.botOpponent
      ? { ...data, agents: { ...data.agents, orc: t('UI.bot') } }
      : data
    : focus === 'countdown' || focus === 'losses'
      ? {
          ...preview,
          ...(focus === 'losses' && lossesScene(params.get('race'), params.get('enemy'), params.get('map'))),
          options: { ...preview.options, moveLimit: 1 },
          // No beam on the board: the scene is about the clock. The losses scene knocks out
          // mirrors, prisms and shields of both armies. &race, &enemy and &map pick the armies and the field.
          match: {
            ...opening,
            last: undefined,
            // Medallions stand over the panels as in a real battle.
            abilities:
              focus === 'losses'
                ? (['human', 'orc'] as const).map((side, i) => {
                    const race = playableRaces.find((r) => r === params.get(i ? 'enemy' : 'race')) ?? side
                    return { side, race, ability: powers[race], charge: 12 + 8 * i, need: 20, ready: !!i }
                  })
                : undefined,
            units:
              focus === 'losses'
                ? opening.units.filter((u) => !lostInDemo.includes(u.id))
                : opening.units,
          },
          clients: { human: 'Codex', orc: 'Claude Code' },
          mcp: { human: true, orc: true },
          since: countdownSince,
        }
    : coin
      ? {
          ...preview,
          game: 1,
          arenaMap: homeMap(coin.side),
          score: { human: 0, orc: 0 },
          time: { human: 300000, orc: 300000 },
          toss: coin,
          match: { ...opening, ply: 0, last: undefined, side: coin.side },
        }
      : previewRace
        ? {
            ...preview,
            arenaMap: homeMap(previewRace),
            heroes: {
              human: { race: previewRace, portrait: 0 },
              orc: { race: mirror || (previewRace === 'orc' ? 'human' : 'orc'), portrait: 1 },
            },
          }
        : focus === 'deploy'
          ? {
              ...preview,
              status: 'deploying',
              arenaMap: 'veil',
              agents: { human: 'CopperRune', orc: 'NightlyMarshal' },
              heroes: { human: { race: 'undead', portrait: 0 }, orc: { race: 'orc', portrait: 1 } },
              clients: { human: 'Claude Code', orc: 'Claude Code' },
              models: { human: 'Opus 5.5', orc: 'Opus 5.5' },
              mcp: { human: true, orc: true },
              deployment: { deadline: deployUntil, locked: { human: true, orc: false } },
            }
          : focus === 'hollow' || beastfolk
            ? { ...preview, arenaMap: 'hollow', heroes: focus === 'hollow' ? { human: { race: 'beast', portrait: 0 } } : preview.heroes }
            : focus === 'veil' || undeadPreview
              ? { ...preview, arenaMap: 'veil', heroes: { human: { race: 'undead', portrait: 0 } } }
              : focus === 'orcs' || focus === 'paint'
                ? focus === 'orcs'
                  ? { ...preview, arenaMap: 'foundry' }
                  : paintPreview
                : focus === 'elves' && params.get('still') === '1'
                  ? { ...grovePreview, arenaMap: 'grove' }
                  : grove
                    ? grovePreview
                    : preview
  const previewMap = focus === 'frost' || focus === 'whitePass'
    ? 'whitePass'
    : focus === 'foundry' || focus === 'grove' || focus === 'veil' || focus === 'hollow' ? focus : undefined
  const setup = room?.status === 'waiting' || room?.status === 'ready'
  return (
    <>
      <Header
        finished={room?.status === 'finished'}
        create={() => router.push({ pathname: '/arena', query: { create: '1' } })}
        creating={mutation.isPending}
        setup={setup || room?.status === 'deploying'}
        playing={
          !!id &&
          !!room?.match &&
          room.status !== 'error' &&
          !(room.status === 'finished' && seriesOver(room))
        }
        demo={!id}
        query={query}
      />
      {/* A stale assist means the warrior moved first. The arena shows that move. */}
      {mutation.isError && !(mutation.variables?.action === 'assist' && mutation.error.message === '409') && (
        <div
          role="alert"
          className="fixed z-50 bottom-5 left-1/2 -translate-x-1/2 bg-panel p-4 rounded-lg shadow-lg text-orc"
        >
          {t(
            mutation.variables?.action === 'assist'
              ? 'Assist.stale'
              : mutation.variables?.action === 'deploy'
                ? 'Deploy.error'
                : 'UI.failure',
          )}
          <button onClick={() => mutation.reset()} className="ml-4" aria-label={t('UI.close')}>
            ×
          </button>
        </div>
      )}
      {isError || room?.status === 'error' ? (
        <div className="grid justify-items-center gap-4 pt-28 text-lg">
          {t(room?.challenge || duel ? 'Lobby.closed' : 'UI.error')}
          <Link className="control" href="/arena">
            {t('UI.exit')}
          </Link>
        </div>
      ) : room?.deployment ? (
        <Deployment
          key={room.game}
          room={room}
          pending={mutation.isPending}
          confirm={(units) => mutation.mutate({ action: 'deploy', value: { units, game: room.game } })}
        />
      ) : room?.challenge && setup ? (
        <Challenge
          room={room}
          spectator={spectator}
          pending={mutation.isPending}
          submit={(action, value) => mutation.mutate({ action, value })}
        />
      ) : room && setup ? (
        <Setup
          room={room}
          seat={seat}
          spectator={spectator}
          pending={mutation.isPending}
          submit={(action, value) => mutation.mutate({ action, value })}
        />
      ) : room?.match ? (
        <Arena
          castLab={focus === 'abilities'}
          rootLab={focus === 'roots'}
          hideJournal={
            focus === 'roots' ||
            focus === 'abilities' ||
            !!previewRace ||
            !!coin ||
            !!previewMap ||
            focus === 'finale' ||
            focus === 'humans' ||
            focus === 'orcs' ||
            focus === 'elves' ||
            !!undeadPreview ||
            beastfolk ||
            focus === 'static' ||
            focus === 'paint' ||
            focus === 'gallery'
          }
          gallery={focus === 'gallery' || focus === 'roots'}
          previewMap={previewMap}
          initialPieces={!!previewMap && params.get('pieces') === '1'}
          grove={id ? undefined : focus === 'gallery' ? 'equinox' : grove}
          // Demo scenes can be seen from the far edge too: &side=orc.
          room={!id && params.get('side') === 'orc' ? { ...room, you: 'orc' } : room}
          pending={mutation.isPending}
          surrender={
            !spectator && room.surrender
              ? () => mutation.mutate({ action: 'surrender', value: { game: room.game } })
              : undefined
          }
          draw={
            !spectator && (room.drawChoice?.offer || room.drawChoice?.accept)
              ? () =>
                  mutation.mutate({
                    action: room.drawChoice!.accept ? 'acceptDraw' : 'offerDraw',
                    value: { game: room.game, ply: room.match!.ply },
                  })
              : undefined
          }
          assist={
            !spectator && room.assist === room.match.side
              ? (move) =>
                  mutation.mutate({
                    action: 'assist',
                    value: { move, game: room.game, ply: room.match!.ply, side: room.assist },
                  })
              : undefined
          }
        />
      ) : (
        <p className="text-muted text-center mt-20">{t('Arena.loading')}</p>
      )}
    </>
  )
}
