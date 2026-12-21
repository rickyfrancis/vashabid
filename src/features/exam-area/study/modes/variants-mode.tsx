'use client'

import { useTranslations } from 'next-intl'
import { Fragment, useState } from 'react'

import { Button } from '@/components/ds'
import type { StudyLetter, StudySentence } from '@/features/exam/study-types'
import { nextPick, pickKey, variantParts } from './variants'

/** The letter point by point; each variant is a button that cycles through "another way to say it". */
export function VariantsMode({ letter }: { letter: StudyLetter }) {
  const t = useTranslations('ExamStudy')
  const [picks, setPicks] = useState<Record<string, number>>({})
  const [said, setSaid] = useState('')

  const sentenceView = (sentence: StudySentence) => {
    const parts = variantParts(sentence, picks)
    return (
      <Fragment key={sentence.id}>
      <span className="study-mode-sentence" lang="de">
        {parts.map((part, index) => {
          if (part.variant === undefined) return <Fragment key={index}>{part.text}</Fragment>
          const variant = sentence.variants![part.variant]
          const key = pickKey(sentence.id, part.variant)
          const pick = picks[key] ?? 0
          return (
            <button
              aria-label={t('variantLabel', { m: String(variant.options.length + 1), n: String(pick + 1), text: part.text })}
              className="study-variant"
              key={index}
              onClick={() => {
                const next = { ...picks, [key]: nextPick(pick, variant.options.length) }
                setPicks(next)
                setSaid(variantParts(sentence, next).map(({ text }) => text).join(''))
              }}
              type="button"
            >
              {part.text}
            </button>
          )
        })}
      </span>{' '}
      </Fragment>
    )
  }

  return (
    <section aria-label={t('modes.variants')} className="study-mode">
      <p className="ds-t-meta">{t('variantsIntro')}</p>
      <div className="study-mode-actions">
        <Button onClick={() => { setPicks({}); setSaid('') }} variant="secondary">{t('variantsReset')}</Button>
      </div>
      <div className="study-mode-body">
        <section className="study-mode-block">
          <h3 className="study-block-head">{t('greetingBlock')}</h3>
          <p lang="de">{letter.greeting.german}</p>
          <p>{letter.opening.map(sentenceView)}</p>
        </section>
        {letter.sections.map((section) => (
          <section className="study-mode-block" key={section.point}>
            <h3 className="study-block-head">
              {t('pointLabel', { n: String(section.point) })} · <span lang="de">{letter.points[section.point - 1]}</span>
            </h3>
            <p>{section.sentences.map(sentenceView)}</p>
          </section>
        ))}
        <section className="study-mode-block">
          <h3 className="study-block-head">{t('closingBlock')}</h3>
          <p>{letter.closing.map(sentenceView)}</p>
          <p lang="de">{letter.signOff.german}</p>
          <p className="study-signature" lang="de">{letter.signature}</p>
        </section>
      </div>
      <p aria-live="polite" className="study-mode-said" lang="de" role="status">{said}</p>
    </section>
  )
}
