import type { ExamPhraseFile } from '@/lib/exam-import/schema'
import type { StudyLetter, StudySentence } from '@/features/exam/study-types'

/** An invented study letter for the tests: nobody exists behind these names, and no exam made the task. */
const say = (id: string, german: string, english: string, bangla: string, more: Partial<StudySentence> = {}): StudySentence => ({ bangla, english, german, id, ...more })
const note = (english: string, bangla: string, german: string) => ({ bangla, english, german })

export const exampleLetter: StudyLetter = {
  closing: [say('c1', 'Vielen Dank für Ihre Hilfe.', 'Thank you for your help.', 'আপনার সাহায্যের জন্য ধন্যবাদ।', { variants: [{ options: ['Ich danke Ihnen im Voraus für Ihre Hilfe.', 'Vielen Dank für Ihre Mühe.'], text: 'Vielen Dank für Ihre Hilfe.' }] })],
  criteria: {
    communication: note('Greeting, close and tone fit a doctor.', 'সম্বোধন, শেষ আর ভাষার ধরন ডাক্তারের সঙ্গে মানানসই।', 'Anrede, Gruß und Ton passen zur Ärztin.'),
    correctness: note('Longer sentences with weil, deshalb and damit are right.', 'weil, deshalb আর damit দিয়ে বড় বাক্যগুলো ঠিক।', 'Längere Sätze mit weil, deshalb und damit sind richtig.'),
    task: note('All four points have their own sentences.', 'চারটি পয়েন্টেরই নিজের বাক্য আছে।', 'Alle vier Punkte haben eigene Sätze.'),
    vocabulary: note('The words fit an appointment at the doctor.', 'শব্দগুলো ডাক্তারের অ্যাপয়েন্টমেন্টের সঙ্গে মানানসই।', 'Die Wörter passen zu einem Arzttermin.'),
  },
  greeting: say('g', 'Sehr geehrte Frau Dr. Arnold,', 'Dear Dr. Arnold,', 'প্রিয় ডা. আর্নল্ড,'),
  key: 'arzttermin-verschieben',
  opening: [say('o1', 'ich habe nächsten Dienstag um 9 Uhr einen Termin bei Ihnen.', 'I have an appointment with you next Tuesday at 9 o’clock.', 'আগামী মঙ্গলবার সকাল ৯টায় আপনার কাছে আমার একটি অ্যাপয়েন্টমেন্ট আছে।')],
  order: 1,
  phraseTable: [{ purpose: 'apologise', sentence: 'p1s1' }],
  points: ['Grund für Ihr Schreiben', 'Warum Sie nicht kommen können', 'Wann Sie kommen können', 'Frage nach den Unterlagen'],
  register: 'formal',
  sections: [
    {
      a2: [say('p1a1', 'Ich kann nicht kommen.', 'I cannot come.', 'আমি আসতে পারব না।'), say('p1a2', 'Ich möchte einen neuen Termin.', 'I would like a new appointment.', 'আমি নতুন অ্যাপয়েন্টমেন্ট চাই।')],
      point: 1,
      sentences: [
        say('p1s1', 'Leider muss ich den Termin verschieben, deshalb schreibe ich Ihnen.', 'Unfortunately I have to move the appointment, so I am writing to you.', 'দুঃখিত, আমাকে অ্যাপয়েন্টমেন্ট সরাতে হবে, তাই আপনাকে লিখছি।', {
          phrases: [{ phrase: 'beispiel-verschieben', text: 'Leider muss ich' }],
          variants: [{ options: ['Es tut mir leid, aber ich muss den Termin verschieben', 'Ich muss den Termin leider verschieben'], text: 'Leider muss ich den Termin verschieben' }],
        }),
        say('p1s2', 'Ich hoffe, dass das kein Problem für Sie ist.', 'I hope that is no problem for you.', 'আশা করি এটা আপনার জন্য সমস্যা নয়।'),
      ],
      whyB1: note('A reason and a polite sentence, linked with deshalb and dass.', 'কারণ আর একটি ভদ্র বাক্য, deshalb আর dass দিয়ে জোড়া।', 'Ein Grund und ein höflicher Satz, verbunden mit deshalb und dass.'),
    },
    {
      a2: [say('p2a1', 'Ich habe einen Test.', 'I have a test.', 'আমার একটি পরীক্ষা আছে।'), say('p2a2', 'Der Test ist am Dienstag.', 'The test is on Tuesday.', 'পরীক্ষাটা মঙ্গলবারে।')],
      point: 2,
      sentences: [
        say('p2s1', 'Am Dienstag schreibe ich in meinem Deutschkurs einen Test, den ich nicht verpassen darf.', 'On Tuesday I write a test in my German course, which I must not miss.', 'মঙ্গলবার আমার জার্মান কোর্সে একটি পরীক্ষা আছে, যেটা আমি মিস করতে পারব না।'),
        say('p2s2', 'Der Kurs fängt um halb neun an, und ich kann nicht früher gehen.', 'The course starts at half past eight, and I cannot leave earlier.', 'কোর্স সাড়ে আটটায় শুরু হয়, আর আমি আগে বের হতে পারি না।'),
      ],
      whyB1: note('The reason is explained with a relative clause, not only named.', 'কারণটা শুধু বলা হয়নি, একটি relative clause দিয়ে বোঝানো হয়েছে।', 'Der Grund wird mit einem Relativsatz erklärt, nicht nur genannt.'),
    },
    {
      a2: [say('p3a1', 'Ich kann am Donnerstag kommen.', 'I can come on Thursday.', 'আমি বৃহস্পতিবার আসতে পারি।')],
      point: 3,
      sentences: [
        say('p3s1', 'Ich könnte am Donnerstag oder am Freitag nach 14 Uhr kommen.', 'I could come on Thursday or Friday after 2 p.m.', 'আমি বৃহস্পতি বা শুক্রবার দুপুর ২টার পর আসতে পারি।'),
        say('p3s2', 'Wenn das nicht geht, rufe ich Sie an, damit wir einen anderen Tag finden.', 'If that does not work, I will call you so that we find another day.', 'তা না হলে আমি আপনাকে ফোন করব, যাতে আমরা অন্য দিন ঠিক করতে পারি।'),
      ],
      whyB1: note('Two options and a plan if they fail, with wenn and damit.', 'দুটি বিকল্প আর না হলে কী করবেন, wenn আর damit দিয়ে।', 'Zwei Möglichkeiten und ein Plan, wenn sie nicht gehen, mit wenn und damit.'),
    },
    {
      a2: [say('p4a1', 'Soll ich Papiere mitbringen?', 'Should I bring papers?', 'আমি কি কাগজপত্র আনব?')],
      point: 4,
      sentences: [
        say('p4s1', 'Außerdem möchte ich fragen, ob ich meine alten Untersuchungsergebnisse mitbringen soll.', 'I would also like to ask whether I should bring my old test results.', 'এছাড়া জিজ্ঞেস করতে চাই, আমার পুরনো পরীক্ষার ফল আনব কি না।'),
        say('p4s2', 'Ich habe sie zu Hause und kann sie gern kopieren.', 'I have them at home and can copy them gladly.', 'সেগুলো আমার বাসায় আছে, আমি কপি করে আনতে পারি।'),
      ],
      whyB1: note('The question is a full indirect question with ob.', 'প্রশ্নটি ob দিয়ে একটি পূর্ণ indirect question।', 'Die Frage ist eine vollständige indirekte Frage mit ob.'),
    },
  ],
  signature: 'Samira Haddad',
  signOff: say('so', 'Mit freundlichen Grüßen', 'Kind regards', 'শুভেচ্ছান্তে'),
  situation: 'Sie haben nächste Woche einen Termin bei Ihrer Hausärztin, Frau Dr. Arnold. Sie müssen ihn verschieben. Schreiben Sie an die Ärztin.',
  title: 'Arzttermin verschieben',
  topic: 'gesundheit',
}

