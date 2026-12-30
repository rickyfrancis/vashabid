'use client'

import { useFormatter, useTranslations } from 'next-intl'
import { useEffect, useId, useState, useSyncExternalStore, type ReactNode } from 'react'

import { Button, Card } from '@/components/ui'
import { SITE_TIME_ZONE } from '../days'
import { countWords, isSameLetter, type Letter } from './letter'
import { KEPT_DAYS, letterBackup, type FoundLetter } from './letter-backup'
import type { KeeperState, OfferedText as Offered } from './letter-keeper'
import { PartHeading } from './part-heading'
import type { WritingView } from './types'

/** Copies a text. A browser gives the clipboard to pages with HTTPS only, so there is the old way too. */
async function copy(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    const area = Object.assign(document.createElement('textarea'), { value: text })
    document.body.append(area)
    area.select()
    const hasWorked = document.execCommand?.('copy') ?? false
    area.remove()
    return hasWorked
  }
}

function CopyButton({ text }: { text: string }) {
  const t = useTranslations('ExamWriting.texts')
  const [said, setSaid] = useState<'copied' | 'copyFailed' | null>(null)
  return (
    <>
      <Button onClick={async () => setSaid((await copy(text)) ? 'copied' : 'copyFailed')} size="sm" variant="secondary">{t('copy')}</Button>
      <span className="text-sm text-muted" role="status">{said ? t(said) : null}</span>
    </>
  )
}

/** A letter to read and to copy from, with its notes if it has any. */
export function ReadableLetter({ letter: { plan, text } }: { letter: Letter }) {
  const t = useTranslations('ExamWriting.texts')
  const notes = [plan.greeting, ...plan.points, plan.closing].filter((note) => note.trim() !== '')
  return (
    <div className="space-y-3">
      <p className="whitespace-pre-line break-words text-lg leading-8" lang={text ? 'de' : undefined}>{text || t('empty')}</p>
      {notes.length > 0 ? (
        <div>
          <p className="text-sm font-semibold text-muted">{t('notes')}</p>
          <ul className="list-disc break-words pl-5" lang="de">{notes.map((note, index) => <li key={index}>{note}</li>)}</ul>
        </div>
      ) : null}
      {text ? <div className="flex flex-wrap items-center gap-3"><CopyButton text={text} /></div> : null}
    </div>
  )
}

function TextTime({ at, letter }: { at: number; letter: Letter }) {
  const t = useTranslations('ExamWriting.texts')
  const time = useFormatter().dateTime(new Date(at), { dateStyle: 'medium', timeStyle: 'short', timeZone: SITE_TIME_ZONE })
  return <p className="text-sm text-muted">{t('about', { count: countWords(letter.text), time })}</p>
}

function TextCard({ at, children, letter, title }: { at: number; children: ReactNode; letter: Letter; title: string }) {
  const titleId = useId()
  return (
    <Card aria-labelledby={titleId} className="space-y-3 p-4" role="region">
      <h3 className="text-lg font-semibold text-foreground" id={titleId}>{title}</h3>
      <TextTime at={at} letter={letter} />
      {children}
      <ReadableLetter letter={letter} />
    </Card>
  )
}

const onConnection = (change: () => void) => {
  window.addEventListener('online', change)
  window.addEventListener('offline', change)
  return () => {
    window.removeEventListener('online', change)
    window.removeEventListener('offline', change)
  }
}

/** Whether the browser knows of no connection: then what is chosen is saved later. */
function useIsOffline(): boolean {
  return useSyncExternalStore(onConnection, () => !navigator.onLine, () => false)
}

/** What the text on the page is called beside another one. */
const titleOf = { here: 'mine', kept: 'keptMine', saved: 'savedMine' } as const

