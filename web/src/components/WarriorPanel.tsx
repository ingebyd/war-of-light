import { useState } from 'react'
import { useTranslations } from 'next-intl'
import {
  Check,
  Swords,
  History,
  PlugZap,
  Monitor,
  Unplug,
  Trash2,
  KeyRound,
  Shield,
  Smile,
  Frown,
  Meh,
  Brain,
  Scale,
  UserRound,
  Trophy,
} from 'lucide-react'
import {
  portraitUrl,
  isPlayableRace,
  validName,
  type Connection,
  type Member,
  type Mood,
  type Warrior,
} from '../warriors'
import { tactics } from '../tactics'
import { Dropdown } from './Dropdown'
import { HeroPicker } from './HeroPicker'
import { Memory } from './Memory'
import { WarriorHistory } from './MatchHistory'
import { RankBadge } from './RankBadge'
import { rankOf } from '../ranks'
import { Modal } from './Header'

export type AccessAction = 'connect' | 'rotate' | 'disconnect' | 'remove'
const actions = {
  connect: ['connectAgent', 'confirmConnect', 'newPrompt'],
  rotate: ['rotate', 'confirmRotate', 'rotate'],
  disconnect: ['disconnect', 'confirmDisconnect', 'disconnect'],
  remove: ['remove', 'confirmRemove', 'remove'],
} as const
const tabs = { hero: UserRound, history: History, memory: Brain }

const expressions = { neutral: Meh, thinking: Brain, win: Smile, loss: Frown }
const tacticIcons = { offensive: Swords, defensive: Shield, balanced: Scale }

