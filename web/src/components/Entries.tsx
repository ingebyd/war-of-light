import { useState, useEffect } from 'react'
import { useTranslations } from 'next-intl'
import { pageList } from '../paging'
export async function request<T>(data: object, signal?: AbortSignal): Promise<T> {
  const result = await fetch('/api/account', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
    signal,
  })
  if (!result.ok) throw Error(String(result.status))
  return result.json()
}

export function Entries<T>({
  action,
  id,
  empty,
  render,
  size = 20,
}: {
  action: 'history' | 'memory'
  id?: string
  empty: React.ReactNode
  render: (entry: T, replace: (value: T) => void, remove: () => void) => React.ReactNode
  size?: number
}) {
  const t = useTranslations('Profile')
  const [list, load] = useState<T[]>([])
  const [total, count] = useState(0)
  const [page, go] = useState(0)
  // A removed entry pulls the next one up, so the page loads again.
  const [version, refresh] = useState(0)
  const [failed, fail] = useState(false)
  const [loading, setLoading] = useState(true)
  const pages = Math.max(1, Math.ceil(total / size))
  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    fail(false)
    request<{ rows: T[]; total: number }>({ action, id, offset: page * size, size }, controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return
        // The last entry of the last page is gone: step back to the page that still has entries.
        if (!data.rows.length && page > 0) return go(Math.max(0, Math.ceil(data.total / size) - 1))
        load(data.rows)
        count(data.total)
      })
      .catch(() => {
        if (!controller.signal.aborted) fail(true)
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [action, id, page, size, version])
  return (
    <>
      {failed ? (
        <span role="alert" className="text-orc">
          {t('error')}
        </span>
      ) : loading && !list.length ? (
        <span>{t('fetching')}</span>
      ) : !list.length ? (
        <div className="text-muted py-8 text-center">{empty}</div>
      ) : (
        list.map((entry) =>
          render(
            entry,
            (updated) => load((rows) => rows.map((row) => (row === entry ? updated : row))),
            () => refresh((n) => n + 1),
          ),
        )
      )}
      {pages > 1 && (
        <nav className="row justify-center gap-1 sm:gap-1.5 flex-wrap" aria-label={t('pages')}>
          <button
            className="control size-8 sm:size-10 px-0"
            aria-label={t('previousPage')}
            disabled={!page || loading}
            onClick={() => go(page - 1)}
          >
            ‹
          </button>
          {pageList(page, pages).map((item, i) =>
            item === 'gap' ? (
              <span key={'gap' + i} className="w-4 sm:w-6 text-center text-muted" aria-hidden="true">
                …
              </span>
            ) : (
              <button
                key={item}
                className="control size-8 sm:size-10 px-0 text-sm sm:text-base aria-[current=page]:border-human aria-[current=page]:text-human aria-[current=page]:bg-human/10"
                aria-current={item === page ? 'page' : undefined}
                aria-label={t('page', { number: item + 1 })}
                disabled={loading}
                onClick={() => go(item)}
              >
                {item + 1}
              </button>
            ),
          )}
          <button
            className="control size-8 sm:size-10 px-0"
            aria-label={t('nextPage')}
            disabled={page >= pages - 1 || loading}
            onClick={() => go(page + 1)}
          >
            ›
          </button>
        </nav>
      )}
    </>
  )
}