/** The letter was changed in two places: the learner reads both texts before one of them goes. */
export function TwoTexts({ choose, state: { at, letter, origin, other } }: { choose: (which: 'mine' | 'other') => void; state: KeeperState }) {
  const t = useTranslations('ExamWriting.texts')
  // Only this text still has to arrive: the other one is saved.
  const choice = t(useIsOffline() ? 'chooseOffline' : 'choose')
  if (!other) return null
  return (
    <section className="space-y-4">
      <PartHeading arrives>{t('title')}</PartHeading>
      <p className="leading-7">{t('intro')}</p>
      <TextCard at={at} letter={letter} title={t(titleOf[origin])}>
        <Button onClick={() => choose('mine')}>{choice}</Button>
      </TextCard>
      <TextCard at={other.at} letter={other.letter} title={t('server')}>
        <Button onClick={() => choose('other')}>{t('choose')}</Button>
      </TextCard>
    </section>
  )
}

/** What another page left in this browser, beside the editor: it doesn't take the place of the text on the page. */
export function OfferedText({ offered, onForget, onTake }: { offered: Offered; onForget: () => void; onTake: () => void }) {
  const t = useTranslations('ExamWriting.texts')
  return (
    <TextCard at={offered.at} letter={offered.letter} title={t('offered')}>
      <p className="leading-7 text-muted">{t('offeredIntro')}</p>
      <div className="flex flex-wrap gap-3">
        <Button onClick={onTake} size="sm">{t('choose')}</Button>
        <Button onClick={onForget} size="sm" variant="secondary">{t('forget')}</Button>
      </div>
    </TextCard>
  )
}

/** The text that was not chosen. */
export function NotChosen({ letter, onForget }: { letter: Letter; onForget: () => void }) {
  const t = useTranslations('ExamWriting.texts')
  const titleId = useId()
  return (
    <Card aria-labelledby={titleId} className="space-y-3 p-4" role="region">
      <h2 className="text-lg font-semibold text-foreground" id={titleId}>{t('notChosen')}</h2>
      <ReadableLetter letter={letter} />
      <Button onClick={onForget} size="sm" variant="secondary">{t('forget')}</Button>
    </Card>
  )
}

/** What was typed in this browser for a letter that is no draft any more, and is not what was handed in. */
export function NotHandedIn({ account, arrives, view, words }: {
  account: number
  arrives: boolean
  view: Pick<WritingView, 'earlier' | 'first' | 'second'> & { task: { id: number } }
  /** Why it is not there, where "handed in already" is not the reason (#260): the clock of an answer sheet. */
  words?: { here: string; intro: string }
}) {
  const t = useTranslations('ExamWriting.texts')
  const [found, setFound] = useState<FoundLetter[]>([])

  useEffect(() => {
    const letters = [view.first, view.second, ...view.earlier].flatMap((letter) => letter ?? [])
    // A letter that this page doesn't know is newer than the page.
    const isOver = (id: number) => letters.some((letter) => letter.id === id && letter.state !== 'draft')
    const left = letterBackup.find(account, { task: view.task.id }).filter(({ id }) => isOver(id))
    const [confirmed, others] = [true, false].map((wanted) => left.filter(({ id, letter }) => letters.some((now) => now.id === id && isSameLetter(now, letter)) === wanted))
    confirmed.forEach((kept) => letterBackup.drop(kept, kept.revision))
    // What this browser has is only known once the page is there.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setFound(others)
  }, [account, view])

  const forget = (kept: FoundLetter) => {
    letterBackup.drop(kept, kept.revision)
    setFound((all) => all.filter((other) => other !== kept))
  }
  return found.map((kept) => (
    <Card aria-label={t('notHandedIn')} className="space-y-3 p-5" key={`${kept.id} ${kept.window}`} role="region">
      <PartHeading arrives={arrives}>{t('notHandedIn')}</PartHeading>
      <p className="leading-7">{kept.isStored ? (words?.intro ?? t('notHandedInIntro', { days: KEPT_DAYS })) : (words?.here ?? t('notHandedInHere'))}</p>
      <TextTime at={kept.at} letter={kept.letter} />
      <ReadableLetter letter={kept.letter} />
      <Button onClick={() => forget(kept)} size="sm" variant="secondary">{t('delete')}</Button>
    </Card>
  ))
}
