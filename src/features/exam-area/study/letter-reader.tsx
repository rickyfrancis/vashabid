'use client'

import { ChevronLeft, ChevronRight, Check, Languages } from 'lucide-react'
import { useLocale, useTranslations } from 'next-intl'
import { Fragment, useId, useState, useTransition, type ReactNode } from 'react'

import { Badge, Button, Card, Notice, SegmentedControl, Sheet, Switch } from '@/components/ds'
import { ScrollRegion } from '@/components/ui'
import type { ExamPhrase } from '@/features/exam/phrases'
import type { StudyLetterSummary, StudyLetterView, StudySentence, Trilingual } from '@/features/exam/study-types'
import { Link } from '@/features/i18n/navigation'
import { letterHref } from './progress'
import { practisePhrase, setStudied } from './study-actions'
import { SentenceAudioButton, useReadingMark, useStopPlayback } from './study-audio'
import type { PractisePhraseOutcome } from './practise-phrase'
import { ModeSwitch, type StudyMode } from './modes/mode-switch'
import { InlineButton } from './inline-button'
import { AssembleMode } from './modes/assemble-mode'
import { useDraft } from './modes/use-draft'
import { WriteMode } from './modes/write-mode'
import { VariantsMode } from './modes/variants-mode'
import { closingSection, openingSection, pointSection } from './sections'
import { studyView, type StudyView } from './view'

type Context = {
  english: boolean
  bangla: boolean
  highlight: null | number
  locale: string
  open: Set<string>
  phrases: Record<string, ExamPhrase>
  openPhrase: (key: string) => void
  toggleHighlight: (point: number) => void
  toggleSentence: (id: string) => void
}

/** A sentence cut at the exam phrases it holds: the text between them, and the phrases as they stand in it. */
function segments(sentence: StudySentence, phrases: Record<string, ExamPhrase>) {
  const parts: { key?: string; text: string }[] = [{ text: sentence.german }]
  for (const { phrase, text } of sentence.phrases ?? []) {
    if (!phrases[phrase]) continue
    const at = parts.findIndex((part) => part.key === undefined && part.text.includes(text))
    if (at < 0) continue
    const [before, ...after] = parts[at].text.split(text)
    parts.splice(at, 1, { text: before }, { key: phrase, text }, { text: after.join(text) })
  }
  return parts.filter((part) => part.text !== '')
}

function Sentence({ ctx, point, sentence }: { ctx: Context; point?: number; sentence: StudySentence }) {
  const t = useTranslations('ExamStudy')
  const textId = useId()
  const asked = ctx.open.has(sentence.id)
  // A whole-letter switch shows its language everywhere; a tapped sentence shows the interface's language first.
  const reading = useReadingMark(sentence.id)
  const english = ctx.english || (asked && ctx.locale !== 'bn')
  const bangla = ctx.bangla || (asked && ctx.locale === 'bn')
  return (
    <span className="study-sentence" data-open={asked || undefined} data-point={point} {...reading}>
      {point ? (
        <button aria-label={t('highlightPoint', { n: String(point) })} aria-pressed={ctx.highlight === point} className="study-badge" onClick={() => ctx.toggleHighlight(point)} type="button">
          {point}
        </button>
      ) : null}
      <span className="study-line">
        <span
          className="study-text"
          id={textId}
          lang="de"
          onClick={(event) => {
            if (!(event.target as HTMLElement).closest('button, [role="button"]')) ctx.toggleSentence(sentence.id)
          }}
        >
          {segments(sentence, ctx.phrases).map((part, index) =>
            part.key ? (
              <InlineButton className="study-phrase" key={index} onPress={() => ctx.openPhrase(part.key!)}>{part.text}</InlineButton>
            ) : (
              <Fragment key={index}>{part.text}</Fragment>
            ),
          )}
        </span>
        <SentenceAudioButton describedBy={textId} id={sentence.id} />
        <button aria-describedby={textId} aria-expanded={asked} aria-label={t('sentenceTranslation')} className="study-tr-btn" onClick={() => ctx.toggleSentence(sentence.id)} type="button">
          <Languages aria-hidden="true" className="ds-icon" />
        </button>
        {english || bangla ? (
          <span className="study-tr">
            {english ? <span className="study-tr-line" lang="en">{sentence.english}</span> : null}
            {bangla ? (
              <span className="study-tr-line">
                <span lang="bn">{sentence.bangla}</span> <Badge className="study-ai">{t('aiTranslation')}</Badge>
              </span>
            ) : null}
          </span>
        ) : null}
      </span>
    </span>
  )
}

