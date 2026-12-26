'use client'
import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { KeyRound } from 'lucide-react'
import { GoogleSignIn } from './Profile'
import { Command } from './Connections'
import { useOrigin } from './Origin'
import { setupCommand } from '../pairing'

export async function accountRequest(data: object) {
  const res = await fetch('/api/account', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  })
  if (!res.ok) throw Error(String(res.status))
  return res.json()
}
export function InstallCommand({ flags = '', action }: { flags?: string; action?: 'setup' | 'auth' }) {
  return <Command value={setupCommand(useOrigin(), action) + flags} />
}
export function useEntry(done: () => void) {
  const t = useTranslations('SignIn')
  const [busy, wait] = useState(false)
  const [error, setError] = useState<'limit' | 'badKey' | 'failed'>()
  async function enter(data: object) {
    wait(true)
    setError(undefined)
    try {
      await accountRequest(data)
      done()
    } catch (e) {
      const status = e instanceof Error ? e.message : ''
      setError(status === '429' ? 'limit' : 'key' in data && /^40[03]$/.test(status) ? 'badKey' : 'failed')
    } finally {
      wait(false)
    }
  }
  const alert = error && (
    <p role="alert" className="text-orc text-sm">
      {t(error)}
    </p>
  )
  return { busy, enter, alert }
}
type Entry = ReturnType<typeof useEntry>

function RecoveryForm({ busy, enter }: Entry) {
  const t = useTranslations('SignIn')
  const [key, setKey] = useState('')
  return (
    <form
      className="row gap-2"
      onSubmit={(e) => {
        e.preventDefault()
        void enter({ action: 'enter', key: key.trim() })
      }}
    >
      <input
        type="password"
        autoComplete="off"
        aria-label={t('key')}
        placeholder={t('key')}
        className="min-w-0 flex-1 bg-[#0b141e] border border-edge rounded-lg px-3 h-11"
        value={key}
        onChange={(e) => setKey(e.target.value)}
      />
      <button className="control h-11" disabled={busy || !key.trim()}>
        <KeyRound size={16} />
        {t('enter')}
      </button>
    </form>
  )
}
// Approving a device code needs an account. A commander can wait.
export function SignIn({ ready, code, done }: { ready: boolean; code: string; done: () => void }) {
  const t = useTranslations('SignIn')
  const entry = useEntry(done)
  return (
    <div className="grid grid-cols-1 gap-5">
      <p className="text-sm text-muted leading-relaxed">{t('siteHint')}</p>
      <button
        className="control primary h-11"
        disabled={entry.busy}
        onClick={() => entry.enter({ action: 'signup' })}
      >
        {t('signup')}
      </button>
      <GoogleSignIn ready={ready} code={code} />
      <details className="text-sm border-t border-edge pt-4">
        <summary className="text-muted hover:text-ink cursor-pointer">{t('return')}</summary>
        <p className="text-muted my-3 leading-relaxed">{t('returnHint')}</p>
        <RecoveryForm {...entry} />
      </details>
      {entry.alert}
    </div>
  )
}
