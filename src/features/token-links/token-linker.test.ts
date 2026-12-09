// @vitest-environment node
import { describe, expect, test } from 'vitest'

import { formLookupOf, iPlusOneScores, linkSentence, type LinkableWordSource } from '.'

/** Words as Vashabid and the Wörter import hold them: identity, rank, batch and forms. */
const gehen: LinkableWordSource = {
  batch: 1,
  headword: 'gehen',
  lemma: 'gehen',
  rank: 34,
  verb: {
    conjugation: [
      { form: 'gehe', tense: 'present' },
      { form: 'geht', tense: 'present' },
      { form: 'ging', tense: 'preterite' },
      { form: 'bin gegangen', tense: 'perfect' },
      { form: 'werde gehen', tense: 'future-1' },
    ],
    partizip2: 'gegangen',
    present3sg: 'geht',
    praeteritum: 'ging',
  },
  wordType: 'verb',
}
const er: LinkableWordSource = { batch: 1, headword: 'er', lemma: 'er', rank: 9, wordType: 'pronoun' }
const nach: LinkableWordSource = { batch: 1, headword: 'nach', lemma: 'nach', rank: 60, wordType: 'preposition' }
const haus: LinkableWordSource = {
  batch: 2,
  headword: 'das Haus',
  lemma: 'Haus',
  noun: {
    cases: [
      { form: 'das Haus' },
      { form: 'dem Haus / dem Hause' },
      { form: 'die Häuser' },
      { form: 'den Häusern' },
    ],
    genitive: 'des Hauses',
  },
  pluralForm: 'die Häuser',
  rank: 120,
  wordType: 'noun',
}

/** Each token as `text→lemma` (or `text→?` when it links to no word). */
function linked(sentence: string, words: readonly LinkableWordSource[]): string[] {
  const lookup = formLookupOf(words.map((word) => ({ ...word, ref: word.lemma })))
  return linkSentence(sentence, lookup).map(
    (token) => `${sentence.slice(token.start, token.end)}→${token.word?.ref ?? '?'}`,
  )
}

