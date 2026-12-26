'use client'
import { useState, type ReactNode } from 'react'
import { useTranslations } from 'next-intl'
import { Check, Dices } from 'lucide-react'
import { emblemKey, emblems, emblemUrl, heroAvatars, playerName, portraitUrl, type EmblemRace } from '../warriors'
import { Modal, type PlayerSummary } from './Header'
import { accountRequest } from './SignIn'

const sets = Object.keys(emblems) as EmblemRace[]

interface Props {
  player: PlayerSummary
  close: () => void
  saved: (profile: unknown) => void
}
// The name and picture of the player. Warriors have their own on their cards.
export function EditPlayer({ player, close, saved }: Props) {
  const t = useTranslations()
  const [name, setName] = useState(player.name)
  const [avatar, setAvatar] = useState(player.avatar)
  const [busy, wait] = useState(false)
  const [error, setError] = useState<'nameTaken' | 'failed'>()
  const chosen = playerName(name)
  const valid = !!chosen
  const dirty = chosen !== player.name || avatar !== player.avatar
  async function run(action: () => Promise<void>) {
    wait(true)
    setError(undefined)
    try {
      await action()
    } catch (e) {
      setError(e instanceof Error && e.message === '409' ? 'nameTaken' : 'failed')
    } finally {
      wait(false)
    }
  }
  const suggest = () => run(async () => setName((await accountRequest({ action: 'suggest' })).name))
  const save = () =>
    run(async () => {
      // An unchanged picture is not sent: it may be an old one that is no longer offered.
      const picture = avatar === player.avatar ? undefined : avatar
      const { profile } = await accountRequest({ action: 'player', name: chosen, avatar: picture })
      saved(profile)
      close()
    })
  const choice = (url: string, label: string) => (
    <button
      key={url}
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={avatar === url}
      onClick={() => setAvatar(url)}
      className="relative aspect-square rounded-full ring-1 ring-edge hover:ring-human aria-pressed:ring-2 aria-pressed:ring-gold"
    >
      <img src={url} alt="" loading="lazy" className="size-full rounded-full object-cover" />
      {avatar === url && (
        <span className="absolute bottom-0 right-0 size-5 grid place-items-center bg-gold text-black rounded-full">
          <Check size={14} strokeWidth={3} />
        </span>
      )}
    </button>
  )
  return (
    <Modal title={t('Account.edit')} close={close}>
      <form
        className="grid grid-cols-1 gap-5"
        onSubmit={(e) => {
          e.preventDefault()
          if (valid && dirty && !busy) void save()
        }}
      >
        <div className="grid gap-1.5">
          <label htmlFor="player-name" className="text-sm font-bold">
            {t('Account.name')}
          </label>
          <div className="row gap-2">
            <input
              id="player-name"
              value={name}
              maxLength={24}
              autoComplete="off"
              aria-invalid={!valid || error === 'nameTaken'}
              aria-describedby="player-name-hint"
              onChange={(e) => {
                setName(e.target.value)
                setError(undefined)
              }}
              className="flex-1 min-w-0 border bg-[#0c141e] rounded-lg border-edge px-3 h-11 aria-invalid:border-orc"
            />
            <button
              type="button"
              className="control h-11 px-3"
              disabled={busy}
              title={t('Account.random')}
              aria-label={t('Account.random')}
              onClick={suggest}
            >
              <Dices size={18} />
            </button>
          </div>
          <p
            id="player-name-hint"
            role={valid && error !== 'nameTaken' ? undefined : 'alert'}
            className={'text-xs ' + (valid && error !== 'nameTaken' ? 'text-muted' : 'text-orc')}
          >
            {t(
              !valid
                ? 'Account.nameInvalid'
                : error === 'nameTaken'
                  ? 'Account.nameTaken'
                  : 'Account.nameHint',
            )}
          </p>
        </div>
        <div className="grid gap-4">
          {sets.map((set) => (
            <AvatarSet key={set} title={t(`Arena.${set}`)}>
              {heroAvatars
                .filter((hero) => hero.race === set)
                .map((hero) => choice(portraitUrl(hero), t(`Arena.${hero.race}`) + ' ' + (hero.portrait + 1)))}
              {emblems[set].map((name) => choice(emblemUrl(set, name), t(('Avatars.' + emblemKey(set, name)) as Parameters<typeof t>[0])))}
            </AvatarSet>
          ))}
        </div>
        {error === 'failed' && (
          <p role="alert" className="text-orc text-sm">
            {t('Account.failed')}
          </p>
        )}
        <div className="sticky bottom-0 grid bg-panel border-t border-edge -mx-4 sm:-mx-6 -mb-4 sm:-mb-6 px-4 sm:px-6 py-4">
          <button className="control primary h-11" disabled={!valid || !dirty || busy}>
            {t('Profile.save')}
          </button>
        </div>
      </form>
    </Modal>
  )
}
function AvatarSet({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div role="group" aria-label={title}>
      <b className="text-sm">{title}</b>
      <div className="grid grid-cols-5 gap-2.5 mt-2">{children}</div>
    </div>
  )
}
