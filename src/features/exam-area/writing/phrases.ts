/**
 * Everyday phrases for letters, with what they mean. Vashabid's own small list, the same for every task. A larger one can
 * come with the exam bundle later.
 */
export const letterPhrases = [
  {
    purpose: 'open',
    phrases: [
      ['Sehr geehrte Frau …,', 'Dear Ms …, (formal)'],
      ['Sehr geehrter Herr …,', 'Dear Mr …, (formal)'],
      ['Sehr geehrte Damen und Herren,', 'Dear Sir or Madam, (you know no name)'],
      ['Liebe Frau …,', 'Dear Ms …, (you know her well)'],
      ['Lieber Herr …,', 'Dear Mr …, (you know him well)'],
      ['Hallo Maria,', 'Hi Maria, (a friend)'],
    ],
  },
  {
    purpose: 'reason',
    phrases: [
      ['Ich schreibe Ihnen, weil …', 'I am writing to you because … (the verb goes to the end)'],
      ['Leider kann ich am … nicht kommen.', 'Unfortunately I can’t come on …'],
      ['Ich habe ein Problem mit …', 'I have a problem with … (dative: mit der Heizung)'],
    ],
  },
  {
    purpose: 'apologise',
    phrases: [
      ['Es tut mir leid, dass …', 'I am sorry that … (the verb goes to the end)'],
      ['Bitte entschuldigen Sie …', 'Please excuse … (formal)'],
    ],
  },
  {
    purpose: 'ask',
    phrases: [
      ['Könnten Sie mir bitte sagen, …?', 'Could you please tell me …? (formal; the verb goes to the end)'],
      ['Ich möchte gern wissen, ob …', 'I would like to know whether … (the verb goes to the end)'],
      ['Ich hätte gern …', 'I would like to have … (accusative: einen Termin)'],
    ],
  },
  {
    purpose: 'suggest',
    phrases: [
      ['Ich schlage vor, dass wir …', 'I suggest that we … (the verb goes to the end)'],
      ['Passt es Ihnen am …?', 'Does … suit you? (formal, with a day: am Montag)'],
    ],
  },
  {
    purpose: 'link',
    phrases: [
      ['Deshalb kann ich …', 'That is why I can … (the verb comes right after Deshalb)'],
      ['Außerdem möchte ich …', 'Besides, I would like … (the verb comes right after Außerdem)'],
      ['Trotzdem möchte ich …', 'Nevertheless, I would like … (the verb comes right after Trotzdem)'],
    ],
  },
  {
    purpose: 'close',
    phrases: [
      ['Vielen Dank im Voraus.', 'Thank you in advance.'],
      ['Ich freue mich auf Ihre Antwort.', 'I look forward to your answer. (formal)'],
      ['Mit freundlichen Grüßen', 'Yours sincerely (formal; no comma after it)'],
      ['Viele Grüße', 'Best wishes (you know each other)'],
    ],
  },
] as const
