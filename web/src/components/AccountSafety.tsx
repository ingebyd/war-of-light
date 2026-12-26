'use client'
import { useState } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { KeyRound, ShieldCheck, TriangleAlert } from 'lucide-react'
import { Command } from './Connections'
import { Modal } from './Header'
import { accountRequest } from './SignIn'

interface Props {
  google: boolean
  recovery: boolean
  ready: boolean
  busy: boolean
  refresh: (profile: unknown) => void
}
// Ways back into the account after losing the computer.
export function AccountSafety({ google, recovery, ready, busy, refresh }: Props) {
  const t = useTranslations('Account')
  const locale = useLocale()
  const [key, setKey] = useState('')
  const [replacing, confirm] = useState(false)
  const [failed, setFailed] = useState(false)
  const auth = new URLSearchParams(location.search).get('auth')
  async function issueKey() {
    setFailed(false)
    confirm(false)
    try {
      const data = await accountRequest({ action: 'recovery' })
      if (data.recovery) setKey(data.recovery)
      refresh(data.profile)
    } catch {
      setFailed(true)
    }
  }
  return (
    <section className="bg-panel border border-edge rounded-xl p-4 mb-5 flex flex-wrap items-center gap-3">
      <p className="row gap-2 text-sm flex-1 basis-60 leading-relaxed">
        {google || recovery ? (
          <ShieldCheck size={18} className="text-live shrink-0" />
        ) : (
          <TriangleAlert size={18} className="text-gold shrink-0" />
        )}
        {t(google ? 'google' : recovery ? 'recovery' : 'unsafe')}
      </p>
      <button className="control" disabled={busy} onClick={() => (recovery ? confirm(true) : issueKey())}>
        <KeyRound size={16} />
        {t('getKey')}
      </button>
      {!google && ready && (
        <form method="post" action={'/api/auth/google?link=1&locale=' + locale}>
          <button className="control">{t('link')}</button>
        </form>
      )}
      {(failed || auth === 'taken' || auth === 'error') && (
        <p role="alert" className="text-orc text-sm basis-full">
          {t(failed || auth !== 'taken' ? 'failed' : 'taken')}
        </p>
      )}
      {replacing && (
        <Modal title={t('getKey')} close={() => confirm(false)}>
          <p className="text-sm text-muted">{t('replace')}</p>
          <button className="control primary" onClick={issueKey}>
            {t('newKey')}
          </button>
        </Modal>
      )}
      {key && (
        <Modal title={t('getKey')} close={() => setKey('')}>
          <p className="text-sm text-muted leading-relaxed">{t('keyHint')}</p>
          <Command value={key} />
        </Modal>
      )}
    </section>
  )
}