export function WarriorPanel({
  agent,
  busy,
  save,
  fight,
  access,
  assign,
  connections,
  setup,
}: {
  agent: Member
  busy: boolean
  save: (w: Warrior) => Promise<boolean>
  fight: () => void
  connections: Connection[]
  assign: (id: string) => void
  setup: () => void
  access: (kind: AccessAction) => void
}) {
  const t = useTranslations()
  const [draft, update] = useState<Warrior>()
  const [mood, setMood] = useState<Mood>('neutral')
  const [tab, setTab] = useState<keyof typeof tabs>('hero')
  const [dialog, ask] = useState<AccessAction>()
  const linked = agent.status === 'linked'
  const pending = agent.status === 'pending'
  const [choosing, choose] = useState(false)
  const [choice, pick] = useState('')
  const selected = connections.find((c) => c.id === agent.connection)
  const target = connections.find((c) => c.id === choice) ?? connections[0]
  function openSelector() {
    pick(agent.connection ?? connections[0]?.id ?? '')
    choose(true)
  }
  const [saved, setSaved] = useState(false)
  const current = draft ?? agent
  const dirty =
    !!draft &&
    ((['name', 'race', 'portrait', 'tactic'] as const).some((key) => draft[key] !== agent[key]) ||
      (draft.orders ?? '') !== (agent.orders ?? ''))
  const nameValid = validName(current.name.trim())
  const playable = isPlayableRace(current.race)
  const valid = nameValid && playable
  function change(patch: Partial<Warrior>) {
    update({ ...current, ...patch })
    setSaved(false)
  }
  async function commit(next?: 'fight' | 'connect' | 'assign') {
    if (dirty) {
      if (!(await save(current))) return
      update(undefined)
      setSaved(true)
    }
    if (next === 'assign' && target) assign(target.id)
    if (next === 'fight') fight()
    if (next === 'connect') access('connect')
  }
  return (
    <section className="bg-panel border border-edge rounded-xl shadow-xl min-w-0">
      <div className="flex gap-4 sm:gap-6 p-4 sm:p-6 items-center rounded-t-xl bg-linear-to-r from-[#173046] to-[#101822]">
        <div className="relative shrink-0">
          <img
            className="rounded-lg size-28 sm:size-[152px] border border-gold/60 shadow-lg"
            src={portraitUrl(current, mood)}
            alt={t(`Profile.${mood}`)}
          />
          <RankBadge
            race={current.race}
            rank={rankOf(agent.experience)}
            experience={agent.experience}
            className="absolute -right-4 -top-4 sm:-right-5 sm:-top-5 z-10 size-13 sm:size-[72px] origin-top-right"
          />
          <div className="row justify-center absolute left-0 right-0 bottom-0 gap-0.5 bg-linear-to-t from-black/95 to-transparent pt-5 pb-1.5 rounded-b-lg">
            {(Object.keys(expressions) as Mood[]).map((key) => {
              const Icon = expressions[key]
              return (
                <button
                  key={key}
                  className="icon size-6 sm:size-7 aria-pressed:bg-gold/20 aria-pressed:text-gold"
                  title={t(`Profile.${key}`)}
                  aria-label={t(`Profile.${key}`)}
                  aria-pressed={key === mood}
                  onClick={() => setMood(key)}
                >
                  <Icon size={16} />
                </button>
              )
            })}
          </div>
        </div>
        <div className="flex-1 min-w-0">
          <p className="cap text-human">{t(`Arena.${current.race}`)}</p>
          <h2 className="text-xl sm:text-3xl font-extrabold truncate mt-1" title={current.name}>
            {current.name || agent.name}
          </h2>
          <div className="row gap-x-4 gap-y-1 flex-wrap text-xs sm:text-sm text-muted mt-2 mb-3">
            <span>
              {t('Profile.games')} <b className="text-ink">{agent.games}</b>
            </span>
            <span className="row gap-1.5">
              <Trophy size={14} className="text-gold" />
              {t('Profile.wins')} <b className="text-gold">{agent.wins}</b>
            </span>
          </div>
          {linked ? (
            <button
              className="control primary w-full sm:w-auto sm:min-w-44 px-2 text-xs sm:text-sm"
              onClick={() => commit('fight')}
              disabled={busy || !valid}
            >
              <Swords size={17} />
              {t('Profile.fight')}
            </button>
          ) : (
            <button
              className="control primary w-full sm:w-auto sm:min-w-44 px-2 text-xs sm:text-sm"
              disabled={busy || !valid}
              onClick={openSelector}
            >
              <PlugZap size={17} className="hidden sm:block" />
              {t('Devices.assign')}
            </button>
          )}
        </div>
      </div>
      <div className="row px-3 sm:px-6 gap-3 sm:gap-5 border-b border-edge">
        {(Object.keys(tabs) as (keyof typeof tabs)[]).map((key) => {
          const Icon = tabs[key]
          return (
            <button
              className="row gap-2 text-muted py-3 text-xs sm:text-[13px] font-bold border-b-2 border-transparent aria-pressed:text-cyan aria-pressed:border-cyan"
              key={key}
              aria-pressed={key === tab}
              onClick={() => setTab(key)}
            >
              <Icon size={16} className="hidden sm:block" />
              {t(key === 'hero' ? 'Profile.hero' : key === 'history' ? 'Nav.history' : 'Profile.memory')}
            </button>
          )
        })}
      </div>
      <div className="grid grid-cols-1 gap-4 p-4 sm:p-6">
        {tab === 'memory' ? (
          <Memory agent={agent} />
        ) : tab === 'history' ? (
          <WarriorHistory agent={agent} />
        ) : (
          <>
            <div className="row gap-3 border border-edge bg-[#0c141e] rounded-lg p-3">
              <Monitor className="text-human shrink-0" size={18} />
              <div className="min-w-0 flex-1">
                <div className="text-xs text-muted">{t('Devices.agent')}</div>
                <b className="block text-sm truncate">
                  {selected
                    ? selected.client + ' · ' + selected.device + ' · ' + selected.id.slice(0, 6)
                    : t(linked ? 'Devices.direct' : 'Devices.none')}
                </b>
              </div>
              <button
                className="row text-human text-xs font-bold gap-1 hover:underline"
                disabled={busy || !valid}
                onClick={openSelector}
              >
                {t(linked ? 'Devices.change' : 'Devices.assign')}
              </button>
            </div>
            <div className="grid gap-4">
              <label className="grid gap-1.5 text-sm font-bold">
                {t('Profile.callsign')}
                <input
                  value={current.name}
                  maxLength={24}
                  onChange={(e) => change({ name: e.target.value })}
                  aria-invalid={!nameValid}
                  className="border bg-[#0c141e] rounded-lg border-edge px-3 h-11 aria-invalid:border-orc"
                />
                {!nameValid && <span className="text-orc text-xs">{t('Profile.invalid')}</span>}
              </label>
              {!playable && (
                <>
                  <span className="text-gold text-xs">{t('Profile.raceUnavailable')}</span>
                  <HeroPicker value={current} onChange={(hero) => change(hero)} />
                </>
              )}
            </div>
            <div>
              <b>{t('Profile.tactic')}</b>
              <div className="sm:hidden mt-2">
                <Dropdown
                  label={t('Profile.tactic')}
                  value={current.tactic}
                  options={tactics.map((value) => ({
                    value,
                    label: t(`Tactic.${value}`),
                    icon: tacticIcons[value],
                  }))}
                  onChange={(tactic) => change({ tactic })}
                />
              </div>
              <div className="hidden sm:grid grid-cols-3 gap-2 mt-2">
                {tactics.map((tactic) => {
                  const Icon = tacticIcons[tactic]
                  return (
                    <button
                      key={tactic}
                      aria-pressed={current.tactic === tactic}
                      title={t(`Tactic.${tactic}Hint`)}
                      onClick={() => change({ tactic })}
                      className="control gap-2 px-0.5 text-xs aria-pressed:border-human aria-pressed:text-human aria-pressed:bg-human/10"
                    >
                      <Icon size={15} />
                      {t(`Tactic.${tactic}`)}
                    </button>
                  )
                })}
              </div>
              <p className="mt-2 text-muted text-xs">{t(`Tactic.${current.tactic}Hint`)}</p>
            </div>
            <label className="grid gap-1.5 text-sm font-bold">
              {t('Profile.orders')}
              <textarea
                value={current.orders ?? ''}
                maxLength={2000}
                rows={4}
                placeholder={t('Profile.ordersPlaceholder')}
                onChange={(e) => change({ orders: e.target.value })}
                className="border bg-[#0c141e] rounded-lg border-edge p-3 font-normal leading-relaxed"
              />
              <span className="text-muted text-xs font-normal">{t('Profile.ordersHint', { agent: agent.name })}</span>
            </label>
            <div className="row justify-between gap-2">
              <span className="text-xs text-muted font-mono">ID · {agent.id.slice(0, 8)}</span>
              <button className="control" disabled={busy || !dirty || !valid} onClick={() => commit()}>
                <Check size={15} />
                {t(saved ? 'Profile.saved' : 'Profile.save')}
              </button>
            </div>
            <div className="row flex-wrap gap-x-5 gap-y-2 border-t border-edge pt-3 text-xs font-semibold">
              {linked && !agent.connection && (
                <button
                  className="row gap-1.5 text-human hover:underline py-1.5"
                  disabled={busy}
                  onClick={() => ask('rotate')}
                >
                  <KeyRound size={14} />
                  {t('Profile.rotate')}
                </button>
              )}
              {(linked || pending) && (
                <button
                  className="row gap-1.5 text-muted hover:text-ink py-1.5"
                  disabled={busy}
                  onClick={() => ask('disconnect')}
                >
                  <Unplug size={14} />
                  {t('Profile.disconnect')}
                </button>
              )}
              <button
                className="row gap-1.5 text-orc hover:underline sm:ml-auto py-1.5"
                disabled={busy}
                onClick={() => ask('remove')}
              >
                <Trash2 size={14} />
                {t('Profile.remove')}
              </button>
            </div>
          </>
        )}
      </div>
      {choosing && (
        <Modal title={t('Devices.assign')} close={() => choose(false)}>
          <p className="text-muted text-sm wrap-anywhere">
            {t('Devices.assignHint', { agent: current.name.trim() })}
          </p>
          {connections.length > 0 ? (
            <div className="grid grid-cols-1 gap-3">
              <Dropdown
                label={t('Devices.agent')}
                value={target?.id ?? connections[0].id}
                options={connections.map((c) => ({
                  value: c.id,
                  label: c.client + ' · ' + c.device + ' · ' + c.id.slice(0, 6),
                  icon: Monitor,
                }))}
                onChange={pick}
              />
              {(pending || (linked && !agent.connection)) && (
                <p className="text-gold text-xs">{t('Devices.old')}</p>
              )}
              <button
                className="control primary"
                disabled={busy || !valid || !target || target.id === agent.connection}
                onClick={() => {
                  choose(false)
                  void commit('assign')
                }}
              >
                {t('Devices.assign')}
              </button>
            </div>
          ) : (
            <p className="text-muted text-sm">{t('Devices.empty')}</p>
          )}
          <button
            className="control"
            onClick={() => {
              choose(false)
              setup()
            }}
          >
            <PlugZap size={16} />
            {t('Devices.add')}
          </button>
          {!linked && (
            <button
              className="row text-xs text-muted gap-2 justify-center hover:text-human"
              disabled={busy || !valid}
              onClick={() => {
                choose(false)
                if (pending) ask('connect')
                else void commit('connect')
              }}
            >
              <KeyRound size={14} />
              {t('Devices.manual')}
            </button>
          )}
        </Modal>
      )}
      {dialog && (
        <Modal title={t(`Profile.${actions[dialog][0]}`)} close={() => ask(undefined)}>
          <p className="text-muted text-sm wrap-anywhere">
            {t(
              dialog === 'disconnect' && agent.connection
                ? 'Devices.detach'
                : `Profile.${actions[dialog][1]}`,
              {
                agent: dialog === 'connect' ? current.name.trim() : agent.name,
              },
            )}
          </p>
          <div className="flex flex-wrap items-center justify-end gap-2">
            <button className="control" onClick={() => ask(undefined)}>
              {t('Profile.cancel')}
            </button>
            <button
              className={dialog === 'remove' ? 'control text-orc border-orc' : 'control primary'}
              disabled={busy || (dialog === 'connect' && !pending)}
              onClick={() => {
                ask(undefined)
                if (dialog === 'connect') void commit('connect')
                else access(dialog)
              }}
            >
              {t(`Profile.${actions[dialog][2]}`)}
            </button>
          </div>
        </Modal>
      )}
    </section>
  )
}
