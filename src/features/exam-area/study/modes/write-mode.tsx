'use client'

import { useTranslations } from 'next-intl'
import { useRef, useState } from 'react'

import { Button, Checkbox, Field, Notice } from '@/components/ds'
import type { StudyLetter } from '@/features/exam/study-types'
import { Link } from '@/features/i18n/navigation'
import { countWords, MAX_TEXT_LENGTH } from '../../writing/letter'
import { LetterCheck } from '../check/letter-check'
import { closingSection, openingSection, pointSection } from '../sections'
import { emptyDraft, withAside, withEarlier, type Draft } from './draft'
import type { DraftStore } from './use-draft'
import { examPath } from '@/features/exams/paths'

/** The letter point by point, as plain sentences, for the comparison. */
function ModelLetter({ letter }: { letter: StudyLetter }) {
  const t = useTranslations('ExamStudy')
  const join = (sentences: { german: string }[]) => sentences.map(({ german }) => german).join(' ')
  return (
    <section aria-label={t('writeModel')} className="study-mode-block">
      <div className="study-mode-part" data-section={openingSection}>
        <h3 className="study-mode-head"><span className="study-point-chip">{t('greetingBlock')}</span></h3>
        <p lang="de">{letter.greeting.german} {join(letter.opening)}</p>
      </div>
      {letter.sections.map((section) => (
        <div className="study-mode-part" data-section={pointSection(section.point)} key={section.point}>
          <h3 className="study-mode-head"><span className="study-point-chip">{t('pointLabel', { n: String(section.point) })}</span> · <span lang="de">{letter.points[section.point - 1]}</span></h3>
          <p lang="de">{join(section.sentences)}</p>
        </div>
      ))}
      <div className="study-mode-part" data-section={closingSection}>
        <h3 className="study-mode-head"><span className="study-point-chip">{t('closingBlock')}</span></h3>
        <p lang="de">{join(letter.closing)} {letter.signOff.german}</p>
        <p className="study-mode-signature" lang="de">{letter.signature}</p>
      </div>
    </section>
  )
}

const plain = (text: string) => text.replace(/\s+/g, ' ').trim()

/** Write the letter from memory: a checklist, a word count and a text box; the draft stays on the device. Only a letter that the learner has checked by AI (#264) is sent. */
export function WriteMode({ account, drafts, letter }: { account: number | string; drafts: DraftStore; letter: StudyLetter }) {
  const t = useTranslations('ExamStudy')
  const { change: setDraft, clear, draft, kept } = drafts
  const [comparing, setComparing] = useState(false)
  const [undo, setUndo] = useState<Draft | null>(null)
  const [said, setSaid] = useState('')

  const root = useRef<HTMLElement>(null)

  /** Every edit ends the offer to undo a clearing, and an emptied box ends the comparison. */
  const change = (next: Draft) => {
    setUndo(null)
    setSaid('')
    if (next.text.trim() === '') setComparing(false)
    setDraft(next)
  }
  const words = countWords(draft.text)
  const empty = draft.text.trim() === ''
  // Emptying the box ends the comparison: there is nothing of hers to compare.
  const showing = comparing && !empty
  const box = () => root.current?.querySelector('textarea')
  /** Empties the box, and offers what was in it back. */
  const empties = () => {
    // Texts that were set aside go too.
    const isNothing = empty && !draft.earlier
    if (!isNothing) setUndo(draft)
    clear()
    setComparing(false)
    setSaid(isNothing ? t('writeCleared') : t('writeClearedUndo'))
  }
  /** An empty box for the next version. A text that was not checked is set aside: only this device has it. */
  const beginsAnew = (checked: string) => {
    const isUnchecked = plain(draft.text) !== plain(checked)
    if (!empty) setUndo(isUnchecked ? null : draft)
    setDraft(isUnchecked ? withAside(draft, emptyDraft()) : { ...emptyDraft(), ...(draft.earlier && { earlier: draft.earlier }) })
    setComparing(false)
    setSaid(empty || isUnchecked ? t('writeCleared') : t('writeClearedUndo'))
  }

  return (
    <section aria-label={t('modes.write')} className="study-mode" ref={root}>
      <p className="ds-t-meta">{t('writeIntro')}</p>
      <div aria-label={t('writeChecklist')} className="study-write-checklist" role="group">
        {letter.points.map((point, index) => (
          <Checkbox
            checked={draft.ticks[index]}
            key={point}
            label={
              <span className="study-check-point" data-section={pointSection((index + 1) as 1 | 2 | 3 | 4)}>
                <span aria-hidden="true" className="study-mark">{index + 1}</span>
                <span lang="de">{point}</span>
              </span>
            }
            onChange={() => change({ ...draft, ticks: draft.ticks.map((tick, at) => (at === index ? !tick : tick)) })}
          />
        ))}
      </div>
      <Field
        autoCapitalize="sentences"
        autoCorrect="off"
        hint={kept ? t('writeKept') : undefined}
        kind="textarea"
        label={t('writeLabel')}
        lang="de"
        maxLength={MAX_TEXT_LENGTH}
        name="study-draft"
        onChange={(event) => change({ ...draft, text: event.target.value })}
        spellCheck={false}
        value={draft.text}
      />
      {kept ? null : <Notice live tone="warning">{t('writeNotKept')}</Notice>}
      <p className="study-write-count">{t('writeWords', { count: words })}</p>
      <div className="study-mode-actions">
        <Button aria-expanded={showing} disabled={empty} onClick={() => setComparing((now) => !now)} variant="secondary">
          {showing ? t('writeCompareHide') : t('writeCompare')}
        </Button>
        <Button
          onClick={empties}
          variant="quiet"
        >
          {t('writeClear')}
        </Button>
      </div>
      <p aria-live="polite" className="study-mode-said" role="status">{said}</p>
      {undo ? (
        <Notice live={false} tone="info">
          <Button
            onClick={() => {
              setDraft(undo)
              setUndo(null)
              setSaid(t('writeRestored'))
              // The Undo button goes away: the focus goes to the text that came back.
              box()?.focus()
            }}
            variant="secondary"
          >{t('writeUndo')}</Button>
        </Notice>
      ) : null}
      {draft.earlier ? (
        <Notice live={false} tone="info">
          <Button
            onClick={() => {
              change(withEarlier(draft))
              setSaid(t('writeRestored'))
              box()?.focus()
            }}
            variant="secondary"
          >{t('check.write.earlier')}</Button>
        </Notice>
      ) : null}
      {empty ? <p className="ds-t-meta">{t('writeCompareEmpty')}</p> : null}
      {showing ? (
        <div aria-label={t('writeCompare')} className="study-write-compare" role="group">
          <section aria-label={t('writeYours')} className="study-mode-block">
            <h3 className="study-mode-head">{t('writeYours')}</h3>
            <p className="study-write-yours" lang="de">{draft.text}</p>
          </section>
          <ModelLetter letter={letter} />
        </div>
      ) : null}
      <LetterCheck
        account={Number(account)}
        letterKey={letter.key}
        onAnew={(checked) => {
          beginsAnew(checked)
          box()?.focus()
        }}
        onEdit={(checked) => {
          // On another device, or after a clearing, the box has nothing to improve.
          // What was cleared before can still be undone.
          if (empty) setDraft({ ...draft, text: checked })
          box()?.focus()
        }}
        text={draft.text}
      />
      <p className="ds-t-meta">
        {t('writeGrade')} <Link href={examPath('dtz-b1', 'practise')}>{t('writeGradeLink')}</Link>
      </p>
    </section>
  )
}
