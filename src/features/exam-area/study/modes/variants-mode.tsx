'use client'

import { useLocale, useTranslations } from 'next-intl'
import { Fragment, useState } from 'react'

import { Button } from '@/components/ds'
import type { StudyLetter, StudySentence } from '@/features/exam/study-types'
import { InlineButton } from '../inline-button'
import { closingSection, openingSection, pointSection } from '../sections'
import { nextPick, pickKey, variantParts } from './variants'

/** The letter point by point; each variant is a button that cycles through "another way to say it". */
export function VariantsMode({ letter }: { letter: StudyLetter }) {
  const t = useTranslations('ExamStudy')
  const locale = useLocale()
  const [picks, setPicks] = useState<Record<string, number>>({})
  const [said, setSaid] = useState<null | { lang: string; text: string }>(null)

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
              <InlineButton
                className="study-variant"
                key={index}
                onPress={() => {
                  const next = { ...picks, [key]: nextPick(pick, variant.options.length) }
                  setPicks(next)
                  setSaid({ lang: 'de', text: variantParts(sentence, next).map(({ text }) => text).join('') })
                }}
              >
                <span lang="de">{part.text}</span>
                {/* What the button does is in the language of the interface, so a screen reader does not say it in German. */}
                <span className="ds-sr-only" lang={locale}>, {t('variantHint', { m: String(variant.options.length + 1), n: String(pick + 1) })}</span>
              </InlineButton>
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
        <Button onClick={() => { setPicks({}); setSaid({ lang: locale, text: t('variantsWasReset') }) }} variant="secondary">{t('variantsReset')}</Button>
      </div>
      <div className="study-mode-body">
        <section className="study-mode-block" data-section={openingSection}>
          <h3 className="study-mode-head"><span className="study-point-chip">{t('greetingBlock')}</span></h3>
          <p>{sentenceView(letter.greeting)}</p>
          <p>{letter.opening.map(sentenceView)}</p>
        </section>
        {letter.sections.map((section) => (
          <section className="study-mode-block" data-section={pointSection(section.point)} key={section.point}>
            <h3 className="study-mode-head">
              <span className="study-point-chip">{t('pointLabel', { n: String(section.point) })}</span> · <span lang="de">{letter.points[section.point - 1]}</span>
            </h3>
            <p>{section.sentences.map(sentenceView)}</p>
          </section>
        ))}
        <section className="study-mode-block" data-section={closingSection}>
          <h3 className="study-mode-head"><span className="study-point-chip">{t('closingBlock')}</span></h3>
          <p>{letter.closing.map(sentenceView)}</p>
          <p>{sentenceView(letter.signOff)}</p>
          <p className="study-mode-signature" lang="de">{letter.signature}</p>
        </section>
      </div>
      <p aria-live="polite" className="study-mode-said" role="status">{said ? <span lang={said.lang}>{said.text}</span> : null}</p>
    </section>
  )
}
