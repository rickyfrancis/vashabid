/** The words of the paper: German in every interface language, as on the exam's answer sheet. */
export const german = {
  areas: { hoeren: '1 Hören', lesen: '2 Lesen' },
  birthDate: 'Geburtsdatum:',
  centre: 'Prüfstelle:',
  correct: 'Wenn Sie korrigieren möchten, füllen Sie das falsch markierte Feld ganz aus:',
  correctThen: 'und kreuzen dann das richtige Feld an:',
  day: 'Prüfungsdatum:',
  declaration: 'Mit meiner Unterschrift bestätige ich, dass meine persönlichen Angaben auf diesem Blatt korrekt sind. Über nicht korrekte Daten habe ich die Aufsichtsperson informiert.',
  exam: 'Deutsch-Test für Zuwanderer',
  filled: 'ausgefüllt',
  firstName: 'Vorname:',
  mark: 'Markieren Sie so:',
  markNot: 'so:',
  markNotWord: 'NICHT',
  name: 'Name:',
  number: 'Testbogennummer:',
  pens: ['Bitte markieren Sie die richtige Antwort mit einem ', 'schwarzen', ' oder ', 'blauen', ' Kugelschreiber!'],
  question: 'Frage',
  right: 'richtig',
  rightAnswer: 'richtige Antwort',
  sheet: 'Antwortbogen',
  showHead: 'Ganzen Kopf zeigen',
  sign: 'Unterschreiben',
  signature: 'Datum, Unterschrift',
  town: 'Standort:',
  unsure: 'unsicher',
  written: 'Schriftliche Prüfung',
  wrong: 'falsch',
} as const

/** A day as the paper writes it: 28.06.1992. */
export const germanDay = (day: string) => day.split('-').reverse().join('.')