/** A sentence of the A2 version: read to the learner on its own, never as part of the letter, so it is never marked as being read. */
function A2Sentence({ sentence }: { sentence: StudySentence }) {
  const textId = useId()
  return (
    <span className="study-a2-sentence">
      <span id={textId} lang="de">{sentence.german}</span>
      <SentenceAudioButton describedBy={textId} id={sentence.id} />{' '}
    </span>
  )
}

function Sentences({ ctx, point, sentences }: { ctx: Context; point?: number; sentences: StudySentence[] }) {
  return sentences.map((sentence) => <Fragment key={sentence.id}> <Sentence ctx={ctx} point={point} sentence={sentence} /></Fragment>)
}

/** Why-texts are written in three languages; the learner reads the simple German beside English, or Bangla in the Bangla interface. */
function Why({ locale, text }: { locale: string; text: Trilingual }) {
  const t = useTranslations('ExamStudy')
  return (
    <>
      {locale === 'bn' ? (
        <p>
          <span lang="bn">{text.bangla}</span> <Badge className="study-ai">{t('aiTranslation')}</Badge>
        </p>
      ) : (
        <p lang="en">{text.english}</p>
      )}
      <p lang="de">{text.german}</p>
    </>
  )
}

/** The notice for a session that ended, with the way back to this letter after signing in. */
function SignInAgain({ back }: { back: string }) {
  const t = useTranslations('ExamStudy')
  return (
    <Notice live={false} tone="warning">
      <p>{t('signedOut')}</p>
      {/* Not a `Link`: the address already has its locale. */}
      <a href={`${back.slice(0, back.indexOf("/", 1))}/login?next=${encodeURIComponent(back)}`}>{t('signIn')}</a>
    </Notice>
  )
}

function PhraseSheet({ letterKey, back, onClose, open }: { back: string; letterKey: string; onClose: () => void; open: null | { key: string; phrase: ExamPhrase } }) {
  const t = useTranslations('ExamStudy')
  const p = useTranslations('ExamPhrases')
  const [state, setState] = useState<{ key: string; status: 'signedOut' | PractisePhraseOutcome } | null>(null)
  const [pending, start] = useTransition()
  const phrase = open?.phrase
  const status = open && state?.key === open.key ? state.status : null
  return (
    <Sheet className="study-sheet" closeLabel={t('phraseClose')} onClose={onClose} open={open !== null} title={phrase?.german ?? ''}>
      {open && phrase ? (
        <div className="study-phrase-sheet">
          <dl>
            <div><dt>{t('phrasePurpose')}</dt><dd>{p(`purposes.${phrase.purpose}`)}</dd></div>
            <div><dt>{t('phraseRegister')}</dt><dd>{p(`registers.${phrase.register}`)}</dd></div>
            <div><dt>{t('phraseEnglish')}</dt><dd lang="en">{phrase.english}</dd></div>
            <div><dt>{t('phraseExample')}</dt><dd lang="de">{phrase.example}</dd></div>
          </dl>
          <Button
            block
            loading={pending}
            onClick={() => start(async () => setState({ key: open.key, status: await practisePhrase(letterKey, open.key).catch(() => 'error' as const) }))}
          >
            {t('practisePhrase')}
          </Button>
          <div aria-live="polite">
            {status === 'due' ? <Notice live={false} tone="success">{t('phraseDue')}</Notice> : null}
            {status === 'error' ? <Notice live={false} tone="danger">{t('phraseFailed')}</Notice> : null}
            {status === 'signedOut' ? <SignInAgain back={back} /> : null}
            {status === 'off' ? (
              <Notice live={false} tone="warning">
                <p>{t('phraseOff')}</p>
                <Link href="/settings#phrase-cards">{t('phraseSettings')}</Link>
              </Notice>
            ) : null}
          </div>
        </div>
      ) : null}
    </Sheet>
  )
}

/**
 * A study letter (#195). Both views are the same sentences: the point by point view and the full letter differ only in
 * how the style sheet lays them out (`data-study-view` on the page), so the choice needs no second render and no jump.
 * The place above the letter is for the modes of #196 (`modes`), the one beside the letter's title for the audio of #197.
 */
