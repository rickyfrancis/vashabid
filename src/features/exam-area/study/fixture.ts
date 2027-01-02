import type { ExamPhrase } from '@/features/exam/phrases'
import type { StrategyPage, StudyLetter, StudyLetterView, StudySentence } from '@/features/exam/study-types'
import type { StudySource } from './source'

/** An invented sentence for tests; invented German, B1. */
const s = (id: string, german: string, english: string, bangla: string, extra: Partial<StudySentence> = {}): StudySentence => ({ bangla, english, german, id, ...extra })

const heating: StudyLetter = {
  closing: [
    s('c1', 'Vielen Dank im Voraus für Ihre Hilfe.', 'Many thanks in advance for your help.', 'আপনার সাহায্যের জন্য আগেই ধন্যবাদ।'),
  ],
  criteria: {
    communication: { bangla: 'চিঠিটি ভদ্র এবং পরিষ্কারভাবে লেখা।', english: 'The letter is polite and clear.', german: 'Der Brief ist höflich und klar.' },
    correctness: { bangla: 'বাক্যগুলো ঠিকভাবে গঠিত, তাতে ঠিক শব্দক্রম আছে।', english: 'The sentences are built correctly, with the right word order.', german: 'Die Sätze sind richtig gebaut.' },
    task: { bangla: 'চারটি বিষয়ই উত্তর পেয়েছে।', english: 'All four points are answered.', german: 'Alle vier Punkte sind beantwortet.' },
    vocabulary: { bangla: 'শব্দ ও বাক্যাংশ বিষয়ের সাথে মানানসই।', english: 'Words and phrases fit the topic.', german: 'Wörter und Wendungen passen zum Thema.' },
  },
  greeting: s('g1', 'Sehr geehrte Damen und Herren,', 'Dear Sir or Madam,', 'প্রিয় মহোদয়/মহোদয়া,'),
  key: 'heizung',
  opening: [
    s('o1', 'ich schreibe Ihnen, weil die Heizung in meiner Wohnung nicht funktioniert.', 'I am writing to you because the heating in my flat does not work.', 'আমি আপনাকে লিখছি, কারণ আমার ফ্ল্যাটের হিটিং কাজ করছে না।', {
      phrases: [{ phrase: 'schreibe-weil', text: 'ich schreibe Ihnen, weil' }],
    }),
  ],
  order: 1,
  phraseTable: [
    { purpose: 'open-letter', sentence: 'o1' },
    { purpose: 'ask-information', sentence: 'p3a' },
  ],
  points: [
    'Beschreiben Sie das Problem.',
    'Sagen Sie, seit wann es so ist.',
    'Fragen Sie nach einem Termin für die Reparatur.',
    'Sagen Sie, bis wann Sie eine Antwort brauchen.',
  ],
  register: 'formal',
  sections: [
    {
      a2: [s('a1', 'Die Heizung ist kaputt. Es ist kalt.', 'The heating is broken. It is cold.', 'হিটিং নষ্ট। ঠান্ডা লাগছে।')],
      point: 1,
      sentences: [
        s('p1a', 'Die Heizung bleibt kalt, obwohl ich sie ganz aufgedreht habe.', 'The radiator stays cold although I turned it all the way up.', 'আমি পুরো চালু করার পরও হিটিং ঠান্ডা থাকছে।'),
        s('p1b', 'Deshalb ist es in der Wohnung sehr kalt.', 'That is why it is very cold in the flat.', 'তাই ফ্ল্যাটে খুব ঠান্ডা।', {
          variants: [{ options: ['Darum ist es', 'Aus diesem Grund ist es'], text: 'Deshalb ist es' }],
        }),
      ],
      whyB1: { bangla: 'কারণ ও ফল বোঝাতে "obwohl" ও "deshalb" ব্যবহার হয়েছে।', english: 'It links reason and result with "obwohl" and "deshalb".', german: 'Es verbindet Grund und Folge mit „obwohl“ und „deshalb“.' },
    },
    {
      a2: [s('a2', 'Seit Montag ist es so.', 'It has been like this since Monday.', 'সোমবার থেকে এমন।')],
      point: 2,
      sentences: [s('p2a', 'Das Problem besteht schon seit drei Tagen.', 'The problem has existed for three days now.', 'সমস্যাটি তিন দিন ধরে আছে।')],
      whyB1: { bangla: 'পূর্ণ বাক্যে সময় বলা হয়েছে।', english: 'The time is given in a full sentence.', german: 'Die Zeit steht in einem ganzen Satz.' },
    },
    {
      a2: [s('a3', 'Kommen Sie bitte. Ich habe Zeit am Abend.', 'Please come. I have time in the evening.', 'দয়া করে আসুন। সন্ধ্যায় আমার সময় আছে।')],
      point: 3,
      sentences: [
        s('p3a', 'Könnten Sie mir bitte einen Termin für die Reparatur nennen?', 'Could you please give me an appointment for the repair?', 'আপনি কি দয়া করে মেরামতের একটি সময় জানাতে পারবেন?', {
          phrases: [{ phrase: 'koennten-sie', text: 'Könnten Sie mir bitte' }],
        }),
        s('p3b', 'Ich bin ab 17 Uhr zu Hause.', 'I am at home from 5 pm.', 'আমি বিকেল ৫টা থেকে বাড়িতে আছি।'),
      ],
      whyB1: { bangla: 'ভদ্র অনুরোধ ("Könnten Sie") ব্যবহার হয়েছে।', english: 'It uses a polite request ("Könnten Sie").', german: 'Es benutzt eine höfliche Bitte („Könnten Sie“).' },
    },
    {
      a2: [s('a4', 'Bitte schreiben Sie bald.', 'Please write soon.', 'দয়া করে তাড়াতাড়ি লিখুন।')],
      point: 4,
      sentences: [s('p4a', 'Ich brauche Ihre Antwort bis Freitag, weil ich sonst einen Handwerker rufen muss.', 'I need your answer by Friday because otherwise I have to call a tradesman.', 'আমার শুক্রবারের মধ্যে আপনার উত্তর দরকার, নইলে আমাকে মিস্ত্রি ডাকতে হবে।', {
        variants: [{ options: ['bis spätestens Freitag'], text: 'bis Freitag' }],
      })],
      whyB1: { bangla: 'একটি নির্দিষ্ট দিন ও কারণ দেওয়া হয়েছে।', english: 'It gives a day and a reason.', german: 'Es nennt einen Tag und einen Grund.' },
    },
  ],
  signature: 'Anna Beispiel',
  signOff: s('so1', 'Mit freundlichen Grüßen', 'Yours faithfully,', 'শুভেচ্ছান্তে'),
  situation: 'Sie wohnen zur Miete. Seit drei Tagen funktioniert die Heizung nicht. Schreiben Sie an die Hausverwaltung.',
  title: 'Die Heizung ist kaputt',
  topic: 'wohnen',
}

