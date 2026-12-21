'use client'

import { useTranslations } from 'next-intl'
import { useState } from 'react'

import { Button, Checkbox, Field } from '@/components/ds'
import type { StudyLetter } from '@/features/exam/study-types'
import { Link } from '@/features/i18n/navigation'
import { countWords, MAX_TEXT_LENGTH } from '../../writing/letter'
import { clearDraft, keepDraft, readDraft, type Draft } from './draft'

/** The letter point by point, as plain sentences, for the comparison. */
function ModelLetter({ letter }: { letter: StudyLetter }) {
  const t = useTranslations('ExamStudy')
  const join = (sentences: { german: string }[]) => sentences.map(({ german }) => german).join(' ')
  return (
    <section aria-label={t('writeModel')} className="study-mode-block">
      <h3 className="study-block-head">{t('greetingBlock')}</h3>
      <p lang="de">{letter.greeting.german} {join(letter.opening)}</p>
      {letter.sections.map((section) => (
        <div key={section.point}>
          <h3 className="study-block-head">{t('pointLabel', { n: String(section.point) })} · <span lang="de">{letter.points[section.point - 1]}</span></h3>
          <p lang="de">{join(section.sentences)}</p>
        </div>
      ))}
      <h3 className="study-block-head">{t('closingBlock')}</h3>
      <p lang="de">{join(letter.closing)} {letter.signOff.german}</p>
      <p className="study-signature" lang="de">{letter.signature}</p>
    </section>
  )
}

/** Write the letter from memory: a checklist, a word count and a text box; the draft stays on the device. Never sent, never graded. */
export function WriteMode({ letter }: { letter: StudyLetter }) {
  const t = useTranslations('ExamStudy')
  // The mode mounts after the page, in the browser, so the device can be read at once.
  const [draft, setDraft] = useState<Draft>(() => readDraft(letter.key))
  const [comparing, setComparing] = useState(false)
  const [said, setSaid] = useState('')

  const change = (next: Draft) => {
    setDraft(next)
    setSaid('')
    keepDraft(letter.key, next)
  }
  const words = countWords(draft.text)

  return (
    <section aria-label={t('modes.write')} className="study-mode">
      <p className="ds-t-meta">{t('writeIntro')}</p>
      <div aria-label={t('writeChecklist')} className="study-write-checklist" role="group">
        {letter.points.map((point, index) => (
          <Checkbox
            checked={draft.ticks[index]}
            key={point}
            label={<span lang="de">{point}</span>}
            onChange={() => change({ ...draft, ticks: draft.ticks.map((tick, at) => (at === index ? !tick : tick)) })}
          />
        ))}
      </div>
      <Field
        hint={t('writeKept')}
        kind="textarea"
        label={t('writeLabel')}
        lang="de"
        maxLength={MAX_TEXT_LENGTH}
        name="study-draft"
        onChange={(event) => change({ ...draft, text: event.target.value })}
        value={draft.text}
      />
      <p className="study-write-count">{t('writeWords', { count: words })}</p>
      <div className="study-mode-actions">
        <Button
          aria-expanded={comparing}
          disabled={draft.text.trim() === ''}
          onClick={() => setComparing((now) => !now)}
          variant="secondary"
        >
          {comparing ? t('writeCompareHide') : t('writeCompare')}
        </Button>
        <Button
          onClick={() => {
            clearDraft(letter.key)
            setDraft({ text: '', ticks: [false, false, false, false] })
            setComparing(false)
            setSaid(t('writeCleared'))
          }}
          variant="quiet"
        >
          {t('writeClear')}
        </Button>
      </div>
      <p aria-live="polite" className="study-mode-said" role="status">{said}</p>
      {draft.text.trim() === '' ? <p className="ds-t-meta">{t('writeCompareEmpty')}</p> : null}
      {comparing ? (
        <div aria-label={t('writeCompare')} className="study-write-compare" role="group">
          <section aria-label={t('writeYours')} className="study-mode-block">
            <h3 className="study-block-head">{t('writeYours')}</h3>
            <p className="study-write-yours" lang="de">{draft.text}</p>
          </section>
          <ModelLetter letter={letter} />
        </div>
      ) : null}
      <p className="ds-t-meta">
        {t('writeGrade')} <Link href="/exam/practise">{t('writeGradeLink')}</Link>
      </p>
    </section>
  )
}
