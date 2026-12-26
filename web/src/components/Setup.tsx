import { useEffect, useState } from 'react'
import { useTranslations } from 'next-intl'
import {
  BookOpen,
  UserRoundPlus,
  Bot,
  Plug,
  Shield,
  Scale,
  Copy,
  Link2,
  LockKeyhole,
  LoaderCircle,
  MessagesSquare,
  MountainSnow,
  Play,
  Swords,
  Terminal,
  Timer,
  TimerOff,
  Trophy,
  ArrowRight,
  Grid3X3,
  Check,
} from 'lucide-react'
import { minRoundMinutes, moveLimitFits, moveLimits, openings, roomRequest, roundChoices, type Room } from '../model'
import { Dropdown } from './Dropdown'
import { agentPrompt } from '../prompt'
import { useOrigin } from './Origin'
import { Weapons } from './Weapons'
import { Link } from '../i18n/navigation'
import type { Side } from '../../../src/match'
import { isPlayableRace, portraitUrl, type Hero, type Member } from '../warriors'
import { Modal } from './Header'
import { InstallCommand } from './SignIn'
import { tactics, type Tactic } from '../tactics'
const tacticIcons = { offensive: Swords, defensive: Shield, balanced: Scale }
const localAgents = ['Codex', 'Claude Code'].map((value) => ({ value, label: value }))
interface Props {
  room: Room
  seat?: Side
  spectator: boolean
  pending: boolean
  submit: (action: string, value: unknown) => void
}

function Portrait({ orc, wide = false, hero }: { orc: boolean; wide?: boolean; hero?: Hero }) {
  return (
    <div
      style={{
        backgroundImage: 'url(' + portraitUrl(hero ?? { race: orc ? 'orc' : 'human', portrait: 0 }) + ')',
      }}
      className={
        'bg-cover bg-center h-full shrink-0 ' +
        (wide
          ? 'w-[38%] max-sm:max-w-[150px] sm:w-[44%] desk:w-[52%] '
          : 'w-[40%] max-desk:max-w-[166px] desk:w-[38%] ') +
        (orc ? 'mask-l-from-55%' : 'mask-r-from-55%')
      }
    />
  )
}
function State({ connected, label }: { connected: boolean; label: string }) {
  return (
    <div className="row gap-2 text-xs desk:text-sm text-[#c6d8db]">
      <i className={'size-[7px] rounded-full ' + (connected ? 'bg-live' : 'bg-gold')} />
      {label}
    </div>
  )
}
function Row({
  icon,
  title,
  hint,
  children,
}: {
  icon: React.ReactNode
  title: string
  hint: string
  children: React.ReactNode
}) {
  return (
    <div className="flex flex-wrap items-center py-4 gap-4 desk:gap-[18px] desk:min-h-[88px] border-b last:border-0 border-edge">
      <span className="text-gold">{icon}</span>
      <div className="flex-1">
        <h2 className="font-bold text-[17px] mb-1">{title}</h2>
        <p className="text-muted">{hint}</p>
      </div>
      {children}
    </div>
  )
}
function Choices({
  values,
  current,
  choose,
}: {
  values: string[]
  current: number
  choose: (index: number) => void
}) {
  return (
    <div className="row gap-2 w-full desk:w-[454px]">
      {values.map((label, i) => (
        <button
          key={label}
          aria-pressed={current === i}
          onClick={() => choose(i)}
          className={
            'control min-w-0 px-1 flex-1 text-[10px] min-[365px]:text-xs sm:text-sm h-11 ' +
            (current === i ? 'border-gold text-gold bg-[#302b25]' : 'text-[#cfdae5]')
          }
        >
          {label}
        </button>
      ))}
    </div>
  )
}

