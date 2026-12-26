'use client'
import { useEffect, useState } from 'react'
import { useTranslations } from 'next-intl'
import { ArrowLeft, Check, Monitor, ShieldCheck } from 'lucide-react'
import { Link } from '../i18n/navigation'
import { SignIn } from './SignIn'

type RequestInfo = { client: string; device: string; expires: number }
function format(value: string) {
  return value
    .toUpperCase()
    .replace(/[^A-Z2-9]/g, '')
    .slice(0, 8)
    .replace(/^(.{4})(.+)$/, '$1-$2')
}
async function device(action: string, code: string, signal?: AbortSignal) {
  const result = await fetch('/api/device', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, code }),
    signal,
  })
  if (!result.ok) throw Error(String(result.status))
  return result.json() as Promise<RequestInfo>
}

export function DeviceApproval({ initial }: { initial: string }) {
  const t = useTranslations('Devices')
  const [code, setCode] = useState(format(initial))
  const [attempt, retry] = useState(0)
  const [user, setUser] = useState<{ profile: { name: string } | null; googleReady: boolean }>()
  const [info, setInfo] = useState<RequestInfo>()
  const [error, setError] = useState('')
  const [done, setDone] = useState<'approved' | 'denied'>()
  const [busy, wait] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    fetch('/api/account', { cache: 'no-store', signal: controller.signal })
      .then((r) => {
        if (!r.ok) throw Error()
        return r.json()
      })
      .then((data) => {
        if (!controller.signal.aborted) setUser(data)
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(t('failed'))
      })
    return () => controller.abort()
  }, [t, attempt])
  useEffect(() => {
    if (!user?.profile || code.length !== 9 || done) return
    const controller = new AbortController()
    device('inspect', code, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setInfo(data)
      })
      .catch((e) => {
        if (!controller.signal.aborted)
          setError(t(e instanceof Error && e.message === '410' ? 'expired' : 'failed'))
      })
    return () => controller.abort()
  }, [user, code, done, t])
  async function respond(action: 'approve' | 'deny') {
    wait(true)
    try {
      await device(action, code)
      setDone(action === 'approve' ? 'approved' : 'denied')
      setError('')
    } catch (e) {
      setInfo(undefined)
      setError(t(e instanceof Error && e.message === '410' ? 'expired' : 'failed'))
    } finally {
      wait(false)
    }
  }
  return (
    <main className="mountains min-h-dvh grid place-items-center p-4">
      <section className="bg-panel rounded-2xl shadow-2xl border border-edge w-full max-w-[500px] overflow-hidden">
        <header className="row gap-4 bg-linear-to-r from-[#173046] to-[#101822] border-b border-edge p-6 sm:p-8">
          <span className="grid place-items-center rounded-xl border border-human/40 bg-human/10 text-human size-12 shrink-0">
            {done === 'approved' ? <Check /> : <ShieldCheck />}
          </span>
          <div className="min-w-0">
            <div className="cap text-gold">War of Light　/　MCP</div>
            <h1 className="text-2xl font-extrabold mt-1">{t(done ?? 'title')}</h1>
            {user?.profile && <p className="text-muted truncate text-sm mt-1">{user.profile.name}</p>}
          </div>
        </header>
        <div className="grid grid-cols-1 p-6 sm:p-8 gap-5">
          {done ? (
            <p className="text-muted">{t(done === 'approved' ? 'next' : 'rejected')}</p>
          ) : !user ? (
            !error && t('loading')
          ) : !user.profile ? (
            <SignIn ready={user.googleReady} code={code} done={() => retry((n) => n + 1)} />
          ) : (
            <>
              <label className="grid gap-2 font-semibold text-sm">
                {t('code')}
                <input
                  className="font-mono bg-[#0b141e] text-center border border-edge rounded-lg py-3 text-2xl tracking-[0.15em] text-gold w-full"
                  placeholder="XXXX-XXXX"
                  autoComplete="off"
                  spellCheck={false}
                  disabled={busy}
                  value={code}
                  onChange={(e) => {
                    setInfo(undefined)
                    setError('')
                    setCode(format(e.target.value))
                  }}
                />
              </label>
              {info ? (
                <>
                  <div className="row gap-3">
                    <Monitor className="text-human shrink-0" size={20} />
                    <b className="wrap-anywhere">
                      {info.client} · {info.device}
                    </b>
                  </div>
                  <p className="text-sm text-muted leading-relaxed">{t('verify')}</p>
                  <div className="grid grid-cols-[auto_1fr] gap-2">
                    <button className="control" disabled={busy} onClick={() => respond('deny')}>
                      {t('deny')}
                    </button>
                    <button className="control primary" disabled={busy} onClick={() => respond('approve')}>
                      {t('approve')}
                    </button>
                  </div>
                </>
              ) : (
                !error && <p className="text-sm text-muted">{code.length === 9 ? t('loading') : t('type')}</p>
              )}
            </>
          )}
          {error && (
            <p role="alert" className="text-orc">
              {error}
            </p>
          )}
          <Link
            href="/profile"
            className={
              done ? 'control primary' : 'row gap-2 justify-center text-muted hover:text-ink text-sm'
            }
          >
            <ArrowLeft size={15} />
            {t('profile')}
          </Link>
        </div>
      </section>
    </main>
  )
}