describe('token linker', () => {
  test('splits a sentence into its words, each linked to its list word by any form; punctuation is no token', () => {
    expect(linked('Er ging nach Hause, glaube ich.', [gehen, er, nach, haus])).toEqual([
      'Er→er',
      'ging→gehen',
      'nach→nach',
      'Hause→Haus',
      'glaube→?',
      'ich→?',
    ])
  })

  test('a capital at the start of a sentence may be the lower-case word: the more frequent of both wins', () => {
    const ich: LinkableWordSource = { batch: 1, headword: 'ich', lemma: 'ich', rank: 3, wordType: 'pronoun' }
    const dasIch: LinkableWordSource = { batch: 81, headword: 'das Ich', lemma: 'Ich', rank: 8015, wordType: 'noun' }
    const essen: LinkableWordSource = { batch: 2, headword: 'essen', lemma: 'essen', rank: 150, wordType: 'verb' }
    const dasEssen: LinkableWordSource = { batch: 3, headword: 'das Essen', lemma: 'Essen', rank: 260, wordType: 'noun' }
    const words = [ich, dasIch, essen, dasEssen]

    expect(linked('Ich gehe. „Ich?“ Essen!', words)).toEqual(['Ich→ich', 'gehe→?', 'Ich→ich', 'Essen→essen'])
    // Inside a sentence a capital is as written: a noun.
    expect(linked('Das Essen und mein Ich.', words)).toEqual(['Das→?', 'Essen→Essen', 'und→?', 'mein→?', 'Ich→Ich'])
  })

  test('a capital inside a sentence the list lacks is the lower-case word; polite Sie and Ihnen are the pronouns', () => {
    const richtig: LinkableWordSource = {
      adjective: { declension: [{ form: 'der richtige' }, { form: 'richtige' }] },
      batch: 3,
      headword: 'richtig',
      lemma: 'richtig',
      rank: 250,
      wordType: 'adjective',
    }
    const sie: LinkableWordSource = {
      batch: 1,
      formsSeen: [],
      headword: 'sie',
      lemma: 'sie',
      rank: 4,
      wordType: 'pronoun',
    }
    const ihnen: LinkableWordSource = { batch: 1, headword: 'ihnen', lemma: 'ihnen', rank: 70, wordType: 'pronoun' }
    const dasSie: LinkableWordSource = { batch: 120, headword: 'das Sie', lemma: 'Sie', rank: 11960, wordType: 'noun' }

    expect(linked('Ist das Richtige für Sie und Ihnen?', [richtig, sie, ihnen, dasSie])).toEqual([
      'Ist→?',
      'das→?',
      'Richtige→richtig',
      'für→?',
      'Sie→sie',
      'und→?',
      'Ihnen→ihnen',
    ])
  })

  describe('separable verbs', () => {
    const anfangen: LinkableWordSource = {
      batch: 3,
      // Wörter's forms seen include the finite verb alone; only with its particle is it anfangen.
      formsSeen: ['anfangen', 'angefangen', 'fangen', 'fängt', 'fing', 'anfing', 'anfängt'],
      headword: 'anfangen',
      lemma: 'anfangen',
      rank: 295,
      verb: {
        conjugation: [
          { form: 'fange an', tense: 'present' },
          { form: 'fängt an', tense: 'present' },
          { form: 'fangen an', tense: 'present' },
          { form: 'fing an', tense: 'preterite' },
          { form: 'habe angefangen', tense: 'perfect' },
          { form: 'fang an! / fange an!', tense: 'imperative' },
          { form: 'fangen Sie an!', tense: 'imperative' },
        ],
        partizip2: 'angefangen',
        present3sg: 'fängt an',
        separablePrefix: 'an',
      },
      wordType: 'verb',
    }
    const fangen: LinkableWordSource = {
      batch: 30,
      headword: 'fangen',
      lemma: 'fangen',
      rank: 2950,
      verb: { conjugation: [{ form: 'fängt', tense: 'present' }] },
      wordType: 'verb',
    }
    const aufhoeren: LinkableWordSource = {
      batch: 4,
      headword: 'aufhören',
      lemma: 'aufhören',
      rank: 390,
      verb: { conjugation: [{ form: 'hört auf', tense: 'present' }], separablePrefix: 'auf' },
      wordType: 'verb',
    }
    const gehen2: LinkableWordSource = {
      ...gehen,
      verb: { conjugation: [{ form: 'geht', tense: 'present' }] },
    }
    const angehen: LinkableWordSource = {
      batch: 20,
      headword: 'angehen',
      lemma: 'angehen',
      rank: 1990,
      verb: { conjugation: [{ form: 'geht an', tense: 'present' }], separablePrefix: 'an' },
      wordType: 'verb',
    }
    const gutgehen: LinkableWordSource = {
      batch: 86,
      headword: 'gutgehen',
      lemma: 'gutgehen',
      rank: 8600,
      verb: { conjugation: [{ form: 'geht gut', tense: 'present' }], separablePrefix: 'gut' },
      wordType: 'verb',
    }
    const gut: LinkableWordSource = { batch: 1, headword: 'gut', lemma: 'gut', rank: 40, wordType: 'adjective' }
    const an: LinkableWordSource = { batch: 1, headword: 'an', lemma: 'an', rank: 30, wordType: 'preposition' }
    const words = [anfangen, fangen, aufhoeren, gehen2, angehen, gutgehen, gut, an]

    test('the finite verb and its particle at the end of the clause are linked as the verb, as one word', () => {
      expect(linked('Das fängt ja gut an!', words)).toEqual(['Das→?', 'fängt→anfangen', 'ja→?', 'gut→gut', 'an→anfangen'])
      expect(linked('Fangen Sie an, bitte.', words)).toEqual(['Fangen→anfangen', 'Sie→?', 'an→anfangen', 'bitte→?'])
      expect(linked('Er fängt an und hört dann auf.', words)).toEqual([
        'Er→?',
        'fängt→anfangen',
        'an→anfangen',
        'und→?',
        'hört→aufhören',
        'dann→?',
        'auf→aufhören',
      ])
    })

    test('without its particle the finite verb is the simple verb, and a preposition stays a preposition', () => {
      expect(linked('Er fängt den Ball.', words)).toEqual(['Er→?', 'fängt→fangen', 'den→?', 'Ball→?'])
      expect(linked('Er geht an den Strand.', words)).toEqual(['Er→?', 'geht→gehen', 'an→an', 'den→?', 'Strand→?'])
    })

    test('joined as in a subordinate clause or with zu, the verb is one word', () => {
      expect(linked('Er sagt, dass es anfängt, und vergisst anzufangen.', words)).toEqual([
        'Er→?',
        'sagt→?',
        'dass→?',
        'es→?',
        'anfängt→anfangen',
        'und→?',
        'vergisst→?',
        'anzufangen→anfangen',
      ])
    })

    test('a particle is not looked for past a coordinating conjunction or a comma, one right after the verb too', () => {
      // The particle at the end belongs to the second clause's verb, not the first's (*geht … an* is not *angehen*).
      expect(linked('Er geht und fängt an.', words)).toEqual(['Er→?', 'geht→gehen', 'und→?', 'fängt→anfangen', 'an→anfangen'])
      expect(linked('Er geht heute oder fängt morgen an.', words)).toEqual([
        'Er→?',
        'geht→gehen',
        'heute→?',
        'oder→?',
        'fängt→anfangen',
        'morgen→?',
        'an→anfangen',
      ])
      expect(linked('Er geht nicht sondern fängt an.', words)).toEqual([
        'Er→?',
        'geht→gehen',
        'nicht→?',
        'sondern→?',
        'fängt→anfangen',
        'an→anfangen',
      ])
      expect(linked('Er geht, er fängt an.', words)).toEqual(['Er→?', 'geht→gehen', 'er→?', 'fängt→anfangen', 'an→anfangen'])
    })

    test('und and oder between two phrases of one clause do not end it: the particle is still found', () => {
      // Only a new clause (a finite verb after the conjunction) ends the search.
      expect(linked('Er fängt mit Sport und Musik an.', words)).toEqual([
        'Er→?',
        'fängt→anfangen',
        'mit→?',
        'Sport→?',
        'und→?',
        'Musik→?',
        'an→anfangen',
      ])
      expect(linked('Er hört heute oder morgen auf.', words)).toEqual([
        'Er→?',
        'hört→aufhören',
        'heute→?',
        'oder→?',
        'morgen→?',
        'auf→aufhören',
      ])
      expect(linked('Er geht und sein Bruder fängt an.', words)).toEqual([
        'Er→?',
        'geht→gehen',
        'und→?',
        'sein→?',
        'Bruder→?',
        'fängt→anfangen',
        'an→anfangen',
      ])
    })

    test('a particle the finite verb has taken is not taken again by a later word', () => {
      // *mal* is also the imperative of *malen*: *mal … an* would be *anmalen*.
      const anmalen: LinkableWordSource = {
        batch: 40,
        headword: 'anmalen',
        lemma: 'anmalen',
        rank: 4000,
        verb: { conjugation: [{ form: 'mal an!', tense: 'imperative' }], separablePrefix: 'an' },
        wordType: 'verb',
      }
      expect(linked('Es fängt mal an.', [...words, anmalen])).toEqual(['Es→?', 'fängt→anfangen', 'mal→?', 'an→anfangen'])
    })

    test('when two words could take one particle, the one that reads as a verb takes it, wherever it stands', () => {
      // *lange … an* would be *anlangen*; *lange* reads as the adjective, *hält* as a verb.
      const lang: LinkableWordSource = { batch: 1, formsSeen: ['lange'], headword: 'lang', lemma: 'lang', rank: 50, wordType: 'adjective' }
      const anlangen: LinkableWordSource = {
        batch: 60,
        headword: 'anlangen',
        lemma: 'anlangen',
        rank: 6000,
        verb: { conjugation: [{ form: 'lange an', tense: 'present' }], separablePrefix: 'an' },
        wordType: 'verb',
      }
      const anhalten: LinkableWordSource = {
        batch: 10,
        formsSeen: ['hält'],
        headword: 'anhalten',
        lemma: 'anhalten',
        rank: 1000,
        verb: { conjugation: [{ form: 'hält an', tense: 'present' }], separablePrefix: 'an' },
        wordType: 'verb',
      }
      expect(linked('Wie lange hält das an?', [...words, lang, anlangen, anhalten])).toEqual([
        'Wie→?',
        'lange→lang',
        'hält→anhalten',
        'das→?',
        'an→anhalten',
      ])
    })

    test('the punctuation of a number (a time, a decimal, an ordinal date) does not end the clause', () => {
      expect(linked('Er fängt um 10 Uhr an.', words)).toEqual(['Er→?', 'fängt→anfangen', 'um→?', 'Uhr→?', 'an→anfangen'])
      expect(linked('Er fängt um 10.30 Uhr an.', words)).toEqual(['Er→?', 'fängt→anfangen', 'um→?', 'Uhr→?', 'an→anfangen'])
      expect(linked('Er fängt um 10:30 Uhr an.', words)).toEqual(['Er→?', 'fängt→anfangen', 'um→?', 'Uhr→?', 'an→anfangen'])
      expect(linked('Er fängt bei 3,5 Grad an.', words)).toEqual(['Er→?', 'fängt→anfangen', 'bei→?', 'Grad→?', 'an→anfangen'])
      expect(linked('Er fängt am 3. Mai an.', words)).toEqual(['Er→?', 'fängt→anfangen', 'am→?', 'Mai→?', 'an→anfangen'])
      // A comma after a number still ends the clause.
      expect(linked('Er geht um 10, er fängt an.', words)).toEqual(['Er→?', 'geht→gehen', 'um→?', 'er→?', 'fängt→anfangen', 'an→anfangen'])
    })

    test('aber and denn inside the clause are particles: the search goes on past them', () => {
      expect(linked('Das fängt aber erst morgen an.', words)).toEqual([
        'Das→?',
        'fängt→anfangen',
        'aber→?',
        'erst→?',
        'morgen→?',
        'an→anfangen',
      ])
      expect(linked('Wann fängt er denn an?', words)).toEqual(['Wann→?', 'fängt→anfangen', 'er→?', 'denn→?', 'an→anfangen'])
    })

    test('a particle that is an adjective is linked as the adjective (es geht mir gut)', () => {
      expect(linked('Es geht mir gut.', words)).toEqual(['Es→?', 'geht→gehen', 'mir→?', 'gut→gut'])
    })
  })

  test('the forms Wörter saw in its corpora link too; a noun’s are capitalised', () => {
    const teil: LinkableWordSource = {
      batch: 5,
      formsSeen: ['teil', 'teile', 'teilen'],
      headword: 'der Teil',
      lemma: 'Teil',
      rank: 400,
      wordType: 'noun',
    }
    const teilen: LinkableWordSource = { batch: 6, headword: 'teilen', lemma: 'teilen', rank: 560, wordType: 'verb' }
    const sein: LinkableWordSource = {
      batch: 1,
      formsSeen: ['sein', 'seine', 'seinen'],
      headword: 'sein',
      lemma: 'sein',
      rank: 20,
      wordType: 'article-determiner',
    }

    expect(linked('Wir teilen seine Teile in zwei Teilen.', [teil, teilen, sein])).toEqual([
      'Wir→?',
      'teilen→teilen',
      'seine→sein',
      'Teile→Teil',
      'in→?',
      'zwei→?',
      'Teilen→Teil',
    ])
  })

  test('a comparative or superlative declined like an adjective is the adjective', () => {
    const gross: LinkableWordSource = {
      adjective: { comparative: 'größer', superlative: 'am größten' },
      batch: 1,
      headword: 'groß',
      lemma: 'groß',
      rank: 80,
      wordType: 'adjective',
    }
    expect(linked('Die größere Stadt, die größten Häuser, am größten.', [gross])).toEqual([
      'Die→?',
      'größere→groß',
      'Stadt→?',
      'die→?',
      'größten→groß',
      'Häuser→?',
      'am→?',
      'größten→groß',
    ])
  })

  test('a contraction links to its contraction word; a word with an apostrophe to the word before it', () => {
    const im: LinkableWordSource = { batch: 1, headword: 'im', lemma: 'im', rank: 30, wordType: 'preposition-contraction' }
    const zum: LinkableWordSource = { batch: 1, headword: 'zum', lemma: 'zum', rank: 90, wordType: 'preposition-contraction' }
    const wie: LinkableWordSource = { batch: 1, headword: 'wie', lemma: 'wie', rank: 25, wordType: 'adverb' }
    expect(linked('Im Haus zum Essen. Wie geht’s?', [gehen, im, zum, wie, haus])).toEqual([
      'Im→im',
      'Haus→Haus',
      'zum→zum',
      'Essen→?',
      'Wie→wie',
      'geht’s→gehen',
    ])
  })

  test('numbers are no tokens', () => {
    expect(linked('Er ging 3 km, um 10.30 Uhr.', [gehen, er])).toEqual(['Er→er', 'ging→gehen', 'km→?', 'um→?', 'Uhr→?'])
  })

  test('gives each token its span in the sentence', () => {
    const lookup = formLookupOf([{ ...gehen, ref: 'gehen' }])
    expect(linkSentence('Wir gingen, ging er.', lookup)).toEqual([
      { end: 3, start: 0, word: null },
      { end: 10, start: 4, word: null },
      { end: 16, start: 12, word: { batch: 1, rank: 34, ref: 'gehen', wordType: 'verb' } },
      { end: 19, start: 17, word: null },
    ])
  })
})

describe('i+1 scores', () => {
  const words = [gehen, er, nach, haus]
  const lookup = formLookupOf(words.map((word) => ({ ...word, ref: word.lemma })))

  test('the highest batch of the other linked words, and how many words link to none', () => {
    const tokens = linkSentence('Er ging nach Hause, glaube ich, ins Haus.', lookup)
    expect(iPlusOneScores(tokens, 'gehen')).toEqual({ otherWordsMaxBatch: 2, unknownWords: 3 })
    expect(iPlusOneScores(tokens, 'Haus')).toEqual({ otherWordsMaxBatch: 1, unknownWords: 3 })
  })

  test('a sentence with no other list word scores batch 0; without a word of its own every word counts', () => {
    expect(iPlusOneScores(linkSentence('Ging!', lookup), 'gehen')).toEqual({ otherWordsMaxBatch: 0, unknownWords: 0 })
    expect(iPlusOneScores(linkSentence('Ging!', lookup), null)).toEqual({ otherWordsMaxBatch: 1, unknownWords: 0 })
  })
})