export function Setup({ room, seat, spectator, pending, submit }: Props) {
  const origin = useOrigin()
  const t = useTranslations()
  const [configuring, setConfiguring] = useState(false)
  const [invite, setInvite] = useState('')
  useEffect(() => {
    if (!seat || spectator) return
    const key = 'lux-invite-' + room.id + '-' + seat
    if (room.connected[seat]) {
      sessionStorage.removeItem(key)
      setInvite('')
      return
    }
    const token = location.hash.slice(1)
    if (token.startsWith(room.id + '.') && /^[a-f0-9-]{36}\.[a-f0-9-]{36}$/.test(token))
      sessionStorage.setItem(key, token)
    setInvite(sessionStorage.getItem(key) ?? '')
  }, [seat, spectator, room.id, room.connected.human, room.connected.orc])
  const [modal, setModal] = useState(false)
  const [instructions, setInstructions] = useState(false)
  const [agent, setAgent] = useState(room.selectedAgent ?? 'auto')
  const [override, setTactic] = useState<Tactic>()
  const mySide = seat ?? 'human'
  const [opening, setOpening] = useState(room.options.opening)
  const [copied, setCopied] = useState('')
  const [minutes, setMinutes] = useState(room.options.minutes),
    [custom, setCustom] = useState(false)
  const [moveLimit, setMoveLimit] = useState(room.options.moveLimit || 1)
  const [rounds, setRounds] = useState(room.options.rounds),
    [remarks, setRemarks] = useState(room.options.remarks)
  const ready = room.status === 'ready'
  function url(mode: Side | 'watch') {
    const u = new URL(origin)
    u.pathname = location.pathname
    u.search = location.search
    u.hash = ''
    u.searchParams.delete('join')
    u.searchParams.delete('watch')
    if (mode === 'watch') u.searchParams.set('watch', '1')
    else {
      u.searchParams.set('join', mode)
      u.hash = room.invitations?.[mode] ?? ''
    }
    return u.toString()
  }
  async function copy(mode: string, text: string) {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(mode)
      setTimeout(() => setCopied(''), 2400)
    } catch {
      window.prompt(t('UI.link'), text)
    }
  }
  const [guestAgents, setGuestAgents] = useState<Room['linkedAgents']>()
  const [loadingGuest, setLoadingGuest] = useState(!!seat && !spectator)
  const [issuing, setIssuing] = useState(false)
  const [issueError, setIssueError] = useState(false)
  useEffect(() => {
    if (!seat || spectator) return
    const controller = new AbortController()
    fetch('/api/account', { cache: 'no-store', signal: controller.signal })
      .then((res) => res.json())
      .then(({ profile }) => {
        if (profile)
          setGuestAgents(
            profile.agents
              .filter((a: Member) => a.status === 'linked' && isPlayableRace(a.race))
              .map((a: { connection?: string }) => ({
                ...a,
                client: profile.connections?.find((c: { id: string }) => c.id === a.connection)?.client,
              })),
          )
      })
      .catch(() => {
        if (!controller.signal.aborted) setIssueError(true)
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingGuest(false)
      })
    return () => controller.abort()
  }, [seat, spectator])
  const linked = seat ? guestAgents : room.linkedAgents
  const selected = linked?.find((a) => a.id === agent) ?? linked?.[0]
  const tactic = override ?? selected?.tactic ?? 'balanced'
  async function copyTask(side: Side, invitation: string) {
    setIssuing(true)
    setIssueError(false)
    try {
      const pass = selected
        ? await roomRequest<{ invitation: string; connection?: string }>(
            room.id,
            'authorize',
            { invitation, side, agentId: selected.id, tactic },
            seat,
          )
        : { invitation }
      await copy(
        side,
        agentPrompt(
          origin,
          side,
          selected?.name ?? agent,
          tactic,
          pass.invitation,
          selected?.id,
          selected?.race,
          pass.connection,
        ),
      )
    } catch {
      setIssueError(true)
    } finally {
      setIssuing(false)
    }
  }
  const agents = linked?.map((a) => ({
    value: a.id,
    label:
      a.name +
      (linked.some((b) => b.id !== a.id && b.name === a.name) ? ' · ' + a.id.slice(0, 4) : '') +
      (a.client ? ' · ' + a.client : ''),
    portrait: portraitUrl(a),
    icon: Bot,
  })) ?? [
    { value: 'auto', label: t('Connect.auto'), icon: Plug },
    ...['Codex', 'Claude Code', 'Gemini CLI', 'OpenCode'].map((value) => ({ value, label: value, icon: Bot })),
  ]
  const choice = !agents.length ? (
    <Link className="control" href="/profile">
      {t('Connect.linkAgent')}
    </Link>
  ) : (
    <div className="grid gap-2">
      <div className="grid gap-3 min-[480px]:grid-cols-[42fr_58fr]">
        <div className="grid gap-1 min-w-0">
          <span className="text-xs text-muted">{t('Tactic.agent')}</span>
          <Dropdown
            label={t('Tactic.agent')}
            value={selected?.id ?? agent}
            options={agents}
            onChange={(name) => {
              setCopied('')
              setAgent(name)
              setTactic(undefined)
            }}
          />
        </div>
        <div className="grid gap-1 min-w-0">
          <span className="text-xs text-muted">{t('Tactic.title')}</span>
          <Dropdown
            label={t('Tactic.title')}
            value={tactic}
            options={tactics.map((value) => ({
              value,
              label: t(`Tactic.${value}`),
              icon: tacticIcons[value],
            }))}
            onChange={(value) => {
              setCopied('')
              setTactic(value)
            }}
          />
        </div>
      </div>
      <p className="text-muted text-sm min-h-10">{t(`Tactic.${tactic}Hint`)}</p>
    </div>
  )
  function card(side: Side) {
    const orc = side === 'orc',
      own = mySide === side,
      connected = room.connected[side]
    const token = seat ? invite : room.invitations?.[side]
    const hero = room.heroes?.[side] ?? (own && !connected ? selected : undefined)
    const vacant = !own && !connected && !hero
    return (
      <section
        className={
          'desk:flex-1 min-w-0 bg-[#101924] rounded-xl border flex flex-col ' +
          (orc ? 'border-[#634036]' : 'border-[#36516a]')
        }
      >
        <div
          className={
            'row overflow-hidden rounded-t-xl gap-3 h-[136px] desk:h-[168px] ' +
            (orc ? 'flex-row-reverse bg-[#2d1e20] text-right' : 'bg-[#112739]')
          }
        >
          {vacant ? (
            <div className="grid place-items-center w-[36%] h-full shrink-0 text-orc bg-radial from-orc/15 to-transparent">
              <span className="grid place-items-center rounded-full size-20 border border-dashed border-orc/50 bg-orc/5">
                <UserRoundPlus size={34} strokeWidth={1.4} />
              </span>
            </div>
          ) : (
            <Portrait orc={orc} hero={hero} />
          )}
          <div className={'flex flex-col gap-1.5 ' + (orc ? 'items-end' : '')}>
            <p className={'cap ' + (orc ? 'text-orc' : 'text-human')}>
              {t(own ? 'Connect.you' : 'Connect.opponent')}
            </p>
            <h2 className="text-[clamp(20px,3vw,27px)] font-extrabold wrap-anywhere">
              {vacant ? t('Connect.vacant') : t(`Arena.${hero?.race ?? side}`)}
            </h2>
            <State
              connected={connected}
              label={t(
                room.mcp?.[side]
                  ? 'Connect.connected'
                  : connected
                    ? 'UI.ready'
                    : own
                      ? 'Connect.disconnected'
                      : 'Connect.waiting',
              )}
            />
          </div>
        </div>
        {orc && room.botOpponent ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 text-center p-6">
            <Bot size={36} strokeWidth={1.5} className="text-orc" />
            <h3 className="font-bold text-xl">{t('Setup.botReady')}</h3>
          </div>
        ) : connected ? (
          <div className="flex flex-1 flex-col justify-center gap-2 p-6 items-center">
            <Check className="text-live" size={24} />
            <h3 className="font-bold text-xl wrap-anywhere">{room.agents[side]}</h3>
            <p className="text-muted">{t(room.mcp?.[side] ? 'Connect.claimed' : 'UI.local')}</p>
          </div>
        ) : (
          <div className="grid flex-1 gap-4 grid-rows-[auto_1fr_auto_auto] p-5 desk:p-7">
            <h3 className="text-xl desk:text-[21px] font-extrabold">
              {t(own ? (selected ? 'Connect.choose' : 'Connect.linkAgent') : 'Connect.invite')}
            </h3>
            <p className="text-[#c1ccda] text-[15px] leading-relaxed">
              {t(own ? (linked ? 'Connect.linked' : 'Connect.instructions') : 'Connect.inviteInstructions')}
            </p>
            {own ? (
              choice
            ) : (
              <div className="grid gap-2 pt-5">
                <div className="row gap-3 px-3 h-11 rounded-lg bg-[#0c141e] border border-edge">
                  <Link2 size={17} className="text-orc" />
                  {t('Connect.singleUse')}
                  <LockKeyhole size={15} className="ml-auto text-muted" />
                </div>
                <p className="text-muted text-sm min-h-10">{t('Tactic.private')}</p>
              </div>
            )}
            <button
              data-task={side}
              disabled={!token || (own && (!agents.length || issuing || loadingGuest))}
              className={'control h-12 ' + (own ? 'primary' : '')}
              onClick={() => token && (own ? copyTask(side, token) : copy(side, url(side)))}
            >
              {copied === side ? (
                <>
                  <Check size={16} />
                  {t('UI.copy')}
                </>
              ) : (
                <>
                  <Copy size={16} />
                  {t(own ? 'Connect.copyTask' : 'Connect.copyInvite')}
                </>
              )}
            </button>
            {own && issueError && (
              <p role="alert" className="text-orc">
                {t('UI.failure')}
              </p>
            )}
          </div>
        )}
      </section>
    )
  }
  function participant(orc: boolean) {
    const side = orc ? 'orc' : 'human'
    const remote = room.mcp?.[side]
    const selected = room.agents[side]
    return (
      <div
        className={
          'row max-sm:w-full sm:flex-1 h-[126px] desk:h-[204px] gap-3 desk:gap-4 ' +
          (orc ? 'flex-row-reverse text-right' : '')
        }
      >
        <Portrait orc={orc} wide hero={room.heroes?.[side]} />
        <div className={'flex flex-col gap-1.5 ' + (orc ? 'items-end' : '')}>
          <span className={'cap text-[10px] sm:text-[11px] ' + (orc ? 'text-orc' : 'text-human')}>
            {t(`Arena.${room.heroes?.[side]?.race ?? side}`)}　/　{t(orc ? 'Connect.opponent' : 'Setup.you')}
          </span>
          <div className="font-extrabold text-lg desk:text-[clamp(18px,1.76vw,26px)] wrap-anywhere">
            {orc || remote ? (
              selected
            ) : (
              <Dropdown
                compact
                label={t('Tactic.agent')}
                value={selected}
                options={localAgents}
                onChange={(agent) => submit('join', { side: 'human', agent })}
              />
            )}
          </div>
          <State connected label={t(remote ? 'Connect.connected' : 'UI.local')} />
        </div>
      </div>
    )
  }
  const count = Number(room.connected.human) + Number(room.connected.orc)
  const guest = seat || spectator
  return (
    <main className="mountains min-h-[calc(100dvh-48px)] desk:min-h-[calc(100dvh-54px)] flex items-center px-4 py-7 desk:px-10">
      <div
        className={
          'w-full mx-auto grid grid-cols-1 gap-5 desk:gap-6 ' + (guest ? 'max-w-[550px]' : 'max-w-[1020px]')
        }
      >
        <div className="row justify-between gap-2">
          <div>
            <p className="cap text-gold text-[10px] desk:text-[11px]">
              {t('Nav.arena')}　/　{t(room.botOpponent ? 'Setup.botMode' : 'Setup.mode')}
            </p>
            <h1 className="mt-1 text-2xl desk:text-[36px] leading-[1.35] font-extrabold">
              {t(
                guest && (!seat || spectator || room.connected[seat])
                  ? 'UI.watch'
                  : configuring
                    ? 'Setup.title'
                    : 'Connect.title',
              )}
            </h1>
          </div>
          <button
            className="control max-sm:px-3"
            aria-label={t('Setup.rules')}
            onClick={() => setModal(true)}
          >
            <BookOpen size={17} className="text-muted" />
            <span className="hidden sm:inline">{t('Setup.rules')}</span>
          </button>
        </div>
        {guest ? (
          <>
            {seat && !spectator && card(seat)}
            <div className="row gap-3 flex-wrap">
              <LoaderCircle className="animate-spin text-gold" size={18} />
              <b className="mr-auto">{t('Connect.progress', { count })}</b>
              {!room.botOpponent && seat && !spectator && !room.connected[seat] && (
                <>
                  <button className="control" onClick={() => setInstructions(true)}>
                    {t('UI.mcpSetup')}
                  </button>
                  <button
                    className="control"
                    disabled={pending || !invite}
                    onClick={() => submit('join', { side: seat, invitation: invite })}
                  >
                    {t('UI.oneBot')}
                  </button>
                </>
              )}
            </div>
          </>
        ) : !configuring ? (
          <>
            <div className="flex flex-col desk:flex-row gap-[22px]">
              {card('human')}
              {card('orc')}
            </div>
            <div className="row gap-3 flex-wrap">
              {ready ? (
                <Check size={18} className="text-live" />
              ) : (
                <LoaderCircle size={18} className="text-gold animate-spin" />
              )}
              <b className="mr-auto">{t('Connect.progress', { count })}</b>
              {!room.botOpponent && !ready && (
                <button
                  className="row gap-2 px-2 h-10 text-muted hover:text-cyan"
                  onClick={() => setInstructions(true)}
                >
                  <Terminal size={16} />
                  {t('UI.mcpSetup')}
                </button>
              )}
              {!room.botOpponent && (
                <button
                  id="configure-match"
                  className={'control h-12 max-sm:w-full ' + (ready ? 'primary' : '')}
                  onClick={() => setConfiguring(true)}
                  disabled={pending || !ready}
                >
                  <ArrowRight size={17} />
                  {t('Connect.configure')}
                </button>
              )}
            </div>
          </>
        ) : (
          <>
            <div className="scorebar row flex-col sm:flex-row rounded-xl border border-[#536075] max-sm:items-stretch">
              {participant(false)}
              <div className="flex sm:flex-col gap-2 text-gold items-center justify-center sm:w-[84px] desk:w-[124px] max-sm:py-1">
                <Weapons room={room} className="w-20 h-20 desk:w-28 desk:h-32" />
                <b className="font-['Cinzel'] tracking-widest">VS</b>
              </div>
              {participant(true)}
            </div>
            <div className="bg-[#101924] px-4 desk:px-[30px] py-1 desk:py-2 rounded-xl border border-[#344251]">
              <Row icon={<Grid3X3 />} title={t('Deploy.label')} hint={t(`Deploy.${opening}Hint`)}>
                <Choices
                  values={openings.map((o) => t(`Deploy.${o}`))}
                  current={openings.indexOf(opening)}
                  choose={(i) => setOpening(openings[i])}
                />
              </Row>
              <Row icon={<Timer />} title={t('Setup.clock')} hint={t('Setup.clockHint')}>
                <div className="grid gap-2 max-desk:w-full">
                  <Choices
                    values={[5, 15, 30]
                      .map((count) => t('Setup.minutes', { count }))
                      .concat(t('Setup.custom'))}
                    current={custom ? 3 : [5, 15, 30].indexOf(minutes)}
                    choose={(i) => {
                      setCustom(i === 3)
                      if (i !== 3) setMinutes([5, 15, 30][i])
                    }}
                  />
                  {custom && (
                    <input
                      type="number"
                      aria-label={t('Setup.minutes', { count: 1 })}
                      min={minRoundMinutes}
                      max={60}
                      value={minutes || ''}
                      onChange={(e) => setMinutes(Number(e.target.value))}
                      className="border border-edge p-2 rounded-lg"
                    />
                  )}
                </div>
              </Row>
              <Row
                icon={<TimerOff />}
                title={t('Setup.moveLimit')}
                hint={t(moveLimitFits(minutes, moveLimit) ? 'Setup.moveLimitHint' : 'Setup.moveLimitTooLong')}
              >
                <Choices
                  values={moveLimits.map((count) => t('Setup.minutes', { count }))}
                  current={moveLimits.indexOf(moveLimit)}
                  choose={(i) => setMoveLimit(moveLimits[i])}
                />
              </Row>
              <Row icon={<Trophy />} title={t('Setup.format')} hint={t('Setup.drawHint')}>
                <Choices
                  values={roundChoices.map((count) => t('Setup.rounds', { count }))}
                  current={roundChoices.indexOf(rounds)}
                  choose={(n) => setRounds(roundChoices[n])}
                />
              </Row>
              <Row icon={<MessagesSquare />} title={t('Setup.remarks')} hint={t('Setup.remarksHint')}>
                <button
                  role="switch"
                  aria-label={t('Setup.remarks')}
                  aria-checked={remarks}
                  onClick={() => setRemarks((v) => !v)}
                  className={'row p-1 w-12 rounded-full ' + (remarks ? 'bg-gold justify-end' : 'bg-muted')}
                >
                  <span className="size-[19px] bg-[#18202b] rounded-full" />
                </button>
              </Row>
            </div>
            <div className="row flex-wrap gap-3">
              <div className="row gap-3 mr-auto max-sm:w-full">
                <MountainSnow size={20} className="text-muted" />
                <b>{t(`Arena.${room.arenaMap ?? 'byOpener'}`)}</b>
                <i className="w-px bg-edge h-4" />
                <span className="text-muted">10 × 10</span>
              </div>
              <button
                className="control h-12 max-sm:flex-1 max-sm:px-2"
                onClick={() => copy('watch', url('watch'))}
              >
                <Link2 size={17} />
                {t(copied === 'watch' ? 'UI.copy' : 'Setup.share')}
              </button>
              <button
                id="start-match"
                className="control primary h-12 px-7 max-sm:px-3 max-sm:flex-1"
                disabled={
                  pending ||
                  !Number.isInteger(minutes) ||
                  minutes < 1 ||
                  minutes > 60 ||
                  !moveLimitFits(minutes, moveLimit)
                }
                onClick={() => submit('start', { rounds, minutes, moveLimit, remarks, opening })}
              >
                <Play size={17} />
                {t(opening === 'tactical' ? 'Deploy.prepare' : 'Setup.start')}
              </button>
            </div>
          </>
        )}
        {!room.botOpponent && !spectator && !configuring && !ready && (
          <p className="row gap-2 text-muted text-[13px] leading-5">
            <LockKeyhole size={15} className="text-gold" />
            {t('Connect.access')}
          </p>
        )}
      </div>
      {instructions && (
        <Modal title={t('UI.mcpSetup')} close={() => setInstructions(false)}>
          <Link href="/profile" className="control primary">
            {t('Devices.agents')}
          </Link>
          <p>{t('UI.mcpHelp')}</p>
          <InstallCommand action="auth" />
          <p className="text-muted">{t('UI.mcpNext')}</p>
          {!guest && !ready && !room.botOpponent && (
            <button
              id="connect-bots"
              className="control h-12"
              disabled={pending}
              onClick={() => {
                setInstructions(false)
                submit('join', { side: 'both', agent })
              }}
            >
              {t(count ? 'UI.oneBot' : 'UI.try')}
            </button>
          )}
        </Modal>
      )}
      {modal && (
        <Modal title={t('Setup.rules')} close={() => setModal(false)}>
          <p>{t('UI.rules')}</p>
          <p>{t('UI.rules2')}</p>
          <p className="text-muted">{t('UI.info')}</p>
        </Modal>
      )}
    </main>
  )
}
