import type { ArenaMap } from '../../../src/arenaMap'
import type { GroveSource } from '../../../src/groveSource'
import type { DisplayUnit } from '../../../src/army'
import type { ArmyRace, ArmyRaces } from '../../../src/armyRaces'
import type { GalleryView } from '../gallery'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useTranslations } from 'next-intl'
import Image from 'next/image'
import frame from '../images/centered.png'
import { cell, index, plain, type Match, type Action, type Side, type Unit } from '../../../src/match'
import { label } from '../../../src/optics'
import {
  Hand,
  RotateCcw,
  RotateCw,
  X,
  Check,
  Repeat2,
  Shield,
  Zap,
  Orbit,
  PanelsTopLeft,
  Move,
  ArrowLeftRight,
  Diamond,
} from 'lucide-react'
import { Dropdown } from './Dropdown'
import { BoardLoader } from './BoardLoader'
import { markBoardReady } from '../model'
import { AbilityMedallions } from './AbilityMedallions'
import { Casualties } from './Casualties'
import type { LogPlace } from '../layout'
import type { Losses } from '../../../src/fallen'
import { CastPicker } from './CastPicker'
import type { viewer, Direction, MotionPiece, PreviewRole } from '../viewer'

export function Board({
  castRequest,
  onRootPick,
  binding,
  exhibit,
  map = 'whitePass',
  previewPieces,
  match,
  grove,
  races: { human, orc },
  side,
  top,
  speed,
  effectsVolume,
  reset,
  onHit,
  onSettled,
  assist,
  onHelp,
  pending,
  log,
}: {
  match: Match
  // Where the floating battle log stands, so the casualty panel keeps clear of it.
  log?: LogPlace
  castRequest?: { race: ArmyRace }
  onRootPick?: (view: GalleryView) => void
  binding?: { bound: boolean; replay: boolean }
  exhibit?: GalleryView
  map?: ArenaMap
  previewPieces?: boolean
  grove?: GroveSource
  races: ArmyRaces
  // The viewer's own side. Spectators look from the human edge.
  side?: Side
  top: boolean
  speed: number
  effectsVolume: number
  reset: number
  onHit: (match: Match) => void
  onSettled: (match: Match) => void
  assist?: (action: Action) => void
  onHelp?: (match: Match, open: boolean) => void
  pending?: boolean
}) {
  const mount = useRef<HTMLDivElement>(null)
  const view = useRef<Awaited<ReturnType<typeof viewer>> | null>(null)
  const [state, setState] = useState('loading')
  // The owner picks the targets of the warrior's ready ability instead of a plain move.
  const [casting, setCasting] = useState(false)
  const stopCasting = useCallback(() => setCasting(false), [])
  useEffect(() => setCasting(false), [match.id, match.ply])
  const [progress, setProgress] = useState(0)
  const [losses, setLosses] = useState<Losses>()
  const [inspected, setInspected] = useState<DisplayUnit>()
  const race = inspected?.race ?? inspected?.side
  const team = human === orc || exhibit ? inspected?.side : undefined
  const color = race === 'undead' && team === 'orc' ? race : team ?? race
  const card = useRef<HTMLElement>(null)
  const [motion, setMotion] = useState<{
    piece: MotionPiece
    kind: Action['kind']
    side: Side
    loop: boolean
    frame?: number
  }>({
    piece: 'shield',
    kind: 'step',
    side: 'human',
    loop: true,
  })
  const [sample, setSample] = useState<{ role: PreviewRole; direction: Direction; loop: boolean }>({
    role: 'shield',
    direction: 'front',
    loop: true,
  })
  const t = useTranslations()
  useEffect(() => {
    const canvas = document.createElement('canvas')
    setState('loading')
    const parent = mount.current!
    canvas.className = 'size-full cursor-grab active:cursor-grabbing touch-none'
    parent.append(canvas)
    let closed = false
    let release = () => {}
    // The code itself is the first tenth of the bar, the models and textures the rest.
    Promise.all([import('../viewer'), import('../../../src/three')])
      .then(async ([{ viewer }, { DefaultLoadingManager: manager }]) => {
        if (closed) return
        let share = 0.1
        setProgress(share)
        manager.onProgress = (_, loaded, total) => {
          share = Math.max(share, 0.1 + 0.88 * (loaded / total))
          if (!closed) setProgress(share)
        }
        release = () => (manager.onProgress = () => {})
        const instance = await viewer(
          canvas,
          onHit,
          onSettled,
          (next) => {
            if (!closed && onRootPick && next?.race) return onRootPick({ race: next.race, role: next.role })
            if (!closed) setInspected((current) => (current?.id === next?.id ? undefined : next))
          },
          grove,
          map,
          { human, orc },
          (next) => {
            if (!closed) setLosses(next)
          },
        )
        if (closed) {
          instance.dispose()
          return
        }
        view.current = instance
        setProgress(1)
        setState('ready')
      })
      .catch((e) => {
        if (!closed) {
          console.error(e)
          setState('error')
        }
      })
      .finally(() => release())
    return () => {
      closed = true
      release()
      view.current?.dispose()
      view.current = null
      canvas.remove()
    }
  }, [onHit, onSettled, grove, map, human, orc, onRootPick])
  useLayoutEffect(() => {
    if (!inspected || !card.current || !view.current) return
    const stop = view.current.inspect(inspected, card.current)
    function key(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.stopPropagation()
        setInspected(undefined)
      }
    }
    function outside(e: PointerEvent) {
      if (e.target instanceof Node && !mount.current?.contains(e.target) && !card.current?.contains(e.target))
        setInspected(undefined)
    }
    document.addEventListener('keydown', key)
    document.addEventListener('pointerdown', outside)
    return () => {
      stop()
      document.removeEventListener('keydown', key)
      document.removeEventListener('pointerdown', outside)
    }
  }, [inspected])
  useEffect(() => {
    view.current?.setEffectsVolume(effectsVolume)
  }, [effectsVolume, state])
  useEffect(() => {
    view.current?.update(match)
  }, [match, state])
  // The server starts the clocks once the pieces of this game stand on every open board.
  useEffect(() => {
    if (state !== 'ready') return
    markBoardReady(match.id)
    return () => markBoardReady(undefined)
  }, [match.id, state])
  useEffect(() => {
    if (castRequest) view.current?.previewCast(castRequest.race)
  }, [castRequest, state])
  useEffect(() => {
    if (exhibit) view.current?.showExhibit(exhibit)
  }, [exhibit, state])
  useEffect(() => {
    if (binding) view.current?.bindRoots(binding.bound, binding.replay)
  }, [binding, state])
  useEffect(() => {
    if (previewPieces !== undefined) view.current?.showPieces(previewPieces)
  }, [previewPieces, state])
  useEffect(() => {
    view.current?.reset()
  }, [reset])
  useEffect(() => {
    view.current?.setSide(side)
  }, [side, state])
  useEffect(() => {
    view.current?.setMode(top)
  }, [top, state])
  useEffect(() => {
    view.current?.setSpeed(speed)
  }, [speed, state])
  useEffect(() => {
    if (state === 'error') onSettled(match)
  }, [state, match, onSettled])
  const [impact, setImpact] = useState(false)
  const preview = match.id === 'preview' && state === 'ready' ? view.current : null
  const elfLab = preview?.elfLab
  const lab = preview?.lab || (elfLab && impact)
  const motionLab = preview?.motionLab || (elfLab && !impact)
  useEffect(() => {
    if (motionLab)
      view.current?.previewMotion(motion.piece, motion.kind, motion.side, motion.loop, motion.frame)
  }, [motionLab, motion])
  const source = motion.piece === 'source'
  const loop = motionLab ? motion.loop : sample.loop
  function changeMode(destroy: boolean) {
    if (destroy === impact) return
    if (destroy) {
      const role = motion.piece === 'prism' || motion.piece === 'source' ? 'shield' : motion.piece
      setSample({ role, direction: 'left', loop })
    } else {
      const piece = sample.role
      if (piece === 'core' || piece === 'shield' || piece === 'mirror')
        setMotion({ piece, kind: 'step', side: 'human', loop })
    }
    setImpact(destroy)
  }
  function replay(repeat = loop) {
    if (motionLab) setMotion({ ...motion, loop: repeat, frame: undefined })
    else setSample({ ...sample, loop: repeat })
  }
  useEffect(() => {
    if (lab) view.current?.preview(sample.role, sample.direction, sample.loop)
  }, [lab, sample])
  return (
    <div className="viewport" aria-label={t(`Arena.${map}`)}>
      <div ref={mount} className="absolute inset-0" />
      <AbilityMedallions
        match={match.abilities ? match : undefined}
        castable={assist && !pending && match.legal.some((a) => !plain(a)) ? match.side : undefined}
        casting={casting}
        onCast={() => setCasting((c) => !c)}
      />
      {losses && !exhibit && <Casualties losses={losses} races={{ human, orc }} medals={!!match.abilities} seat={side} log={log} />}
      {inspected && race && (
        <aside
          ref={card}
          aria-label={t(`Piece.${inspected.role}`)}
          aria-live="polite"
          className="absolute top-0 left-0 z-20 w-[min(288px,calc(100%-20px))] max-h-[calc(100%-20px)] overflow-y-auto rounded-xl border border-edge bg-panel/98 shadow-xl shadow-black/40"
        >
          <div
            className={
              'row gap-2.5 border-b border-edge px-3 py-2.5 ' +
              (color === 'orc'
                ? 'bg-orc/10 text-orc'
                : color === 'beast'
                  ? 'bg-beast/10 text-beast'
                  : color === 'elf'
                    ? 'bg-elf/10 text-elf'
                    : color === 'undead'
                      ? 'bg-undead/10 text-undead'
                      : 'bg-human/10 text-human')
            }
          >
            <PieceIcon role={inspected.role} />
            <div>
              <div className="text-[11px] tracking-wider uppercase font-bold">
                {label(match.units.find((u) => !exhibit && u.id === inspected.id)?.at ?? inspected.at)} ·{' '}
                {t(`Arena.${race}`)}
              </div>
              <h3 className="font-bold text-ink leading-5">{t(`Piece.${inspected.role}`)}</h3>
            </div>
            <button
              className="icon ml-auto size-7 shrink-0"
              aria-label={t('UI.close')}
              onClick={() => setInspected(undefined)}
            >
              <X size={16} />
            </button>
          </div>
          <div className="p-3">
            <PieceRules role={inspected.role} />
          </div>
        </aside>
      )}
      {(lab || motionLab) && (
        <div className="absolute top-3 left-3 z-10 rounded-xl border border-edge bg-panel/95 shadow-lg p-3 w-[min(264px,calc(100%-24px))]">
          <div className="row mb-2 text-gold font-bold text-sm">
            {t(elfLab ? 'Arena.elf' : motionLab ? 'Motion.title' : 'Impacts.title')}
            <button
              className="icon size-8 ml-auto aria-pressed:text-cyan aria-pressed:bg-cyan/10"
              title={t('Impacts.loop')}
              aria-label={t('Impacts.loop')}
              aria-pressed={loop}
              onClick={() => replay(!loop)}
            >
              <Repeat2 size={17} />
            </button>
            <button
              className="icon size-8"
              aria-label={t(motionLab ? 'Motion.replay' : 'Impacts.replay')}
              title={t(motionLab ? 'Motion.replay' : 'Impacts.replay')}
              onClick={() => replay()}
            >
              <RotateCcw size={16} />
            </button>
          </div>
          {elfLab && (
            <div className="grid grid-cols-2 gap-1.5 mb-2">
              {[false, true].map((destroy) => (
                <button
                  key={String(destroy)}
                  aria-pressed={impact === destroy}
                  onClick={() => changeMode(destroy)}
                  className="h-9 rounded-md text-[13px] font-bold border border-edge hover:bg-white/10 aria-pressed:bg-gold/10 aria-pressed:border-gold/60 aria-pressed:text-gold"
                >
                  {t(destroy ? 'Motion.destroy' : 'Motion.move')}
                </button>
              ))}
            </div>
          )}
          {motionLab ? (
            <>
              {!elfLab && (
                <div className="grid grid-cols-2 gap-1.5 mb-2">
                  {(['human', 'orc'] as const).map((side) => (
                    <button
                      key={side}
                      aria-pressed={motion.side === side}
                      onClick={() => setMotion({ ...motion, side, frame: undefined })}
                      className="h-8 text-[13px] font-bold rounded-md border border-edge hover:bg-white/10 aria-pressed:bg-gold/10 aria-pressed:border-gold/60 aria-pressed:text-gold"
                    >
                      {t(`Arena.${side}`)}
                    </button>
                  ))}
                </div>
              )}
              <Dropdown<MotionPiece>
                label={t('Deploy.choose')}
                value={motion.piece}
                options={[
                  {
                    value: 'prism',
                    label: t(motion.side === 'orc' ? 'Motion.ratchet' : 'Deploy.prism'),
                    icon: Repeat2,
                  },
                  {
                    value: 'mirror',
                    label: t(motion.side === 'orc' ? 'Motion.fang' : 'Deploy.mirror'),
                    icon: PanelsTopLeft,
                  },
                  {
                    value: 'shield',
                    label: t(motion.side === 'orc' ? 'Motion.maw' : 'Deploy.shield'),
                    icon: Shield,
                  },
                  {
                    value: 'core',
                    label: t(motion.side === 'orc' ? 'Motion.smelter' : 'Deploy.core'),
                    icon: Orbit,
                  },
                  {
                    value: 'source',
                    label: t(
                      elfLab
                        ? 'Deploy.source'
                        : motion.side === 'human'
                          ? 'Motion.cyclops'
                          : 'Motion.crucible',
                    ),
                    icon: Zap,
                  },
                ]}
                onChange={(piece) =>
                  setMotion({
                    ...motion,
                    piece,
                    frame: undefined,
                    kind: piece === 'source' ? 'right' : piece === 'prism' ? 'swap' : 'step',
                  })
                }
              />
              <div className="grid grid-cols-2 gap-1.5 mt-2">
                {(['left', 'right', 'step', 'swap'] as const).map((kind) => {
                  if (kind === 'swap' && motion.piece !== 'prism') return null
                  if (kind === 'step' ? source : motion.piece === 'core') return null
                  return (
                    <button
                      key={kind}
                      aria-pressed={motion.kind === kind}
                      onClick={() => setMotion({ ...motion, kind, frame: undefined })}
                      className="row justify-center gap-1.5 h-9 only:col-span-2 last:odd:col-span-2 text-[13px] font-semibold rounded-md border border-edge bg-white/5 hover:bg-white/10 aria-pressed:border-cyan/60 aria-pressed:text-cyan aria-pressed:bg-cyan/10"
                    >
                      {kind === 'left' && <RotateCcw size={15} />}
                      {kind === 'right' && <RotateCw size={15} />}
                      {t(`Motion.${kind}`)}
                    </button>
                  )
                })}
              </div>
              <label className="mt-3 block text-muted text-xs">
                <span className="row justify-between">
                  {t('Motion.frame')}
                  <span className="text-cyan tabular-nums">
                    {motion.frame === undefined ? t('Motion.auto') : Math.round(motion.frame * 100) + '%'}
                  </span>
                </span>
                <input
                  type="range"
                  min="0"
                  max="100"
                  aria-label={t('Motion.frame')}
                  value={Math.round((motion.frame ?? 0) * 100)}
                  onChange={(e) => setMotion({ ...motion, frame: Number(e.currentTarget.value) / 100 })}
                  className="mt-2 w-full cursor-pointer accent-cyan"
                />
              </label>
            </>
          ) : (
            <>
              <Dropdown<PreviewRole>
                label={t('Deploy.choose')}
                value={sample.role}
                options={(
                  [
                    { value: 'shield', label: t('Deploy.shield'), icon: Shield },
                    { value: 'source', label: t('Deploy.source'), icon: Zap },
                    { value: 'mirror', label: t('Deploy.mirror'), icon: PanelsTopLeft },
                    { value: 'core', label: t('Deploy.core'), icon: Orbit },
                    { value: 'smelter', label: t('Motion.smelter'), icon: Orbit },
                    { value: 'fang', label: t('Motion.fang'), icon: PanelsTopLeft },
                    { value: 'maw', label: t('Motion.maw'), icon: Shield },
                  ] as const
                ).filter(({ value }) => !elfLab || ['shield', 'mirror', 'core'].includes(value))}
                onChange={(role) =>
                  setSample({
                    ...sample,
                    role,
                    direction: elfLab || role === 'mirror' || role === 'fang' ? 'left' : 'front',
                  })
                }
              />
              <div className="grid grid-cols-2 gap-1.5 mt-2">
                {(['front', 'rear', 'left', 'right'] as const).map((direction) => {
                  if (
                    (sample.role === 'mirror' || sample.role === 'fang') &&
                    (direction === 'front' || direction === 'right')
                  )
                    return null
                  return (
                    <button
                      key={direction}
                      aria-pressed={sample.direction === direction}
                      onClick={() => setSample({ ...sample, direction })}
                      className="h-9 text-[13px] font-semibold rounded-md border border-edge bg-white/5 hover:bg-white/10 aria-pressed:border-cyan/60 aria-pressed:text-cyan aria-pressed:bg-cyan/10"
                    >
                      {t(`Impacts.${direction}`)}
                    </button>
                  )
                })}
              </div>
            </>
          )}
        </div>
      )}
      {assist && casting && match.legal.some((a) => !plain(a)) && (
        <CastPicker
          key={'cast-' + match.id + '-' + match.ply}
          match={match}
          submit={assist}
          cancel={stopCasting}
          pending={!!pending}
          view={view.current}
        />
      )}
      {assist && !casting && (
        <Assist
          key={match.id + '-' + match.ply}
          match={match}
          submit={assist}
          onHelp={onHelp}
          pending={!!pending}
          view={view.current}
        />
      )}
      {state !== 'ready' && match.id === 'preview' && (
        <Image
          unoptimized priority alt="" fill
          src={map === 'veil' ? '/art/veil-sky.webp' : frame}
          className={map === 'veil' ? 'object-cover object-top' : 'object-cover'}
        />
      )}
      {state !== 'error' && <BoardLoader progress={progress} done={state === 'ready'} />}
      {state === 'error' && (
        <span className="absolute bottom-3 left-3 rounded bg-black/80 p-2">{t('UI.no3d')}</span>
      )}
    </div>
  )
}

