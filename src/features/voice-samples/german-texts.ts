import type { VoiceSampleStep } from './steps'

/** What the learner reads or answers: German in every interface language. */
export const germanTexts: Record<VoiceSampleStep, { kind: 'cues' | 'questions' | 'text'; lines: readonly string[] }> = {
  'read-aloud': {
    kind: 'text',
    lines: [
      'Guten Tag, mein Name ist Anna Berger. Ich wohne seit drei Jahren in Kassel und arbeite in einer Bäckerei. Am Dienstag, dem 14. Mai, habe ich um Viertel nach neun einen Termin beim Arzt. Deshalb kann ich an diesem Tag nicht zum Deutschkurs kommen. Meine Tochter geht in die zweite Klasse. Nachmittags hole ich sie um halb vier von der Schule ab, weil mein Mann bis achtzehn Uhr arbeitet. Am Wochenende kaufen wir auf dem Markt ein. Letzten Samstag haben wir für Obst und Gemüse 23 Euro 50 bezahlt. Das fand ich ziemlich teuer. Können Sie mich bitte zurückrufen? Meine Telefonnummer ist 0561 55 80 276. Vielen Dank und auf Wiederhören.',
    ],
  },
  introduction: { kind: 'cues', lines: ['Name', 'Herkunft', 'Wohnort', 'Familie', 'Sprachen', 'Arbeit oder Beruf', 'Hobbys'] },
  weekend: {
    kind: 'questions',
    lines: ['Was haben Sie am letzten Wochenende gemacht?', 'Was hat Ihnen gut gefallen und warum?', 'Was möchten Sie am nächsten Wochenende machen?'],
  },
}