/** Exam phrases of an invented bundle, as the checker reads them. */
export const examplePhrases: ExamPhraseFile[] = [
  { english: 'Unfortunately I have to …', example: 'Leider muss ich absagen.', german: 'Leider muss ich …', key: 'beispiel-verschieben', purpose: 'apologise', register: 'formal' },
  { english: 'How about we …?', example: 'Wie wäre es, wenn wir uns treffen?', german: 'Wie wäre es, wenn wir …?', key: 'beispiel-vorschlagen', purpose: 'suggest', register: 'informal' },
  { english: 'Thank you for …', example: 'Danke für die Einladung.', german: 'Danke für …', key: 'beispiel-danken', purpose: 'close-letter', register: 'both' },
]

/** What the letter step answers for the example: the letter without its ids, order, audio and key. */
export function exampleDraft() {
  return draftOf(structuredClone(exampleLetter))
}

function draftOf(exampleLetter: StudyLetter) {
  const bare = (sentence: StudySentence) => omit(sentence, ['audio', 'id'])
  const { closing, greeting, opening, sections, signOff, ...rest } = omit(exampleLetter, ['key', 'order'])
  const german = new Map(sections.flatMap(({ sentences }) => sentences).map(({ german, id }) => [id, german]))
  return {
    ...rest,
    // The model answers with the German of the sentence; the command turns it into the id.
    phraseTable: rest.phraseTable.map(({ purpose, sentence }) => ({ purpose, sentence: german.get(sentence) ?? sentence })),
    closing: closing.map(bare),
    greeting: bare(greeting),
    opening: opening.map(bare),
    sections: [...sections].map(({ a2, sentences, ...section }) => ({ ...section, a2: a2.map(bare), sentences: sentences.map(bare) })),
    signOff: bare(signOff),
  }
}

const omit = <T extends object, K extends keyof T>(value: T, keys: K[]): Omit<T, K> =>
  Object.fromEntries(Object.entries(value).filter(([name]) => !keys.includes(name as K))) as Omit<T, K>
