import type { Payload } from 'payload'

import type { BanglaCollection } from '@/lib/content/bangla-texts'

import { richTextParagraphs } from '../fields/rich-text'

type Data = Record<string, unknown>

/** For one collection with Bangla fields: a publishable document, its Bangla, a change of each side. */
export interface BanglaDocument {
  /** Invented Bangla of a few words. */
  bangla: Data
  changedBangla: Data
  /** A change of the German or English the Bangla is based on. */
  changedSource: Data
  data: () => Promise<Data> | Data
  /** Bangla in every Bangla field of the collection. */
  everyField: (data: Data) => Data
}

/** Documents for the tests of the Bangla review, one kind per collection with Bangla fields. */
export function banglaDocuments(payload: Payload): Record<BanglaCollection, BanglaDocument> {
  let made = 0
  const next = () => ++made
  const word = async (): Promise<Data> => {
    const n = next()
    return {
      cefrLevel: 'A1',
      english: { meanings: [{ meaning: `quiet ${n}` }] },
      headword: `leise${n}`,
      lemma: `leise${n}`,
      lifecycleStatus: 'active',
      wordType: 'adjective',
    }
  }
  const publishedWord = async () =>
    (await payload.create({ collection: 'words', data: { ...(await word()), _status: 'published' } as never, overrideAccess: true })).id

  return {
    examples: {
      bangla: { bangla: { translation: 'রুটি আছে' } },
      changedBangla: { bangla: { translation: 'রুটি নেই' } },
      changedSource: { english: { translation: 'There is a loaf.' } },
      everyField: () => ({ bangla: { translation: 'রুটি আছে' } }),
      data: async () => ({
        english: { translation: 'There is bread.' },
        germanSentence: `Da ist Brot ${next()}.`,
        kind: 'learner-sentence',
        word: await publishedWord(),
      }),
    },
    'grammar-topics': {
      bangla: { bangla: { explanation: richTextParagraphs('ব্যাকরণ') } },
      changedBangla: { bangla: { explanation: richTextParagraphs('অন্য ব্যাকরণ') } },
      changedSource: { name: 'Der Dativ' },
      everyField: () => ({
        bangla: { commonMistakes: [{ mistake: 'ভুল' }], explanation: richTextParagraphs('ব্যাকরণ') },
        examples: [{ banglaExplanation: 'উদাহরণ', englishExplanation: 'An example.', germanSentence: 'Ein Beispiel.' }],
      }),
      data: () => ({
        cefrLevel: 'A1',
        english: { explanations: [{ explanation: richTextParagraphs('The case.') }] },
        englishTitle: `The case ${next()}`,
        name: `Fall ${made}`,
        summary: 'A case.',
      }),
    },
    'memory-hooks': {
      bangla: { bangla: { keyword: 'লাইন', scene: 'দৃশ্য' } },
      changedBangla: { bangla: { keyword: 'লাইন', scene: 'অন্য দৃশ্য' } },
      changedSource: { english: { keyword: 'laser', scene: 'Another scene.' } },
      everyField: () => ({ bangla: { keyword: 'লাইন', scene: 'দৃশ্য' } }),
      data: async () => ({ english: { keyword: 'lazy', scene: 'A scene.' }, word: await publishedWord() }),
    },
    phrases: {
      bangla: { bangla: { meaning: 'দুঃখিত' } },
      changedBangla: { bangla: { meaning: 'মাফ করবেন' } },
      changedSource: { english: { terms: [{ term: 'pardon me' }] } },
      everyField: () => ({ bangla: { exampleTranslation: 'আমি দুঃখিত', explanation: 'ক্ষমা', meaning: 'দুঃখিত' } }),
      data: () => ({
        english: { terms: [{ term: 'sorry' }] },
        phrase: `tut mir leid ${next()}`,
        type: 'idiom',
      }),
    },
    'reading-pool': {
      bangla: { bangla: { translation: 'বই আছে' } },
      changedBangla: { bangla: { translation: 'বই নেই' } },
      changedSource: { english: { translation: 'There is a book.' } },
      everyField: () => ({ bangla: { translation: 'বই আছে' } }),
      data: () => ({
        batch: 1,
        english: { translation: 'A book is there.' },
        germanSentence: `Da ist ein Buch ${next()}.`,
        kind: 'learner-sentence',
      }),
    },
    scenarios: {
      bangla: { bangla: { explanation: richTextParagraphs('ক্যাফে') } },
      changedBangla: { bangla: { explanation: richTextParagraphs('অন্য ক্যাফে') } },
      changedSource: { title: 'Im Restaurant' },
      everyField: () => ({
        bangla: { culturalNotes: [{ note: 'রীতি' }], explanation: richTextParagraphs('ক্যাফে') },
        dialogue: [{ banglaExplanation: 'নমস্কার', englishExplanation: 'Hello.', germanLine: 'Hallo.', speaker: 'Gast' }],
      }),
      data: () => ({
        cefrLevel: 'A1',
        dialogue: [{ englishExplanation: 'Hello.', germanLine: 'Hallo.', speaker: 'Gast' }],
        english: { explanation: richTextParagraphs('At the café.') },
        learnerGoal: 'Ich kann bestellen.',
        situationType: 'everyday',
        title: `Im Café ${next()}`,
      }),
    },
    'topic-tags': {
      bangla: { bangla: { description: 'খাবার' } },
      changedBangla: { bangla: { description: 'পানীয়' } },
      changedSource: { english: { description: 'Meals.' } },
      everyField: () => ({ bangla: { description: 'খাবার' } }),
      data: () => ({ english: { description: 'Food.' }, name: `Essen ${next()}` }),
    },
    words: {
      bangla: { bangla: { meanings: [{ meaning: 'আস্তে' }] } },
      changedBangla: { bangla: { meanings: [{ meaning: 'ধীরে' }] } },
      changedSource: { english: { meanings: [{ meaning: 'soft' }] } },
      everyField: () => ({
        bangla: {
          commonMistakes: [{ mistake: 'ভুল' }],
          explanation: 'ব্যাখ্যা',
          meanings: [{ meaning: 'আস্তে' }],
          pronunciationHints: [{ hint: 'উচ্চারণ' }],
          romanizedHelper: 'রোমান',
        },
      }),
      data: word,
    },
  }
}
