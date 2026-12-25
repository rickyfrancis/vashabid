'use client'

import { Camera, ImagePlus, Trash2 } from 'lucide-react'
import { useLocale, useTranslations } from 'next-intl'
import { useEffect, useId, useState, type ChangeEvent, type ReactNode } from 'react'

import { Button, Card } from '@/components/ui'
import { SignInInNewTab } from '@/features/auth/sign-in-in-new-tab'
import { UnsavedGuard } from '../../player/unsaved-guard'
import { ActionButton } from '../action-button'
import { ConsentQuestion } from '../consent-question'
import { PartHeading } from '../part-heading'
import { problemOf, RequestProblem, type Problem } from '../request-problem'
import { readPhotos, readWriting, removePhoto, typeItself, whyRefused, writeByHand } from '../requests'
import type { GradingOffer, HandwritingView, LetterView, RefusedWhy, WritingView } from '../types'
import { MAX_PHOTOS, PHOTO_DAYS } from './limits'
import { sendPhoto, type PhotoSendFailure } from './send'
import { examPath } from '@/features/exams/paths'

/** How often the page asks for photos that are being read. */
const ASK_EVERY = 4_000

/** Reasons why photos were not read that have words of their own; any other has the general ones. */
const toldReasons = ['not-allowed', 'no-consent', 'account-limit', 'site-limit', 'refused', 'interrupted'] as const

interface Own {
  account: number
  arrives: boolean
  offer: GradingOffer
  onAgreed: () => void
  onView: (view: null | WritingView) => void
  task: number
}

/** On a letter being written: it can be written on paper instead, as in the exam, and sent as photos (#157). */
export function ByHandOffer({ account, letter, onView, task }: Pick<Own, 'account' | 'onView' | 'task'> & { letter: number }) {
  const t = useTranslations('ExamWriting.byHand')
  return (
    <Card className="space-y-3 p-4">
      <p className="leading-7 text-muted">{t('offer')}</p>
      <ActionButton onAct={() => writeByHand(account, task, letter)} onView={onView} variant="secondary">{t('start')}</ActionButton>
    </Card>
  )
}

/**
 * A letter written by hand: its photos, then what was read in them, which the learner corrects in the editor beside
 * them. Without AI the learner types the letter from their pages, with the photos beside the editor.
 */
export function HandwrittenLetter({ draft, editor, ...own }: Own & { draft: LetterView & { handwriting: HandwritingView }; editor: (beside: ReactNode, arrives: boolean) => ReactNode }) {
  const t = useTranslations('ExamWriting.byHand')
  const { account, arrives, offer, onAgreed, onView, task } = own
  const { handwriting } = draft
  const { failure, photos, read, state, typesItself } = handwriting
  const [asks, setAsks] = useState(false)
  const isReading = state === 'waiting' || state === 'running'
  // Also after a reading (review 1): other photos are read again.
  const photosMayChange = state === 'draft' || state === 'failed' || state === 'done'
  const mayRead = offer.kind !== 'unavailable' && photos.length > 0 && (state === 'draft' || state === 'failed')
  // What is read goes into an empty letter, so with AI the editor waits for the reading, unless the learner types
  // themselves: before any photo, by choice, or because the letter has a text already (review 1).
  const showsEditor =
    state === 'done' ||
    state === 'failed' ||
    (state === 'draft' && (photos.length === 0 || offer.kind === 'unavailable' || typesItself || draft.text.trim() !== ''))

  const readLabel = typesItself ? 'readInstead' : state === 'failed' ? 'readAgain' : 'read'

  const photoList = <Photos account={account} handwriting={handwriting} onView={onView} task={task} />

  return (
    <div className="space-y-5">
      <Card className="space-y-4 p-5">
        <div>
          <PartHeading arrives={arrives}>{t('title')}</PartHeading>
          <p className="mt-1 leading-7 text-muted">{t('intro', { max: MAX_PHOTOS })}</p>
        </div>
        {showsEditor ? null : photoList}
        {photosMayChange ? <AddPhoto account={account} count={photos.length} letter={draft.id} onView={onView} task={task} /> : null}
        <p className="text-sm text-muted">{handwriting.photosGone ? t('gone', { days: PHOTO_DAYS }) : t('kept', { days: PHOTO_DAYS })}</p>
      </Card>

      {state === 'failed' && failure ? (
        <Card className="space-y-2 p-5" role="region" aria-label={t('failure.title')}>
          <h2 className="text-lg font-semibold text-foreground">{t('failure.title')}</h2>
          <p className="leading-7">{t(`failure.${toldReasons.find((reason) => reason === failure) ?? 'other'}`)}</p>
        </Card>
      ) : null}

      {/* Also after "Type it myself": the photos can still be read instead (fix 2). */}
      {mayRead ? (
        asks && offer.kind === 'ask' ? (
          <ConsentQuestion
            account={account}
            arrives
            onAgreed={async () => {
              onAgreed()
              onView(await readPhotos(account, task, draft.id))
            }}
            provider={offer.provider}
            reads
          />
        ) : (
          <Card className="space-y-3 p-5">
            <p className="leading-7">{t(typesItself ? 'readInsteadHint' : 'readHint')}</p>
            {offer.kind === 'ask' ? (
              <Button className="w-full" onClick={() => setAsks(true)} size="lg" variant={typesItself ? 'secondary' : undefined}>{t(readLabel)}</Button>
            ) : (
              <ActionButton onAct={() => readPhotos(account, task, draft.id)} onView={onView} variant={typesItself ? 'secondary' : undefined}>{t(readLabel)}</ActionButton>
            )}
            {state === 'draft' && !showsEditor ? (
              <ActionButton onAct={() => typeItself(account, task, draft.id)} onView={onView} variant="secondary">{t('typeYourself')}</ActionButton>
            ) : null}
          </Card>
        )
      ) : null}

      {isReading ? <Reading account={account} arrives={arrives} onView={onView} task={task} /> : null}

      {showsEditor ? (
        <>
          {read ? (
            <ReadNotice read={read} filledIn={handwriting.filledIn} />
          ) : photos.length > 0 && (offer.kind === 'unavailable' || typesItself) ? (
            <p className="leading-7 text-muted">{t('typeFromPages')}</p>
          ) : null}
          {/* It takes the focus when it comes after a reading or by choice; beside the photos' card, that one has it. */}
          {editor(photoList, arrives && (state !== 'draft' || typesItself))}
        </>
      ) : null}
    </div>
  )
}

