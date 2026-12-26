import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createTranslator } from 'next-intl'
import { routing, supportedLocale } from './src/i18n/routing.ts'
import ru from './messages/ru.json' with { type: 'json' }
import en from './messages/en.json' with { type: 'json' }

function keys(messages) {
  return Object.entries(messages).flatMap(([namespace, values]) =>
    Object.keys(values).map(key => namespace + '.' + key)
  ).sort()
}

test('Russian and English cover the same UI', () => {
  assert.deepEqual(keys(ru), keys(en))
})

test('English URLs stay unprefixed regardless of browser language or old locale cookies', () => {
  assert.equal(routing.localePrefix, 'as-needed')
  assert.equal(routing.localeDetection, false)
  assert.equal(routing.localeCookie, false)
  for (const locale of [undefined, null, 'unknown', 'en']) assert.equal(supportedLocale(locale), 'en')
  assert.equal(supportedLocale('ru'), 'ru')
})

for (const [locale, messages] of Object.entries({ru, en})) {
  const t = createTranslator({ locale, messages, onError(error) { throw error } })
  test(locale + ' renders every UI string with match data', () => {
    for (const key of keys(messages)) {
      for (const count of [0, 1, 2, 5, 11, 21]) {
        const text = t(key, {count, number: count, wins: count, agent: 'Codex', ability: 'Crane', code: 'K7M4QX', to: 'H3', cell: 'F9', role: 'shield', human: 'Aldric', orc: 'Ragnar', moves: count, model: 'Opus 5.5'})
        assert.ok(text.length > 0, key)
        assert.doesNotMatch(text, /[{}]/)
      }
    }
    assert.equal(t('Arena.toMove', {agent: 'Codex'}), locale === 'ru' ? 'Ходит Codex' : 'Codex to move')
    assert.deepEqual([1, 2, 5, 11, 21].map(count => t('Log.viewers', {count})), locale === 'ru'
      ? ['1 зритель', '2 зрителя', '5 зрителей', '11 зрителей', '21 зритель']
      : ['1 viewer', '2 viewers', '5 viewers', '11 viewers', '21 viewers'])
  })
}