export function LetterReader({ account, letters, random, studied, tools, view }: {
  /** The signed-in account: the study draft is kept on the device under it. */
  account: number | string
  letters: StudyLetterSummary[]
  /** The shuffle of the Assemble mode (#196); tests give a fixed one. */
  random?: () => number
  studied: boolean
  /** The audio of #197: "Read the letter", beside the translation switches. */
  tools?: ReactNode
  view: StudyLetterView
}) {
  const t = useTranslations('ExamStudy')
  const locale = useLocale()
  const group = useId()
  const { letter, phrases } = view
  const shown = studyView.useChoice()
  const [highlight, setHighlight] = useState<null | number>(null)
  const [english, setEnglish] = useState(false)
  const [bangla, setBangla] = useState(false)
  const [open, setOpen] = useState<Set<string>>(new Set())
  const [mode, setMode] = useState<StudyMode>('read')
  const reading = mode === 'read'
  // The audio's buttons are in what the other modes hide: nothing plays on without its Stop.
  useStopPlayback(!reading)
  const drafts = useDraft(account, letter.key)
  const [phraseKey, setPhraseKey] = useState<null | string>(null)
  const [done, setDone] = useState(studied)
  const [failed, setFailed] = useState<'error' | 'signedOut' | null>(null)
  const back = `/${locale}${letterHref(letter.key)}`
  const [saving, startSaving] = useTransition()

  const ctx: Context = {
    bangla, english, highlight, locale, open, phrases,
    openPhrase: setPhraseKey,
    toggleHighlight: (point) => setHighlight((now) => (now === point ? null : point)),
    toggleSentence: (id) => setOpen((now) => { const next = new Set(now); if (!next.delete(id)) next.add(id); return next }),
  }
  const index = letters.findIndex(({ key }) => key === letter.key)
  const previous = letters[index - 1]
  const next = letters[index + 1]
  const switches = [
    <Switch checked={english} key="en" label={t('showEnglish')} onCheckedChange={setEnglish} />,
    <Switch checked={bangla} key="bn" label={t('showBangla')} onCheckedChange={setBangla} />,
  ]
  const openPhrase = phraseKey && phrases[phraseKey] ? { key: phraseKey, phrase: phrases[phraseKey] } : null
  // A phrase table row names its sentence by id (#193).
  const sentenceText = new Map(
    [letter.greeting, ...letter.opening, ...letter.sections.flatMap((section) => section.sentences), ...letter.closing, letter.signOff].map(({ german, id }) => [id, german]),
  )

  return (
    <div className="study-letter" data-highlight={highlight ?? undefined}>
      <Card className="study-task">
        <h2 className="ds-t-section">{t('taskHeading')}</h2>
        <p lang="de">{letter.situation}</p>
        <p className="study-points-label">{t('taskPoints')}</p>
        {/* The role: a list without markers is otherwise no list to some screen readers. */}
        <ol lang="de" role="list">
          {letter.points.map((point, index) => (
            <li data-section={pointSection((index + 1) as 1 | 2 | 3 | 4)} key={point}>
              <span aria-hidden="true" className="study-mark">{index + 1}</span>
              <span className="ds-sr-only" lang={locale}>{t('pointLabel', { n: String(index + 1) })}</span>
              <span>{point}</span>
            </li>
          ))}
        </ol>
      </Card>

      <ModeSwitch mode={mode} onChange={(next) => { if (next === 'write') drafts.reload(); setMode(next) }} />
      {mode === 'variants' ? <VariantsMode letter={letter} /> : null}
      {mode === 'assemble' ? <AssembleMode letter={letter} random={random ?? Math.random} /> : null}
      {mode === 'write' ? <WriteMode account={account} drafts={drafts} letter={letter} /> : null}

      <div className="study-controls" hidden={!reading}>
        <SegmentedControl
          label={t('viewLabel')}
          name={`${group}-view`}
          className="study-view-control"
          onValueChange={(value) => studyView.choose(value as StudyView)}
          options={[{ label: t('viewPoints'), value: 'points' }, { label: t('viewFull'), value: 'full' }]}
          value={shown}
        />
        <div aria-label={t('translationsLabel')} className="study-switches" role="group">
          {locale === 'bn' ? switches.reverse() : switches}
        </div>
        {tools}
      </div>

      <article aria-label={t('letterLabel')} className="study-body" hidden={!reading}>
        <section className="study-block" data-block="opening" data-section={openingSection}>
          <h3 className="study-block-head"><span className="study-point-chip">{t('greetingBlock')}</span></h3>
          <p className="study-para"><Sentence ctx={ctx} sentence={letter.greeting} /></p>
          <p className="study-para"><Sentences ctx={ctx} sentences={letter.opening} /></p>
        </section>

        {letter.sections.map((section) => (
          <section className="study-block" data-block="point" data-point={section.point} data-section={pointSection(section.point)} key={section.point}>
            <h3 className="study-block-head">
              <span className="study-point-chip">{t('pointLabel', { n: String(section.point) })}</span> · <span lang="de">{letter.points[section.point - 1]}</span>
            </h3>
            <p className="study-para"><Sentences ctx={ctx} point={section.point} sentences={section.sentences} /></p>
            <div aria-label={t('compareLabel', { n: String(section.point) })} className="study-compare" role="group">
              <div className="study-version" data-version="a2">
                <p className="study-version-label">{t('a2Title')}</p>
                <p>
                  {section.a2.map((sentence) => (
                    <A2Sentence key={sentence.id} sentence={sentence} />
                  ))}
                </p>
              </div>
              <div className="study-version" data-version="b1">
                <p className="study-version-label">{t('b1Title')}</p>
                <p lang="de">{section.sentences.map((sentence) => sentence.german).join(' ')}</p>
              </div>
              <div className="study-why">
                <p className="study-version-label">{t('whyB1')}</p>
                <Why locale={locale} text={section.whyB1} />
              </div>
            </div>
          </section>
        ))}

        <section className="study-block" data-block="closing" data-section={closingSection}>
          <h3 className="study-block-head"><span className="study-point-chip">{t('closingBlock')}</span></h3>
          <p className="study-para"><Sentences ctx={ctx} sentences={letter.closing} /></p>
          <p className="study-para"><Sentence ctx={ctx} sentence={letter.signOff} /></p>
          <p className="study-signature" lang="de">{letter.signature}</p>
        </section>
      </article>

      <section aria-labelledby={`${group}-table`} className="study-section" hidden={!reading}>
        <h2 className="ds-t-section" id={`${group}-table`}>{t('phraseTableTitle')}</h2>
        <ScrollRegion labelledBy={`${group}-table ${group}-table-purpose`}>
          <table aria-labelledby={`${group}-table`}>
            <thead><tr><th id={`${group}-table-purpose`} scope="col">{t('phrasePurpose')}</th><th scope="col">{t('phraseTableSentence')}</th></tr></thead>
            <tbody>
              {letter.phraseTable.map(({ purpose, sentence }) => (
                <tr key={`${purpose}-${sentence}`}><td><PurposeName purpose={purpose} /></td><td lang="de">{sentenceText.get(sentence)}</td></tr>
              ))}
            </tbody>
          </table>
        </ScrollRegion>
      </section>

      <section aria-labelledby={`${group}-why`} className="study-section" hidden={!reading}>
        <h2 className="ds-t-section" id={`${group}-why`}>{t('whyLetterTitle')}</h2>
        <dl className="study-criteria">
          {(Object.keys(letter.criteria) as (keyof typeof letter.criteria)[]).map((criterion) => (
            <div key={criterion}>
              <dt>{t(`criteria.${criterion}`)}</dt>
              <dd><Why locale={locale} text={letter.criteria[criterion]} /></dd>
            </div>
          ))}
        </dl>
      </section>

      <div className="study-footer">
        <Button
          aria-pressed={done}
          block
          loading={saving}
          onClick={() =>
            startSaving(async () => {
              const outcome = await setStudied(letter.key, !done).catch(() => 'error' as const)
              setFailed(outcome === 'error' || outcome === 'signedOut' ? outcome : null)
              if (outcome === 'studied' || outcome === 'unstudied') setDone(outcome === 'studied')
            })
          }
          variant={done ? 'secondary' : 'primary'}
        >
          {done ? <Check aria-hidden="true" className="ds-icon" /> : null}
          {done ? t('studiedUndo') : t('markStudied')}
        </Button>
        <div aria-live="polite">
          {failed === 'error' ? <Notice live={false} tone="danger">{t('saveFailed')}</Notice> : null}
          {failed === 'signedOut' ? <SignInAgain back={back} /> : null}
        </div>
        <nav aria-label={t('pagerLabel', { m: String(letters.length), n: String(index + 1) })} className="study-pager">
          {previous ? <Link className="ds-btn ds-btn-secondary" href={letterHref(previous.key)}><ChevronLeft aria-hidden="true" className="ds-icon" />{t('previous')}</Link> : <span />}
          <span className="study-position">{t('position', { m: String(letters.length), n: String(index + 1) })}</span>
          {next ? <Link className="ds-btn ds-btn-secondary" href={letterHref(next.key)}>{t('next')}<ChevronRight aria-hidden="true" className="ds-icon" /></Link> : <span />}
        </nav>
      </div>

      <PhraseSheet back={back} letterKey={letter.key} onClose={() => setPhraseKey(null)} open={openPhrase} />
    </div>
  )
}

function PurposeName({ purpose }: { purpose: ExamPhrase['purpose'] }) {
  const p = useTranslations('ExamPhrases')
  return p(`purposes.${purpose}`)
}

