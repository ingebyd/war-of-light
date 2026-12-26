import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { Check, Copy, Monitor, PlugZap, Unplug, Terminal } from 'lucide-react'
import type { Connection } from '../warriors'
import { Link } from '../i18n/navigation'
import { Modal } from './Header'
import { InstallCommand } from './SignIn'

export function Command({ value }: { value: string }) {
  const [copied, set] = useState(false)
  const t = useTranslations('Devices')
  return (
    <button
      className="row gap-2 border border-edge bg-[#0c141e] text-left rounded-lg p-3 hover:border-human"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value)
          set(true)
          setTimeout(() => set(false), 1800)
        } catch {
          window.prompt(t('copy'), value)
        }
      }}
    >
      <Terminal size={16} className="text-human shrink-0" />
      <code className="text-xs wrap-anywhere flex-1">{value}</code>
      {copied ? (
        <Check size={16} className="text-live shrink-0" />
      ) : (
        <Copy size={16} className="text-muted shrink-0" />
      )}
    </button>
  )
}
export function SetupAgent({ close }: { close: () => void }) {
  const t = useTranslations('Devices')
  return (
    <Modal title={t('add')} close={close}>
      <div className="grid grid-cols-1 gap-2">
        <b className="text-human text-sm">1. {t('setup')}</b>
        <p className="text-sm text-muted">{t('setupHint')}</p>
        <InstallCommand action="auth" />
      </div>
      <div className="grid grid-cols-1 gap-2">
        <b className="text-human text-sm">2. {t('auth')}</b>
        <p className="text-sm text-muted">{t('authHint')}</p>
        <Link href="/connect" className="text-human text-xs hover:underline">
          {t('manualCode')}
        </Link>
      </div>
      <p className="text-xs text-muted border-t border-edge pt-3">{t('after')}</p>
    </Modal>
  )
}
export function Connections({
  items,
  setup,
  forget,
  busy,
}: {
  items: Connection[]
  setup: () => void
  forget: (id: string) => void
  busy: boolean
}) {
  const t = useTranslations('Devices')
  const [selected, choose] = useState<Connection>()
  return (
    <aside className="bg-panel rounded-xl border border-edge shadow-lg grid grid-cols-1 gap-3 p-4">
      <h2 className="font-extrabold text-lg">{t('agents')}</h2>
      {items.length === 0 && <p className="text-sm text-muted leading-relaxed">{t('empty')}</p>}
      {items.map((item) => (
        <div key={item.id} className="row gap-3 rounded-lg border border-edge p-2.5 bg-[#0c141e]">
          <Monitor size={18} className="text-human shrink-0" />
          <div className="min-w-0 flex-1">
            <b className="block text-sm truncate">{item.client}</b>
            <p className="text-xs text-muted truncate" title={item.device}>
              {item.device} · {item.id.slice(0, 6)}
            </p>
          </div>
          <button
            className="icon hover:text-orc"
            aria-label={t('forget') + ' ' + item.client}
            disabled={busy}
            title={t('forget')}
            onClick={() => choose(item)}
          >
            <Unplug size={16} />
          </button>
        </div>
      ))}
      <button className={items.length ? 'control' : 'control primary'} onClick={setup} disabled={busy}>
        <PlugZap size={16} />
        {t('add')}
      </button>
      {selected && (
        <Modal title={t('forget')} close={() => choose(undefined)}>
          <p className="text-sm text-muted wrap-anywhere">
            {t('forgetHint', { agent: selected.client + ' · ' + selected.device })}
          </p>
          <div className="row justify-end gap-2">
            <button className="control" onClick={() => choose(undefined)}>
              {t('cancel')}
            </button>
            <button
              className="control text-orc"
              disabled={busy}
              onClick={() => {
                forget(selected.id)
                choose(undefined)
              }}
            >
              {t('forget')}
            </button>
          </div>
        </Modal>
      )}
    </aside>
  )
}