export function PieceIcon({ role }: { role: Unit['role'] }) {
  const Icon = { source: Zap, core: Orbit, shield: Shield, mirror: PanelsTopLeft, prism: Diamond }[role]
  return <Icon size={22} />
}

function PieceRules({ role }: { role: Unit['role'] }) {
  const t = useTranslations('Piece')
  const ActionIcon = role === 'source' ? RotateCw : Move
  return (
    <div className="grid gap-2 text-[13px] leading-[1.45]">
      <p>{t(`${role}Effect`)}</p>
      <p className="flex gap-2 text-muted">
        <ActionIcon size={15} className="mt-0.5 text-gold" />
        {t(role === 'source' ? 'turn' : role === 'core' ? 'step' : 'move')}
      </p>
      {role === 'prism' && (
        <p className="flex gap-2 text-muted">
          <ArrowLeftRight size={15} className="mt-0.5 text-gold" />
          {t('swap')}
        </p>
      )}
    </div>
  )
}

function Assist({
  match,
  submit,
  onHelp,
  pending,
  view,
}: {
  match: Match
  submit: (action: Action) => void
  onHelp?: (match: Match, open: boolean) => void
  pending: boolean
  view: Awaited<ReturnType<typeof viewer>> | null
}) {
  const t = useTranslations()
  const [open, setOpen] = useState(false)
  useEffect(() => onHelp?.(match, open), [open])
  const [unit, setUnit] = useState('')
  const [candidate, choose] = useState<Action>()
  const selected = match.units.find((u) => u.id === unit)
  // The owner helps with plain moves. Race abilities are cast by the agent.
  const moves = match.legal.filter(plain)
  const legal = moves.filter((a) => a.unit === unit)
  const target = legal.find((a) => a.to === candidate?.to && a.kind === candidate?.kind)
  const pieces = match.units.filter((u) => moves.some((a) => a.unit === u.id))
  function select(id: string) {
    setUnit(id)
    choose(undefined)
    setOpen(true)
  }
  function close() {
    select('')
    setOpen(false)
  }
  useEffect(() => {
    function pick(n: number) {
      const action = legal.find((a) => n >= 0 && a.to === n)
      if (action) {
        choose(action)
        return true
      }
      const piece = pieces.find((u) => index(u.at) === n)
      if (piece) select(piece.id)
      else close()
      return !!piece
    }
    view?.assist(pending ? undefined : pick, selected, legal)
    return () => view?.assist()
  }, [view, match, unit, pending])
  const right = match.side === 'orc'
  const description = (a: Action) => t(`Log.${a.kind}`, { to: label(cell(a.to)) })
  return (
    <div
      className={
        // The panel hangs under the portrait of the warrior it helps, above the floating journal.
        // With race abilities the medallions hold both top corners, so it starts beside ours.
        'absolute z-11 top-2 sm:top-4 ' +
        (match.abilities
          ? 'max-w-[calc(100%-176px)] ' + (right ? 'right-[88px]' : 'left-[88px]')
          : 'max-w-[calc(100%-16px)] ' + (right ? 'right-2 sm:right-4' : 'left-2 sm:left-4'))
      }
    >
      {!open ? (
        <button
          onClick={() => setOpen(true)}
          className="control bg-panel/95 text-gold border-gold/50 shadow-lg"
        >
          <Hand size={16} />
          {t('Assist.title')}
        </button>
      ) : (
        <div className="grid grid-cols-1 gap-2 bg-panel/95 shadow-xl rounded-xl border border-edge p-3 w-[min(256px,85vw)] max-w-full">
          <div className="row gap-2 font-bold text-gold">
            <Hand size={16} />
            {t('Assist.title')}
            <button className="icon ml-auto size-7" onClick={close} aria-label={t('UI.close')}>
              <X size={16} />
            </button>
          </div>
          <Dropdown
            label={t('Deploy.choose')}
            value={unit}
            onChange={select}
            options={[
              { value: '', label: t('Deploy.choose') },
              ...pieces.map((u) => ({ value: u.id, label: label(u.at) + ' · ' + t(`Deploy.${u.role}`) })),
            ]}
          />
          {selected && (
            <div className="row gap-1">
              {(['left', 'right'] as const).map((kind) => {
                const move = legal.find((a) => a.kind === kind)
                return (
                  <button
                    key={kind}
                    disabled={!move || pending}
                    className="icon border border-edge size-10 aria-pressed:text-gold"
                    title={t(`Log.${kind}`)}
                    aria-label={t(`Log.${kind}`)}
                    aria-pressed={target?.kind === kind}
                    onClick={() => choose(move)}
                  >
                    {kind === 'left' ? <RotateCcw size={17} /> : <RotateCw size={17} />}
                  </button>
                )
              })}
              {legal.some((a) => a.to >= 0) && (
                <div className="flex-1 min-w-0">
                  <Dropdown
                    label={t('Assist.square')}
                    value={String(target?.to ?? -1)}
                    options={[
                      { value: '-1', label: t('Assist.square') },
                      ...legal
                        .filter((a) => a.to >= 0)
                        .map((a) => ({ value: String(a.to), label: label(cell(a.to)) })),
                    ]}
                    onChange={(to) => choose(legal.find((a) => a.to >= 0 && a.to === Number(to)))}
                  />
                </div>
              )}
            </div>
          )}
          {selected && !target && (
            <div className="max-h-[max(54px,calc(100dvh-470px))] overflow-auto">
              <PieceRules role={selected.role} />
            </div>
          )}
          {target ? (
            <button onClick={() => submit(target)} className="control primary px-1" disabled={pending}>
              <Check size={16} />
              {description(target)}
            </button>
          ) : (
            <p className="text-xs text-muted">{t('Assist.hint')}</p>
          )}
        </div>
      )}
    </div>
  )
}