/** What the learner should know of the text that was read. */
function ReadNotice({ filledIn, read }: { filledIn: boolean; read: NonNullable<HandwritingView['read']> }) {
  const t = useTranslations('ExamWriting.byHand.check')
  if (!read.readable) return <p className="font-semibold text-warning dark:text-accent-300" role="status">{t('unreadable')}</p>
  return (
    <Card className="space-y-3 p-5" role="region" aria-label={t('title')}>
      <h2 className="text-lg font-semibold text-foreground">{t('title')}</h2>
      <p className="leading-7">{t('text')}</p>
      {filledIn ? null : (
        <>
          <p className="leading-7 text-muted">{t('beside')}</p>
          <p className="whitespace-pre-line rounded-xl border border-border bg-surface-muted p-3 text-lg leading-8" lang="de">{read.text}</p>
        </>
      )}
    </Card>
  )
}

/** The photos as pages, each to open in full and to remove while they may change. */
function Photos({ account, handwriting, onView, task }: Pick<Own, 'account' | 'onView' | 'task'> & { handwriting: HandwritingView }) {
  const t = useTranslations('ExamWriting.byHand')
  const locale = useLocale()
  const [problem, setProblem] = useState<null | Problem>(null)
  const mayChange = handwriting.state === 'draft' || handwriting.state === 'failed' || handwriting.state === 'done'
  if (handwriting.photos.length === 0) return null
  return (
    <div className="space-y-2">
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {handwriting.photos.map(({ id }, index) => {
          const page = t('page', { number: index + 1 })
          const address = `/${locale}${examPath('dtz-b1', 'practise', 'writing', 'photos', id)}`
          return (
            <li className="space-y-1" key={id}>
              <a className="block rounded-lg outline-offset-2" href={address} rel="noopener" target="_blank">
                {/* A private photo from this site, of any size: next/image would cache it. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img alt={page} className="aspect-[3/4] w-full rounded-lg border border-border bg-surface-muted object-cover" src={address} />
              </a>
              {mayChange ? (
                <Button
                  aria-label={t('remove', { number: index + 1 })}
                  className="w-full"
                  onClick={async () => {
                    try {
                      setProblem(null)
                      onView(await removePhoto(account, task, id))
                    } catch (error) {
                      setProblem(problemOf(error))
                    }
                  }}
                  size="sm"
                  variant="ghost"
                >
                  <Trash2 aria-hidden="true" size={16} />
                  {t('removeShort')}
                </Button>
              ) : null}
            </li>
          )
        })}
      </ul>
      {problem ? <RequestProblem problem={problem} /> : null}
    </div>
  )
}

/** Takes a photo with the camera, or picks one, and sends it at once. */
function AddPhoto({ account, count, letter, onView, task }: Pick<Own, 'account' | 'onView' | 'task'> & { count: number; letter: number }) {
  const t = useTranslations('ExamWriting.byHand')
  const locale = useLocale()
  const id = useId()
  const [state, setState] = useState<'idle' | 'sending' | PhotoSendFailure>('idle')
  if (count >= MAX_PHOTOS) return <p className="leading-7 text-muted">{t('full', { max: MAX_PHOTOS })}</p>

  async function send(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget
    const [photo] = input.files ?? []
    if (!photo) return
    setState('sending')
    const result = await sendPhoto({ letter, locale, photo, take: take() })
    input.value = ''
    if (typeof result === 'string') return setState(result)
    setState('idle')
    onView(await readWriting(account, task).catch(() => null))
  }

  const isSending = state === 'sending'
  const button = 'inline-flex min-h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-xl px-4 font-semibold focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-brand-600'
  // Only JPEG and PNG: an iPhone then sends its HEIC photos as JPEG by itself.
  const accept = 'image/jpeg,image/png'
  return (
    <div className="space-y-2">
      <UnsavedGuard active={state === 'sending'} what="photo" />
      <div className="grid gap-2 sm:grid-cols-2">
        <label className={`${button} bg-brand-700 text-white hover:bg-brand-800 dark:bg-brand-300 dark:text-brand-950`} htmlFor={`${id}-camera`}>
          <Camera aria-hidden="true" size={18} />
          {t('take')}
          <input accept={accept} capture="environment" className="sr-only" disabled={isSending} id={`${id}-camera`} onChange={send} type="file" />
        </label>
        <label className={`${button} border border-border-strong bg-surface text-foreground hover:bg-surface-muted`} htmlFor={`${id}-file`}>
          <ImagePlus aria-hidden="true" size={18} />
          {t('choose')}
          <input accept={accept} className="sr-only" disabled={isSending} id={`${id}-file`} onChange={send} type="file" />
        </label>
      </div>
      <div role="status">{isSending ? <p className="text-muted">{t('sending')}</p> : null}</div>
      {state !== 'idle' && state !== 'sending' ? (
        <>
          <p className="font-semibold text-error dark:text-accent-300" role="alert">{t(`refused.${state}`, { max: MAX_PHOTOS })}</p>
          {state === 'signed-out' ? <SignInInNewTab /> : null}
        </>
      ) : null}
    </div>
  )
}

/** A name for one photo on its way; `getRandomValues` is there also on pages without HTTPS. */
const take = () => Array.from(crypto.getRandomValues(new Uint32Array(3)), (part) => part.toString(36)).join('-')

/** Whether the photos of the letter of the view are still being read. */
function isReading(view: null | WritingView): boolean {
  const state = view?.first?.handwriting?.state
  return state === 'waiting' || state === 'running'
}

/** While the photos are read: the page asks for the text now and then, and goes on when it is there. */
function Reading({ account, arrives, onView, task }: Pick<Own, 'account' | 'arrives' | 'onView' | 'task'>) {
  const t = useTranslations('ExamWriting.byHand.reading')
  const [problem, setProblem] = useState<'lost' | null | RefusedWhy>(null)

  useEffect(() => {
    let isHere = true
    let timer: ReturnType<typeof setTimeout>
    const ask = async () => {
      try {
        // A page nobody looks at asks when somebody does again.
        if (document.visibilityState === 'visible') {
          const view = await readWriting(account, task)
          if (!isHere) return
          setProblem(null)
          if (!isReading(view)) onView(view)
        }
      } catch (error) {
        if (isHere) setProblem(whyRefused(error) ?? 'lost')
      }
      if (isHere) timer = setTimeout(ask, ASK_EVERY)
    }
    timer = setTimeout(ask, ASK_EVERY)
    return () => {
      isHere = false
      clearTimeout(timer)
    }
  }, [account, onView, task])

  return (
    <Card className="p-5">
      <PartHeading arrives={arrives}>{t('title')}</PartHeading>
      <p className="mt-2 text-lg leading-8">{t('text')}</p>
      <div className="mt-2 text-muted" role="status">
        {problem ? t(problem) : null}
      </div>
      {problem === 'signed-out' || problem === 'other-account' ? <SignInInNewTab /> : null}
    </Card>
  )
}
