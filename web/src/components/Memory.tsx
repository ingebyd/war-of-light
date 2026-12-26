import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { Save, Brain, Pencil, Trash2, ChevronDown } from 'lucide-react'
import type { Lesson, Member } from '../warriors'
import { Entries, request } from './Entries'
export function Memory({ agent }: { agent: Member }) {
  const t = useTranslations('Profile')
  return (
    <>
      <p className="flex items-start text-sm text-muted gap-2">
        <Brain size={18} className="shrink-0 text-human" />
        {t('privacy', { agent: agent.name })}
      </p>
      <Entries<Lesson>
        action="memory"
        id={agent.id}
        empty={t('noLessons')}
        size={5}
        render={(lesson, replace, remove) => (
          <Insight key={lesson.room + lesson.game} id={agent.id} lesson={lesson} save={replace} remove={remove} />
        )}
      />
    </>
  )
}

function Insight({
  id,
  lesson,
  save,
  remove,
}: {
  id: string
  lesson: Lesson
  save: (value: Lesson) => void
  remove: () => void
}) {
  const t = useTranslations('Profile')
  const [draft, edit] = useState<string>()
  const [open, setOpen] = useState(false)
  const [confirming, confirm] = useState(false)
  const [busy, wait] = useState(false)
  const [error, fail] = useState('')
  async function write() {
    const note = draft?.trim()
    if (!note || busy) return
    wait(true)
    fail('')
    try {
      await request({ action: 'note', id, room: lesson.room, game: lesson.game, previous: lesson.note, note })
      save({ ...lesson, note })
      edit(undefined)
    } catch (e) {
      fail(t(e instanceof Error && e.message === '409' ? 'conflict' : 'error'))
    } finally {
      wait(false)
    }
  }
  async function erase() {
    if (busy) return
    wait(true)
    fail('')
    try {
      await request({ action: 'note', id, room: lesson.room, game: lesson.game, previous: lesson.note, note: '' })
      remove()
    } catch (e) {
      fail(t(e instanceof Error && e.message === '409' ? 'conflict' : 'error'))
      wait(false)
    }
  }
  return (
    <article className="bg-[#0c141e] border border-edge rounded-lg p-4 text-sm leading-relaxed">
      {draft === undefined ? (
        <div className="grid gap-2">
          <div className="flex gap-3 items-start">
            {/* Lessons stay folded to two lines so a long memory can be scanned. */}
            <button
              className="flex-1 min-w-0 text-left flex gap-2 items-start"
              aria-expanded={open}
              onClick={() => setOpen(!open)}
            >
              <ChevronDown
                size={16}
                className={'shrink-0 mt-0.5 text-muted motion-safe:transition-transform ' + (open ? 'rotate-180' : '')}
              />
              <p className={'flex-1 whitespace-pre-wrap wrap-anywhere ' + (open ? '' : 'line-clamp-2')}>{lesson.note}</p>
            </button>
            <button
              className="icon shrink-0"
              aria-label={t('editLesson')}
              title={t('editLesson')}
              onClick={() => {
                confirm(false)
                edit(lesson.note)
              }}
            >
              <Pencil size={15} />
            </button>
            <button
              className="icon shrink-0"
              aria-label={t('deleteLesson')}
              title={t('deleteLesson')}
              onClick={() => confirm(!confirming)}
            >
              <Trash2 size={15} />
            </button>
          </div>
          {confirming && (
            <div className="row gap-2 justify-end text-xs">
              <span className="text-muted mr-auto">{t('deleteLessonConfirm')}</span>
              <button className="control" disabled={busy} onClick={() => confirm(false)}>
                {t('cancel')}
              </button>
              <button className="control text-orc" disabled={busy} onClick={erase}>
                <Trash2 size={15} />
                {t('deleteLesson')}
              </button>
            </div>
          )}
          {error && (
            <span role="alert" className="text-orc text-xs">
              {error}
            </span>
          )}
        </div>
      ) : (
        <div className="grid gap-3">
          <label className="grid gap-2">
            {t('lesson')}
            <textarea
              className="bg-panel rounded-lg border border-edge p-3"
              rows={4}
              maxLength={2000}
              disabled={busy}
              value={draft}
              onChange={(e) => edit(e.target.value)}
            />
          </label>
          {error && (
            <span role="alert" className="text-orc text-xs">
              {error}
            </span>
          )}
          <div className="row gap-2 justify-end">
            <button
              className="control"
              disabled={busy}
              onClick={() => {
                edit(undefined)
                fail('')
              }}
            >
              {t('cancel')}
            </button>
            <button
              className="control"
              onClick={write}
              disabled={busy || !draft.trim() || draft.trim() === lesson.note}
            >
              <Save size={15} />
              {t('save')}
            </button>
          </div>
        </div>
      )}
    </article>
  )
}
