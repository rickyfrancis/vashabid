import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getTranslations } from 'next-intl/server'

import { getSession } from '@/features/auth/session.server'
import { wordExamListsFor } from '@/features/exam-area/words/word-exam-lists.server'
import { pageWantsBangla } from '@/features/i18n/page-wants-bangla.server'
import type { Locale } from '@/features/i18n/types'
import { getKnownWordIds } from '@/features/learning/comprehensible.server'
import {
  actingUser,
  findPublishedWordId,
  learningEngineFor,
} from '@/features/learning/learner-state.server'
import { VocabularyService } from '@/features/learning/vocabulary-service'
import { getLearningSetup } from '@/features/learning-options/learning-setup.server'
import { getWordDetail } from '@/features/words/detail'
import { WordDetailPageContent } from '@/features/words/detail-page-content'
import { createWordDetailMetadata } from '@/features/words/metadata'
import { getWordHooks } from '@/features/memory-hooks/memory-hooks.server'
import { PhraseService } from '@/features/phrases/service'
import { OutsideLinkService } from '@/features/outside-links/service'
import { MistakeService } from '@/features/mistakes/service'
import { FalseFriendService } from '@/features/false-friends/service'
import { WordReadingSentencesService } from '@/features/reading/word-reading-sentences-service'
import { WordQuizService } from '@/features/word-quiz/service'

type WordDetailPageProps = {
  params: Promise<{ locale: Locale; slug: string }>
}

export async function generateMetadata({
  params,
}: WordDetailPageProps): Promise<Metadata> {
  const { locale, slug } = await params
  const [{ options }, knownWords] = await Promise.all([getLearningSetup(), getKnownWordIds()])
  const [word, t] = await Promise.all([
    getWordDetail(slug, options.hideVulgarAndOffensiveWords, knownWords),
    getTranslations({ locale, namespace: 'WordDetail' }),
  ])

  if (!word) return {}

  return createWordDetailMetadata(word, locale, t)
}

export default async function WordDetailPage({ params }: WordDetailPageProps) {
  const { slug } = await params
  const [{ options }, session, knownWords] = await Promise.all([getLearningSetup(), getSession(), getKnownWordIds()])
  // The same arguments as the metadata's, so the request reads the word once.
  const word = await getWordDetail(slug, options.hideVulgarAndOffensiveWords, knownWords)

  if (!word) notFound()

  const [
    vocabularyStatus,
    phrases,
    outsideLinks,
    confusables,
    memoryHooks,
    falseFriends,
    examLists,
    readingSentences,
    reviewStatus,
    quiz,
  ] = await Promise.all([
    new VocabularyService(
      (actor) => learningEngineFor(actor),
      findPublishedWordId,
    ).statusOf(slug, session ? actingUser(session) : null),
    // Its main phrase and the phrases with it (#26).
    new PhraseService().getWordPhrases(slug, { bangla: await pageWantsBangla() }),
    // Its outside links, filled from the editors' templates (#28).
    new OutsideLinkService().forWord({ dwdsUrl: word.dwdsUrl, lemma: word.lemma }),
    // The words it is easily confused with (#33).
    new MistakeService().getWordConfusables(slug),
    // Its memory hook and gender image (#86).
    getWordHooks(word),
    // Whether it is a false friend (#225).
    new FalseFriendService().getForWord(slug),
    // The exam word lists of the account's exams that have it (#229).
    wordExamListsFor(session?.user, slug),
    // Reading sentences that contain it (#228), leaving out what the examples show.
    new WordReadingSentencesService().forWord(slug, {
      bangla: await pageWantsBangla(),
      hideVulgarAndOffensiveWords: options.hideVulgarAndOffensiveWords,
      knownWords,
      shownSentences: [...word.examples, ...word.newsSentences].map((sentence) => sentence.germanSentence),
    }),
    // Where the word stands in the learner's review (#226).
    new VocabularyService((actor) => learningEngineFor(actor), findPublishedWordId).reviewStatusOf(
      slug,
      session ? actingUser(session) : null,
      options,
    ),
    // Its practice quiz (#224).
    new WordQuizService().forWord(word, options),
  ])

  return (
    <WordDetailPageContent
      confusables={confusables}
      examLists={examLists}
      falseFriends={falseFriends}
      memoryHooks={memoryHooks}
      outsideLinks={outsideLinks}
      phrases={phrases}
      quiz={quiz}
      readingSentences={readingSentences}
      reviewStatus={reviewStatus}
      vocabularyStatus={vocabularyStatus}
      word={word}
    />
  )
}