const second: StudyLetter = {
  ...heating,
  key: 'kurs',
  order: 2,
  points: ['Sagen Sie, welchen Kurs Sie suchen.', 'Fragen Sie nach dem Preis.', 'Fragen Sie nach dem Beginn.', 'Bitten Sie um eine Antwort.'],
  register: 'semi-formal',
  situation: 'Sie möchten einen Kurs an der Volkshochschule besuchen. Schreiben Sie an die Kursleitung.',
  title: 'Ein Kurs an der Volkshochschule',
  topic: 'ausbildung',
}
const third: StudyLetter = {
  ...heating,
  key: 'einladung',
  order: 3,
  points: ['Bedanken Sie sich für die Einladung.', 'Sagen Sie, dass Sie kommen.', 'Fragen Sie, was Sie mitbringen können.', 'Sagen Sie, wann Sie ankommen.'],
  register: 'informal',
  situation: 'Eine Freundin lädt Sie zu ihrem Geburtstag ein. Schreiben Sie ihr eine E-Mail.',
  title: 'Eine Einladung zum Geburtstag',
  topic: 'freizeit',
}

const phrases: Record<string, ExamPhrase> = {
  'koennten-sie': { english: 'Could you please …', example: 'Könnten Sie mir bitte die Adresse sagen?', german: 'Könnten Sie mir bitte …', purpose: 'ask-information', register: 'formal' },
  'schreibe-weil': { english: 'I am writing to you because …', example: 'Ich schreibe Ihnen, weil ich eine Frage habe.', german: 'Ich schreibe Ihnen, weil …', purpose: 'open-letter', register: 'formal' },
}

const strategy: StrategyPage = {
  body: '## How the writing part works\n\nYou write **one letter** and answer **four points**.\n\n- Greet, then say why you write.\n- Answer each point in its own sentences.\n- Close politely.',
  language: 'en',
  part: 'schreiben',
  title: 'How the writing part works',
}

/** Letters made up for tests. */
export const fixtureLetters: StudyLetter[] = [heating, second, third]

export function fixtureStudySource(letters: StudyLetter[] = fixtureLetters): StudySource {
  return {
    letters: async () => letters.map(({ key, order, register, title, topic }) => ({ key, order, register, title, topic })),
    letterView: async (key): Promise<null | StudyLetterView> => {
      const letter = letters.find((each) => each.key === key)
      return letter ? { letter, phrases } : null
    },
    furtherPages: async () => [],
    strategyPage: async (part, language) => (part === strategy.part && language === strategy.language ? strategy : null),
  }
}
