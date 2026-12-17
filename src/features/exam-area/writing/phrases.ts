/**
 * Everyday phrases for letters, with what they mean. Vashabid's own small list, the same for every task. A larger one can
 * come with the exam bundle later.
 */
export const letterPhrases = [
  {
    purpose: 'open',
    phrases: [
      ['Sehr geehrte Frau …,', 'Dear Ms …, (formal)'],
      ['Sehr geehrte Damen und Herren,', 'Dear Sir or Madam, (you know no name)'],
      ['Liebe Frau …,', 'Dear Ms …, (you know her well)'],
      ['Hallo Maria,', 'Hi Maria, (a friend)'],
    ],
  },
  {
    purpose: 'reason',
    phrases: [
      ['Ich schreibe Ihnen, weil …', 'I am writing to you because …'],
      ['Leider kann ich am … nicht kommen.', 'Unfortunately I can’t come on …'],
      ['Ich habe ein Problem mit …', 'I have a problem with …'],
    ],
  },
  {
    purpose: 'apologise',
    phrases: [
      ['Es tut mir leid, dass …', 'I am sorry that …'],
      ['Bitte entschuldigen Sie …', 'Please excuse …'],
    ],
  },
  {
    purpose: 'ask',
    phrases: [
      ['Könnten Sie mir bitte sagen, …?', 'Could you please tell me …?'],
      ['Ich möchte gern wissen, ob …', 'I would like to know whether …'],
      ['Ich hätte gern …', 'I would like to have …'],
    ],
  },
  {
    purpose: 'suggest',
    phrases: [
      ['Ich schlage vor, dass wir …', 'I suggest that we …'],
      ['Passt es Ihnen am …?', 'Does … suit you?'],
    ],
  },
  {
    purpose: 'link',
    phrases: [
      ['Deshalb …', 'That is why …'],
      ['Außerdem …', 'Besides, …'],
      ['Trotzdem …', 'Nevertheless, …'],
    ],
  },
  {
    purpose: 'close',
    phrases: [
      ['Vielen Dank im Voraus.', 'Thank you in advance.'],
      ['Ich freue mich auf Ihre Antwort.', 'I look forward to your answer.'],
      ['Mit freundlichen Grüßen', 'Yours sincerely (formal)'],
      ['Viele Grüße', 'Best wishes (you know each other)'],
    ],
  },
] as const
