import { useFormatter, useTranslations } from 'next-intl'
import type { ReactNode } from 'react'

import { Card } from '@/components/ui'
import { HOEREN_MINUTES } from '../mock/rules'
import { EXAM_MINUTES } from '../writing/letter'
import { ExamPageFrame } from '../exam-page-frame'
import { DayPhrasesForm } from './day-phrases-form'
import type { DayPhrase } from './phrases-constants'
import { PrintButton } from './print-button'

/** The minutes of each part of the exam: those of the written exam as the mock exams take them, Sprechen in pairs about 16. */
const partMinutes = { hoeren: HOEREN_MINUTES, lesen: 45, schreiben: EXAM_MINUTES, sprechen: 16 } as const
const germanParts = { hoeren: 'Hören', lesen: 'Lesen', schreiben: 'Schreiben', sprechen: 'Sprechen' } as const

const bring = ['id', 'invitation', 'pens'] as const
const room = ['early', 'check', 'phone', 'aids', 'sheet', 'quiet'] as const
const allowed = ['notes', 'ask', 'repeat'] as const

/** The exam day (#161): what to bring, the order of the day, the rules in the room and the learner's own phrases. Printable. */
export function ExamDayContent({ examDate, phrases }: { examDate: null | string; phrases: { all: readonly DayPhrase[]; chosen: readonly DayPhrase[] } }) {
  const t = useTranslations('ExamArea.day')
  const format = useFormatter()
  const german = { de: (chunks: ReactNode) => <span lang="de">{chunks}</span> }
  return (
    <ExamPageFrame
      intro={
        <>
          <p>{t('intro')}</p>
          {examDate ? <p className="mt-2 font-semibold text-foreground">{t('yourDate', { date: format.dateTime(new Date(`${examDate}T00:00:00.000Z`), { dateStyle: 'long', timeZone: 'UTC' }) })}</p> : null}
          <PrintButton />
        </>
      }
      title={t('title')}
    >
      <Part id="bring" title={t('bringTitle')}>
        <ul className="list-disc space-y-2 pl-5">{bring.map((key) => <li key={key}>{t.rich(`bring.${key}`, german)}</li>)}</ul>
      </Part>
      <Part id="order" title={t('orderTitle')}>
        <p className="mb-3 leading-7">{t('orderIntro')}</p>
        <ol className="list-decimal space-y-2 pl-5">
          {(Object.keys(partMinutes) as (keyof typeof partMinutes)[]).map((part) => (
            <li key={part}>
              <span className="font-semibold" lang="de">{germanParts[part]}</span>: {t(`parts.${part}`, { minutes: partMinutes[part] })}
            </li>
          ))}
        </ol>
      </Part>
      <Part id="room" title={t('roomTitle')}>
        <ul className="list-disc space-y-2 pl-5">{room.map((key) => <li key={key}>{t.rich(`room.${key}`, german)}</li>)}</ul>
      </Part>
      <Part id="allowed" title={t('allowedTitle')}>
        <ul className="list-disc space-y-2 pl-5">{allowed.map((key) => <li key={key}>{t.rich(`allowed.${key}`, german)}</li>)}</ul>
      </Part>
      <Part id="phrases" title={t('phrasesTitle')}>
        {phrases.all.length === 0 ? (
          <p className="text-muted">{t('phrasesNone')}</p>
        ) : (
          <div className="space-y-3">
            <p className="text-sm text-muted">{t('phrasesIntro')}</p>
            {phrases.chosen.length === 0 ? (
              <p className="text-muted">{t('chosenNone')}</p>
            ) : (
              <ul className="divide-y divide-border">
                {phrases.chosen.map(({ english, german: text, id }) => (
                  <li className="py-2" key={id}>
                    <p className="text-lg font-semibold text-foreground" lang="de">{text}</p>
                    <p className="text-sm text-muted" lang="en">{english}</p>
                  </li>
                ))}
              </ul>
            )}
            <DayPhrasesForm all={phrases.all} chosen={phrases.chosen} />
          </div>
        )}
      </Part>
    </ExamPageFrame>
  )
}

function Part({ children, id, title }: { children: ReactNode; id: string; title: string }) {
  return (
    <Card aria-labelledby={`day-${id}`} className="break-inside-avoid p-4" role="region">
      <h2 className="mb-3 text-xl font-semibold text-foreground" id={`day-${id}`}>{title}</h2>
      {children}
    </Card>
  )
}
