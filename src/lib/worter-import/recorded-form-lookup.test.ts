// @vitest-environment node
import { describe, expect, test } from 'vitest'

import { linkSentence, type LinkableWordSource } from '@/features/token-links'
import { formLookupOf } from '@/features/token-links/form-lookup'
import { recordingFormLookup, replayedFormLookup } from './recorded-form-lookup'

const words: (LinkableWordSource & { ref: string })[] = [
  { batch: 1, formsSeen: ['er'], headword: 'er', lemma: 'er', rank: 9, ref: 'er|pronoun', wordType: 'pronoun' },
  {
    batch: 3,
    formsSeen: ['fängt'],
    headword: 'anfangen',
    lemma: 'anfangen',
    rank: 295,
    ref: 'anfangen|verb',
    verb: { conjugation: [{ form: 'fängt an', tense: 'present' }], separablePrefix: 'an' },
    wordType: 'verb',
  },
  { batch: 1, headword: 'an', lemma: 'an', rank: 30, ref: 'an|preposition', wordType: 'preposition' },
  { batch: 2, headword: 'das Haus', lemma: 'Haus', rank: 120, ref: 'Haus|noun', wordType: 'noun' },
]

describe('a recorded form lookup', () => {
  test('replayed, it links the sentences it was recorded on as the whole lookup does, and knows nothing else', () => {
    const whole = formLookupOf(words)
    const recording = recordingFormLookup(whole)
    const sentences = ['Er fängt an.', 'Er fängt bald an und hört nie auf.']
    const refs = (lookup: typeof whole, sentence: string) => linkSentence(sentence, lookup).map((token) => token.word?.ref ?? null)
    const linked = sentences.map((sentence) => refs(recording.lookup, sentence))

    const replayed = replayedFormLookup(JSON.parse(JSON.stringify(recording.recorded())))

    expect(sentences.map((sentence) => refs(replayed, sentence))).toEqual(linked)
    expect(linked[0]).toEqual(['er|pronoun', 'anfangen|verb', 'anfangen|verb'])
    // Haus was never asked for.
    expect(replayed.wordsWithForm('Haus')).toEqual([])
    expect(whole.wordsWithForm('Haus')).not.toEqual([])
  })
})
